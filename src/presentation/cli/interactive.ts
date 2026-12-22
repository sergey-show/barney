import type { AgentSessionApplication } from "../../application/surfaces/AgentSessionApplication.ts";
import type { Kernel } from "../../composition/Kernel.ts";
import type { RunSnapshot } from "../../domain/run/Run.ts";

type Sessions = Pick<AgentSessionApplication, "prompt" | "resume" | "subscribe" | "cancel">;
type Approvals = Pick<Kernel, "approveTool" | "denyTool" | "answerElicitation">;
type LivePrinter = {
  onEvent(type: string, payload: Record<string, unknown>): void;
  finish(): void;
};

/** One stdin reader for both the command loop and a running prompt/resume. */
export class InteractiveInput {
  private readonly source: AsyncIterator<string>;
  private reading?: Promise<IteratorResult<string>>;
  private readonly queued: string[] = [];
  private ended = false;
  private pending?: { id: string; signature: string };

  constructor(
    lines: AsyncIterable<string>,
    private readonly sessions: Sessions,
    private readonly kernel: Approvals,
    private readonly note: (kind: string, text: string) => void,
    private readonly again: () => void,
  ) {
    this.source = lines[Symbol.asyncIterator]();
  }

  // If the step wins the race, the next command must reuse the outstanding read.
  private read() {
    return this.reading ??= this.source.next();
  }

  private consume(result: IteratorResult<string>): string | undefined {
    this.reading = undefined;
    if (result.done || result.value.trim() === "/quit") {
      this.ended = true;
      return;
    }
    return result.value.trim();
  }

  async *commands(session: () => string | undefined) {
    try {
      while (this.queued.length || !this.ended) {
        const line = this.queued.shift() ?? this.consume(await this.read());
        if (line === undefined) break;
        if (await this.control(line, session(), false)) this.again();
        else yield line;
      }
    } finally {
      await this.source.return?.();
    }
  }

  async step(runId: string, line: string, live: LivePrinter): Promise<RunSnapshot> {
    const off = this.sessions.subscribe(({ type, payload }) => {
      if (payload.runId && payload.runId !== runId) return;
      live.onEvent(type, payload);
      if (payload.runId !== runId) return;
      if (type === "run.elicitation_answered" && payload.id === this.pending?.id) this.pending = undefined;
      if (type !== "run.approval_needed") return;
      // answerElicitation can only target the oldest open request. Fail
      // closed if more than one could be open, or the signature is unsafe
      // to display verbatim in a terminal.
      const signature = String(payload.signature ?? "");
      if (this.ended || this.pending || !signature || /\p{Cc}/u.test(signature)) {
        if (!this.ended) this.note("error", "Cannot identify a single safe approval request. Blocking the call.");
        if (this.pending) this.kernel.answerElicitation(runId, "cancel");
        this.kernel.answerElicitation(runId, "cancel");
        this.pending = undefined;
        return;
      }
      this.pending = { id: String(payload.id), signature };
      this.note("approval", `${payload.tool} · risk: ${payload.risk}\n/approve ${signature}\n/deny ${signature}`);
      this.again();
    });
    try {
      const result = line === "/continue" || line === "/retry"
        ? this.sessions.resume(runId, line === "/retry" ? "retry" : "continue")
        : this.sessions.prompt(runId, line);
      // Observe both outcomes even if stdin closes first. Await the original
      // result below so the caller receives any prompt error exactly once.
      const finished = result.then(() => null, () => null);
      while (!this.ended) {
        const next = await Promise.race([finished, this.read()]);
        if (next === null) break;
        const command = this.consume(next);
        if (command === undefined) break;
        if (!await this.control(command, runId, true)) this.queued.push(command);
        else if (this.pending) this.again();
      }
      // EOF drains ordinary work, but must not leave a tool waiting forever.
      if (this.ended && this.pending) this.kernel.answerElicitation(runId, "cancel");
      return await result;
    } finally {
      this.pending = undefined;
      off();
      live.finish();
    }
  }

  stop(runId: string): boolean {
    const stopped = this.sessions.cancel(runId).ok;
    if (stopped && this.pending) this.kernel.answerElicitation(runId, "cancel");
    return stopped;
  }

  private async control(line: string, runId: string | undefined, active: boolean): Promise<boolean> {
    if (line === "/stop") {
      const stopped = runId && this.stop(runId);
      this.note("meta", stopped ? "Stopping the active step…" : "No step is running.");
      return true;
    }
    const match = /^\/(approve|deny|answer|steer)(?:\s+(.+))?$/.exec(line);
    if (!match) return false;
    const [, command, arg] = match;
    const bySignature = command === "approve" || command === "deny";
    try {
      if (!runId) this.note("session", "none");
      else if (!arg) this.note("meta", `usage: /${command} ${bySignature ? "<signature>" : "<text>"}`);
      else if (this.pending) {
        // The kernel answers the oldest question. Never forward a mismatched
        // signature, or let words in a signature (e.g. "remember") amend policy.
        const answer = bySignature ? (command === "approve" ? "allow" : "deny") : arg;
        if (bySignature && arg !== this.pending.signature) {
          this.note("error", `Expected signature: ${this.pending.signature}`);
        } else if (answer !== "allow" && answer !== "deny") {
          this.note("error", "Approval pending. Reply allow or deny.");
        } else {
          const { signature } = this.pending;
          const answered = this.kernel.answerElicitation(runId, answer);
          this.pending = undefined;
          if (answered) this.note("approval", `${answer === "allow" ? "allowed" : "denied"} ${signature}`);
          else this.note("error", "Approval expired.");
        }
      } else if (command === "steer" && active) {
        await this.sessions.prompt(runId, arg, { whenBusy: "steer" });
      } else if (active || !bySignature) {
        this.note("error", "No pending request.");
      } else if (command === "approve") {
        const result = await this.kernel.approveTool(runId, arg, { amend: false });
        this.note("approval", `allowed ${result.signature}`);
      } else {
        this.kernel.denyTool(runId, arg);
        this.note("approval", `denied ${arg}`);
      }
    } catch (err) {
      this.note("error", String(err));
    }
    return true;
  }
}

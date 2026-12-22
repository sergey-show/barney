import { expect, test } from "bun:test";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { ElicitationGate } from "../../application/services/ElicitationGate.ts";
import { Agent } from "../../domain/agent/Agent.ts";
import { Run } from "../../domain/run/Run.ts";
import { event } from "../../domain/shared/DomainEvent.ts";
import { InMemoryEventBus } from "../../infrastructure/events/InMemoryEventBus.ts";
import { InteractiveInput } from "./interactive.ts";

const signature = "shell:mv remember backup";

function harness() {
  const stdin = new PassThrough();
  const events = new InMemoryEventBus();
  const gate = new ElicitationGate();
  const run = Run.start(Agent.create({ name: "test" }), { goal: "test", worktreePath: "." }).snapshot();
  const log: string[] = [];
  const notes: string[] = [];
  const paused = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  const execute = async (runId: string, line: string) => {
    log.push(`start ${line}`);
    if (line === "fail") throw new Error("step failed");
    if (line !== "next") {
      const { id } = gate.register({ sessionId: runId, kind: "approval", prompt: signature });
      const wait = gate.wait(id, 0);
      const payload = { runId, id, signature, tool: "shell", risk: "high" };
      events.publish([
        event("run.approval_needed", payload),
        event("run.approval_needed", { ...payload, runId: "another", signature: "shell:other" }),
      ]);
      paused.resolve();
      const result = await wait;
      log.push(`reply ${result.record.answer}`);
    }
    return run;
  };
  const input = new InteractiveInput(createInterface({ input: stdin }), {
    subscribe: (handler) => events.subscribe(handler),
    prompt: async (runId, line, opts) => {
      if (!opts) return execute(runId, line);
      log.push(`${opts.whenBusy} ${line}`);
      return run;
    },
    resume: (runId, mode) => execute(runId, String(mode)),
    cancel: () => { log.push("stop"); return { ok: true }; },
  }, {
    answerElicitation(runId, text) {
      const record = gate.answerSession(runId, text);
      if (record) events.publish([event("run.elicitation_answered", { runId, id: record.id })]);
      return Boolean(record);
    },
    async approveTool(id, sig, options) {
      log.push(`allow ${id} ${sig} amend=${options?.amend}`);
      return { signature: sig, amended: false };
    },
    denyTool(id, sig) { log.push(`deny ${id} ${sig}`); },
  }, (_, text) => notes.push(text), () => {});
  const done = (async () => {
    for await (const line of input.commands(() => run.id)) {
      try {
        await input.step(run.id, line, {
          onEvent() {},
          finish() { log.push("finish"); finished.resolve(); },
        });
      } catch (err) {
        log.push(String(err));
      }
    }
  })();
  return { stdin, done, log, notes, run, paused: paused.promise, finished: finished.promise };
}

for (const [command, reply] of [["approve", "allow"], ["deny", "deny"]]) {
  test(`/${command} resolves a live prompt before queued text and EOF`, async () => {
    const cli = harness();
    cli.stdin.write("task\n");
    await cli.paused;
    expect(cli.notes).toEqual([`shell · risk: high\n/approve ${signature}\n/deny ${signature}`]);
    cli.stdin.write("next\n/approve shell:other\n");
    cli.stdin.write(`/${command} ${signature}\n`);
    await cli.finished;
    cli.stdin.end();
    await cli.done;
    expect(cli.notes).toContain(`Expected signature: ${signature}`);
    expect(cli.log).toEqual(["start task", `reply ${reply}`, "finish", "start next", "finish"]);
  });
}

test("a rejected prompt cleans up and leaves the outstanding read for the next command", async () => {
  const cli = harness();
  cli.stdin.write("fail\n");
  await cli.finished;
  cli.stdin.end("next\n");
  await cli.done;
  expect(cli.log).toEqual(["start fail", "finish", "Error: step failed", "start next", "finish"]);
});

test("idle rules remain session-only and /quit ignores later input", async () => {
  const cli = harness();
  cli.stdin.end(`/approve ${signature}\n/deny shell:other\n/quit\nnext\n`);
  await cli.done;
  expect(cli.log).toEqual([`allow ${cli.run.id} ${signature} amend=false`, `deny ${cli.run.id} shell:other`]);
});

test("an unanswered request at EOF unblocks without setting a rule, including on retry", async () => {
  const cli = harness();
  cli.stdin.write("/retry\n");
  await cli.paused;
  cli.stdin.end("next\n");
  await cli.done;
  expect(cli.log).toEqual(["start retry", "reply cancel", "finish", "start next", "finish"]);
});

test("/stop cancels a paused continuation", async () => {
  const cli = harness();
  cli.stdin.write("/continue\n");
  await cli.paused;
  cli.stdin.end("/stop\n");
  await cli.done;
  expect(cli.log).toEqual(["start continue", "stop", "reply cancel", "finish"]);
});

test("steering text cannot accidentally approve a paused call", async () => {
  const cli = harness();
  cli.stdin.write("task\n");
  await cli.paused;
  cli.stdin.end("/steer do not approve\n/answer deny\n");
  await cli.done;
  expect(cli.notes).toContain("Approval pending. Reply allow or deny.");
  expect(cli.log).toEqual(["start task", "reply deny", "finish"]);
});

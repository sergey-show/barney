/**
 * Live child-run registry: parent session, budget slice, worktree diffs, abort.
 */

import { captureWorktreeFiles, diffWorktreeFiles } from "../context/sessionRewind.ts";

export type ChildRunView = {
  parentRunId: string;
  childRunId: string;
  agent: string;
  task: string;
  status: "running" | "done" | "aborted" | "failed";
  startedAt: string;
  tokensUsed: number;
  usdUsed: number;
  parentTokensRemaining: number;
  parentUsdRemaining: number;
  diffs: string[];
};

type ChildRunRecord = ChildRunView & {
  abort: AbortController;
  baseline: Record<string, string>;
  worktree: string;
};

export class ChildRunRegistry {
  private readonly rows = new Map<string, ChildRunRecord>();

  start(input: {
    parentRunId: string;
    childRunId: string;
    agent: string;
    task: string;
    worktree: string;
    parentTokensRemaining: number;
    parentUsdRemaining: number;
  }): AbortSignal {
    const abort = new AbortController();
    this.rows.set(input.childRunId, {
      parentRunId: input.parentRunId,
      childRunId: input.childRunId,
      agent: input.agent,
      task: input.task,
      status: "running",
      startedAt: new Date().toISOString(),
      tokensUsed: 0,
      usdUsed: 0,
      parentTokensRemaining: input.parentTokensRemaining,
      parentUsdRemaining: input.parentUsdRemaining,
      diffs: [],
      abort,
      baseline: captureWorktreeFiles(input.worktree),
      worktree: input.worktree,
    });
    return abort.signal;
  }

  refresh(childRunId: string, usage?: { tokensUsed: number; usdUsed: number }): ChildRunView | null {
    const row = this.rows.get(childRunId);
    if (!row) return null;
    if (usage) {
      row.tokensUsed = usage.tokensUsed;
      row.usdUsed = usage.usdUsed;
    }
    if (row.status === "running") {
      row.diffs = diffWorktreeFiles(row.baseline, captureWorktreeFiles(row.worktree));
    }
    return viewOf(row);
  }

  finish(childRunId: string, status: ChildRunView["status"], usage?: { tokensUsed: number; usdUsed: number }): ChildRunView | null {
    const row = this.rows.get(childRunId);
    if (!row) return null;
    if (usage) {
      row.tokensUsed = usage.tokensUsed;
      row.usdUsed = usage.usdUsed;
    }
    row.status = status;
    row.diffs = diffWorktreeFiles(row.baseline, captureWorktreeFiles(row.worktree));
    return viewOf(row);
  }

  abort(childRunId: string): boolean {
    const row = this.rows.get(childRunId);
    if (!row || row.status !== "running") return false;
    row.abort.abort();
    row.status = "aborted";
    return true;
  }

  abortParent(parentRunId: string): number {
    let n = 0;
    for (const row of this.rows.values()) {
      if (row.parentRunId !== parentRunId || row.status !== "running") continue;
      row.abort.abort();
      row.status = "aborted";
      n += 1;
    }
    return n;
  }

  list(parentRunId: string): ChildRunView[] {
    return [...this.rows.values()]
      .filter((row) => row.parentRunId === parentRunId)
      .map((row) => this.refresh(row.childRunId) ?? viewOf(row));
  }

  parentOf(childRunId: string): string | undefined {
    return this.rows.get(childRunId)?.parentRunId;
  }
}

export function mergeAbortSignals(...signals: Array<AbortSignal | undefined>): AbortSignal {
  const controller = new AbortController();
  for (const signal of signals) {
    if (!signal) continue;
    if (signal.aborted) {
      controller.abort();
      return controller.signal;
    }
    signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return controller.signal;
}

function viewOf(row: ChildRunRecord): ChildRunView {
  return {
    parentRunId: row.parentRunId,
    childRunId: row.childRunId,
    agent: row.agent,
    task: row.task,
    status: row.status,
    startedAt: row.startedAt,
    tokensUsed: row.tokensUsed,
    usdUsed: row.usdUsed,
    parentTokensRemaining: row.parentTokensRemaining,
    parentUsdRemaining: row.parentUsdRemaining,
    diffs: [...row.diffs],
  };
}

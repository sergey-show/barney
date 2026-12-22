import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChildRunRegistry, mergeAbortSignals } from "./ChildRunRegistry.ts";

test("child registry records diffs and abort", () => {
  const root = mkdtempSync(join(tmpdir(), "barney-child-"));
  writeFileSync(join(root, "a.ts"), "one\n");
  const registry = new ChildRunRegistry();
  registry.start({
    parentRunId: "p",
    childRunId: "c",
    agent: "writer",
    task: "edit a",
    worktree: root,
    parentTokensRemaining: 1000,
    parentUsdRemaining: 1,
  });
  writeFileSync(join(root, "a.ts"), "two\n");
  const live = registry.refresh("c", { tokensUsed: 12, usdUsed: 0.01 });
  expect(live?.diffs).toContain("~ a.ts");
  expect(live?.tokensUsed).toBe(12);
  expect(registry.abort("c")).toBe(true);
  expect(registry.list("p")[0]?.status).toBe("aborted");
});

test("mergeAbortSignals aborts when either parent fires", () => {
  const a = new AbortController();
  const b = new AbortController();
  const merged = mergeAbortSignals(a.signal, b.signal);
  b.abort();
  expect(merged.aborted).toBe(true);
});

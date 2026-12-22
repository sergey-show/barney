import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  captureWorktreeFiles,
  diffWorktreeFiles,
  readRewindSnapshot,
  restoreWorktreeFiles,
  writeRewindSnapshot,
} from "./sessionRewind.ts";

test("rewind snapshot restores overwritten files and drops new ones", () => {
  const root = mkdtempSync(join(tmpdir(), "barney-rewind-"));
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src", "a.ts"), "one\n");
  const files = captureWorktreeFiles(root);
  writeRewindSnapshot(root, {
    runId: "run1",
    capturedAt: new Date().toISOString(),
    transcriptLen: 2,
    files,
    memory: [],
  });
  writeFileSync(join(root, "src", "a.ts"), "two\n");
  writeFileSync(join(root, "src", "b.ts"), "new\n");
  const snap = readRewindSnapshot(root, "run1");
  expect(snap?.transcriptLen).toBe(2);
  const result = restoreWorktreeFiles(root, snap!.files);
  expect(result.restored).toBeGreaterThan(0);
  expect(readFileSync(join(root, "src", "a.ts"), "utf8")).toBe("one\n");
  expect(captureWorktreeFiles(root)["src/b.ts"]).toBeUndefined();
});

test("diffWorktreeFiles reports added changed and deleted paths", () => {
  const lines = diffWorktreeFiles({ "a.ts": "1" }, { "a.ts": "2", "b.ts": "n" });
  expect(lines).toContain("~ a.ts");
  expect(lines).toContain("+ b.ts");
});

import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatCodeMap, queryWorktreeIndex } from "./worktreeIndex.ts";

test("code index ranks files by identifier overlap", () => {
  const root = mkdtempSync(join(tmpdir(), "barney-index-"));
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src", "auth.ts"), "export function loginCookie() { return 1 }\n");
  writeFileSync(join(root, "src", "math.ts"), "export function add(a: number, b: number) { return a + b }\n");
  const hits = queryWorktreeIndex(root, "login cookie auth", 3);
  expect(hits[0]?.path).toBe("src/auth.ts");
  expect(formatCodeMap(hits)).toContain("src/auth.ts");
});

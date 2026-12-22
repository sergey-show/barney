/**
 * Session rewind: restore worktree files, transcript cursor, and this-run memory
 * to the snapshot taken at the start of the last depth-0 turn.
 * Distinct from per-file fs_restore and ~/.barney self_rollback.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";

const SKIP = new Set([".git", "node_modules", "dist", ".barney"]);
const MAX_FILE = 200_000;
const MAX_FILES = 2500;

export type RewindMemoryNote = {
  key: string;
  title: string;
  body: string;
  tags: string[];
  sourceRunId: string;
  sourceAgentId: string;
};

export type RewindSnapshot = {
  runId: string;
  capturedAt: string;
  transcriptLen: number;
  files: Record<string, string>;
  memory: RewindMemoryNote[];
};

export function rewindDir(worktree: string, runId: string): string {
  return join(worktree, ".barney", "rewind", runId);
}

export function captureWorktreeFiles(worktree: string): Record<string, string> {
  const files: Record<string, string> = {};
  let count = 0;
  const walk = (dir: string) => {
    if (count >= MAX_FILES) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (count >= MAX_FILES) return;
      try {
        const st = statSync(full);
        if (!st.isFile() || st.size > MAX_FILE) continue;
        const buf = readFileSync(full);
        if (buf.includes(0)) continue;
        const rel = relative(worktree, full).split(sep).join("/");
        files[rel] = buf.toString("utf8");
        count += 1;
      } catch {
        /* skip unreadable */
      }
    }
  };
  if (existsSync(worktree)) walk(worktree);
  return files;
}

export function writeRewindSnapshot(worktree: string, snap: RewindSnapshot): void {
  const dir = rewindDir(worktree, snap.runId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "snapshot.json"), `${JSON.stringify(snap)}\n`, "utf8");
}

export function readRewindSnapshot(worktree: string, runId: string): RewindSnapshot | null {
  const path = join(rewindDir(worktree, runId), "snapshot.json");
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as RewindSnapshot;
  } catch {
    return null;
  }
}

export function restoreWorktreeFiles(worktree: string, files: Record<string, string>): { restored: number; removed: number } {
  const current = captureWorktreeFiles(worktree);
  let removed = 0;
  for (const rel of Object.keys(current)) {
    if (rel in files) continue;
    const abs = join(worktree, rel);
    try {
      rmSync(abs, { force: true });
      removed += 1;
    } catch {
      /* skip */
    }
  }
  let restored = 0;
  for (const [rel, body] of Object.entries(files)) {
    const abs = join(worktree, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, body, "utf8");
    restored += 1;
  }
  return { restored, removed };
}

export function diffWorktreeFiles(
  before: Record<string, string>,
  after: Record<string, string>,
  limit = 40,
): string[] {
  const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
  const lines: string[] = [];
  for (const path of [...paths].sort()) {
    if (before[path] === after[path]) continue;
    if (!(path in before)) lines.push(`+ ${path}`);
    else if (!(path in after)) lines.push(`- ${path}`);
    else lines.push(`~ ${path}`);
    if (lines.length >= limit) break;
  }
  return lines;
}

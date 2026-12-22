/**
 * Worktree code index: path + identifier tokens ranked by overlap.
 * Deterministic, no embeddings required.
 */

import { captureWorktreeFiles } from "./sessionRewind.ts";
import { rankBySimilarity, type RecallItem } from "./semanticRecall.ts";

export type IndexHit = {
  path: string;
  preview: string;
};

const IDENT = /[A-Za-z_][A-Za-z0-9_]{2,}/g;

export function buildWorktreeIndex(worktree: string): RecallItem[] {
  const files = captureWorktreeFiles(worktree);
  const items: RecallItem[] = [];
  for (const [path, body] of Object.entries(files)) {
    const idents = [...new Set((body.match(IDENT) ?? []).slice(0, 80))];
    items.push({
      key: path,
      text: `${path}\n${idents.join(" ")}\n${body.slice(0, 400)}`,
    });
  }
  return items;
}

export function queryWorktreeIndex(worktree: string, query: string, limit = 8): IndexHit[] {
  const ranked = rankBySimilarity(query, buildWorktreeIndex(worktree), limit);
  return ranked.map((item) => ({
    path: item.key,
    preview: item.text.split("\n").slice(2).join(" ").slice(0, 120),
  }));
}

export function formatIndexHint(hits: IndexHit[]): string {
  if (!hits.length) return "";
  return `Worktree index:\n${hits.map((hit) => `- ${hit.path}: ${hit.preview}`).join("\n")}`;
}

export function formatCodeMap(hits: IndexHit[]): string {
  if (!hits.length) return "code_map: no matches";
  return hits.map((hit) => `${hit.path}\t${hit.preview}`).join("\n");
}

/**
 * Commons — federated quarantine of admitted lessons.
 * Samost never enters. Episodes are out of v1. Unadmitted writes are refused.
 */

import { contentHash, type CommonsEntry, type CommonsKind } from "./types.ts";

const ALLOWED: ReadonlySet<string> = new Set(["failure_rule", "skill_meta"]);

export type CommonsPublishDecision =
  | { admit: true; entry: CommonsEntry }
  | { admit: false; reason: string };

export function decideCommonsPublish(input: {
  kind: string;
  admittedLocally: boolean;
  sourceMeshId: string;
  title: string;
  body: string;
  hash?: string;
  nowIso?: string;
}): CommonsPublishDecision {
  const kind = input.kind.trim();
  if (kind === "samost" || kind === "self") {
    return { admit: false, reason: "commons · Samost is personal" };
  }
  if (kind === "episode") {
    return { admit: false, reason: "commons · episodes are out of v1" };
  }
  if (!ALLOWED.has(kind)) {
    return { admit: false, reason: `commons · kind ${kind} not writable` };
  }
  if (!input.admittedLocally) {
    return { admit: false, reason: "commons · local admission required" };
  }
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title || !body) return { admit: false, reason: "commons · empty title/body" };
  if (!input.sourceMeshId.trim()) return { admit: false, reason: "commons · missing source_mesh_id" };
  const hash = contentHash(`${kind}\n${title}\n${body}`);
  if (input.hash && input.hash !== hash) {
    return { admit: false, reason: "commons · hash mismatch" };
  }
  return {
    admit: true,
    entry: {
      kind: kind as CommonsKind,
      sourceMeshId: input.sourceMeshId,
      hash,
      title: title.slice(0, 160),
      body: body.slice(0, 4_000),
      admitted: true,
      at: input.nowIso ?? new Date().toISOString(),
    },
  };
}

export function formatCommonsHint(entries: CommonsEntry[], query: string, limit = 5): string {
  if (!entries.length) return "";
  const q = query.toLowerCase();
  const ranked = [...entries].sort((a, b) => score(b, q) - score(a, q) || a.hash.localeCompare(b.hash));
  const picked = ranked.filter((e) => score(e, q) > 0).slice(0, limit);
  const rows = (picked.length ? picked : ranked.slice(0, Math.min(2, limit)));
  if (!rows.length) return "";
  return [
    "mesh_commons (admitted lessons; provenance mesh:…):",
    ...rows.map((e) => `- [${e.kind}] ${e.title} · mesh:${e.sourceMeshId} · ${e.body.slice(0, 180)}`),
  ].join("\n");
}

function score(entry: CommonsEntry, query: string): number {
  if (!query.trim()) return 0;
  const hay = `${entry.title} ${entry.body}`.toLowerCase();
  let n = 0;
  for (const tok of query.split(/[^a-z0-9_-]+/i).filter((t) => t.length > 2)) {
    if (hay.includes(tok.toLowerCase())) n += 1;
  }
  return n;
}

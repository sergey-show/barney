/**
 * Arena channel: typed messages, role gates, digest for the executor.
 * Arena is not memory — digest is ephemeral context.
 */

import type { ArenaDigest, ArenaKind, ArenaMessage, MeshQuest, MeshRole } from "./types.ts";

const EXECUTOR_ONLY: ReadonlySet<ArenaKind> = new Set(["PROBE", "SOLUTION_DRAFT", "COMMIT"]);
const ADVISOR_KINDS: ReadonlySet<ArenaKind> = new Set(["HINT", "CAPSULE_OFFER", "CHALLENGE", "NACK", "EVIDENCE"]);

export function canPostArena(role: MeshRole, kind: ArenaKind): boolean {
  if (role === "executor") return true;
  if (role === "advisor" || role === "herald") return ADVISOR_KINDS.has(kind);
  return false;
}

export function assertArenaPost(input: {
  quest: MeshQuest;
  from: string;
  kind: ArenaKind;
  role: MeshRole;
}): void {
  if (input.quest.phase !== "ARENA" && input.quest.phase !== "ELECTED") {
    throw new Error(`mesh · arena closed in ${input.quest.phase}`);
  }
  if (EXECUTOR_ONLY.has(input.kind) && input.from !== input.quest.executorMeshId) {
    throw new Error(`mesh · ${input.kind} is executor-only`);
  }
  if (!canPostArena(input.role, input.kind)) {
    throw new Error(`mesh · role ${input.role} cannot post ${input.kind}`);
  }
}

export function digestArena(questId: string, messages: ArenaMessage[], opts?: { hintLimit?: number }): ArenaDigest {
  const hintLimit = opts?.hintLimit ?? 8;
  const ordered = [...messages].sort((a, b) => a.lamport - b.lamport || a.at.localeCompare(b.at));
  const hints: string[] = [];
  const offers: ArenaDigest["offers"] = [];
  const challenges: string[] = [];
  const evidence: string[] = [];
  let draft: string | null = null;
  let commit: string | null = null;
  for (const msg of ordered) {
    if (msg.kind === "HINT") hints.push(`${msg.from}: ${msg.body}`);
    else if (msg.kind === "CAPSULE_OFFER") {
      offers.push({ from: msg.from, hash: msg.hash ?? "", body: msg.body });
    } else if (msg.kind === "CHALLENGE" || msg.kind === "NACK") {
      challenges.push(`${msg.from}: ${msg.body}`);
    } else if (msg.kind === "EVIDENCE") evidence.push(`${msg.from}: ${msg.body}`);
    else if (msg.kind === "SOLUTION_DRAFT") draft = msg.body;
    else if (msg.kind === "COMMIT") commit = msg.body;
  }
  return {
    questId,
    hints: hints.slice(-hintLimit),
    offers: offers.slice(-6),
    challenges: challenges.slice(-4),
    evidence: evidence.slice(-4),
    draft,
    commit,
    messageCount: ordered.length,
  };
}

export function formatArenaDigest(digest: ArenaDigest): string {
  const lines = [`mesh_arena quest=${digest.questId} msgs=${digest.messageCount}`];
  if (digest.hints.length) lines.push(`hints:\n${digest.hints.map((h) => `- ${h}`).join("\n")}`);
  if (digest.offers.length) {
    lines.push(`capsule_offers:\n${digest.offers.map((o) => `- ${o.from} ${o.hash} ${o.body}`).join("\n")}`);
  }
  if (digest.challenges.length) {
    lines.push(`challenges:\n${digest.challenges.map((c) => `- ${c}`).join("\n")}`);
  }
  if (digest.evidence.length) lines.push(`evidence:\n${digest.evidence.map((e) => `- ${e}`).join("\n")}`);
  if (digest.draft) lines.push(`draft: ${digest.draft.slice(0, 400)}`);
  if (digest.commit) lines.push(`commit: ${digest.commit.slice(0, 400)}`);
  return lines.join("\n");
}

/**
 * Barney Mesh (SMP) — protocol types.
 *
 * Pure data. No I/O, no LLM. Laws live in sibling modules.
 */

import { createHash } from "node:crypto";
import { join } from "node:path";
import type { CapabilityBand } from "../context/capabilityMap.ts";

export const MESH_PROTOCOL = "smp/1" as const;

export type MeshCap = "graft_out" | "advise" | "execute";

export type MeshDomainAd = {
  key: string;
  band: CapabilityBand;
  strength: number;
  skillCount: number;
  frozenCount: number;
  updatedAt: string;
};

export type MeshCard = {
  protocol: typeof MESH_PROTOCOL;
  meshId: string;
  agentId: string;
  endpoint: string;
  taskClass: string;
  domains: MeshDomainAd[];
  caps: MeshCap[];
  pubkey?: string;
  homeEpoch: string;
  heartbeatAt: string;
};

export type BidMode = "execute" | "advise" | "abstain";

export type MeshBid = {
  meshId: string;
  domainKey: string;
  strength: number;
  band: CapabilityBand;
  evidenceRefs: string[];
  frozenCount: number;
  mode: BidMode;
  /** The bidder explicitly accepts an unattended turn from this herald. */
  remote?: boolean;
  at: string;
};

export type QuestPhase =
  | "OPEN"
  | "BIDDING"
  | "ELECTED"
  | "ARENA"
  | "COMMIT"
  | "GRAFT_BACK"
  | "CLOSED"
  | "SOLO"
  | "ABORT";

export type MeshQuest = {
  id: string;
  goal: string;
  domainHint: string;
  budgetMs: number;
  phase: QuestPhase;
  heraldMeshId: string;
  executorMeshId: string | null;
  advisorMeshIds: string[];
  bids: MeshBid[];
  openedAt: string;
  biddingUntil: string;
  electedAt?: string;
  claimId?: string;
  commit?: { meshId: string; text: string; at: string };
  /** Return offers are for the herald, separate from incoming arena offers. */
  graftBack?: { hashes: string[]; receivedAt?: string };
  closedAt?: string;
  abortReason?: string;
};

export type ArenaKind =
  | "HINT"
  | "CAPSULE_OFFER"
  | "PROBE"
  | "EVIDENCE"
  | "SOLUTION_DRAFT"
  | "CHALLENGE"
  | "NACK"
  | "COMMIT";

export type ArenaMessage = {
  id: string;
  questId: string;
  from: string;
  kind: ArenaKind;
  body: string;
  lamport: number;
  at: string;
  /** Capsule content hash for CAPSULE_OFFER. */
  hash?: string;
};

export type ArenaDigest = {
  questId: string;
  hints: string[];
  offers: Array<{ from: string; hash: string; body: string }>;
  challenges: string[];
  evidence: string[];
  draft: string | null;
  commit: string | null;
  messageCount: number;
};

export type CommonsKind = "failure_rule" | "skill_meta";

export type CommonsEntry = {
  kind: CommonsKind;
  sourceMeshId: string;
  hash: string;
  title: string;
  body: string;
  admitted: true;
  at: string;
};

export type MeshRole = "none" | "herald" | "executor" | "advisor" | "solo";

export type MeshAssignment = {
  questId: string;
  goal: string;
  claimId: string;
  deadline: number;
};

export type MeshSolveView = {
  enabled: boolean;
  role: MeshRole;
  questId?: string;
  executorMeshId?: string | null;
  claimId?: string;
  awaitRemote?: boolean;
  digest: string;
  commons: string;
};

export const BAND_RANK: Record<CapabilityBand, number> = {
  strong: 4,
  ok: 3,
  unknown: 2,
  weak: 1,
  decay: 0,
};

export const PRESENCE_TTL_MS = 90_000;
export const HEARTBEAT_MS = 30_000;
export const BIDDING_MS = 8_000;

export function contentHash(body: string): string {
  return createHash("sha256").update(body).digest("hex").slice(0, 32);
}

export function meshRootFromEnv(home: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const dir = String(env.BARNEY_MESH_DIR ?? "").trim();
  if (dir) return dir;
  if (String(env.BARNEY_MESH ?? "").trim() === "1") return join(home, "mesh");
  return null;
}

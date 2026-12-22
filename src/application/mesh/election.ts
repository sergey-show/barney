/**
 * Deterministic executor election from published domain weights.
 * LLM never votes. Role is a function of bids + MeshCards.
 */

import { domainKey } from "../autonomy/domainSubBodies.ts";
import { domainOverlap } from "../autonomy/capsuleGraft.ts";
import { BAND_RANK, type MeshBid, type MeshCard, type MeshDomainAd } from "./types.ts";

export type ElectResult =
  | { kind: "elected"; executorMeshId: string; advisorMeshIds: string[]; reason: string }
  | { kind: "solo"; reason: string };

export function overlappingDomain(hint: string, key: string): boolean {
  const h = domainKey(hint || "general");
  const k = domainKey(key || "general");
  if (!hint.trim() || h === "general") return true;
  if (h === k) return true;
  return domainOverlap(hint, key);
}

export function bestDomainAd(card: MeshCard, hint: string): MeshDomainAd | null {
  const rows = card.domains.filter((d) => overlappingDomain(hint, d.key));
  if (!rows.length) return null;
  return [...rows].sort(compareAds)[0] ?? null;
}

function compareAds(a: MeshDomainAd, b: MeshDomainAd): number {
  if (b.strength !== a.strength) return b.strength - a.strength;
  const bd = BAND_RANK[b.band] - BAND_RANK[a.band];
  if (bd !== 0) return bd;
  return b.frozenCount - a.frozenCount;
}

export function bidFromCard(card: MeshCard, hint: string, at: string): MeshBid {
  const ad = bestDomainAd(card, hint);
  if (!ad) {
    return {
      meshId: card.meshId,
      domainKey: domainKey(hint || card.taskClass),
      strength: 0,
      band: "unknown",
      evidenceRefs: [],
      frozenCount: 0,
      mode: card.caps.includes("advise") ? "advise" : "abstain",
      at,
    };
  }
  const canExecute = card.caps.includes("execute") && (ad.band === "strong" || ad.band === "ok");
  const canAdvise = card.caps.includes("advise");
  const mode = canExecute ? "execute" : canAdvise ? "advise" : "abstain";
  return {
    meshId: card.meshId,
    domainKey: ad.key,
    strength: ad.strength,
    band: ad.band,
    evidenceRefs: [`${ad.key}:${ad.skillCount}`],
    frozenCount: ad.frozenCount,
    mode,
    at,
  };
}

function isWeak(bid: MeshBid): boolean {
  return bid.band === "weak" || bid.band === "decay" || bid.band === "unknown" || bid.strength < 0.35;
}

export function compareBids(a: MeshBid, b: MeshBid): number {
  if (b.strength !== a.strength) return b.strength - a.strength;
  const bd = BAND_RANK[b.band] - BAND_RANK[a.band];
  if (bd !== 0) return bd;
  if (b.frozenCount !== a.frozenCount) return b.frozenCount - a.frozenCount;
  return a.meshId.localeCompare(b.meshId);
}

/**
 * Elect one executor.
 * - Overlap with domain hint
 * - Max strength, then band, then frozen count, then lex mesh_id
 * - If every execute-bid is weak → SOLO
 */
export function electExecutor(bids: MeshBid[], domainHint: string): ElectResult {
  const overlapping = bids.filter((b) => overlappingDomain(domainHint, b.domainKey));
  const execute = overlapping.filter((b) => b.mode === "execute");
  if (!execute.length) {
    return { kind: "solo", reason: "no execute bids in domain" };
  }
  if (execute.every(isWeak)) {
    return { kind: "solo", reason: "all execute bids weak" };
  }
  const ranked = [...execute].sort(compareBids);
  const winner = ranked[0]!;
  const advisors = overlapping
    .filter((b) => b.meshId !== winner.meshId && b.mode !== "abstain")
    .map((b) => b.meshId)
    .sort((a, b) => a.localeCompare(b));
  return {
    kind: "elected",
    executorMeshId: winner.meshId,
    advisorMeshIds: advisors,
    reason: `elect ${winner.meshId} strength=${winner.strength} band=${winner.band}`,
  };
}

export function roleOnQuest(
  quest: { executorMeshId: string | null; advisorMeshIds: string[]; heraldMeshId: string; phase: string },
  meshId: string,
): "none" | "herald" | "executor" | "advisor" | "solo" {
  if (quest.phase === "SOLO" && quest.heraldMeshId === meshId) return "solo";
  if (quest.executorMeshId === meshId) return "executor";
  if (quest.advisorMeshIds.includes(meshId)) return "advisor";
  if (quest.heraldMeshId === meshId) return "herald";
  return "none";
}

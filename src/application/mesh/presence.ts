import { PRESENCE_TTL_MS, type MeshCard } from "./types.ts";

export function isFresh(card: MeshCard, nowMs: number, ttlMs = PRESENCE_TTL_MS): boolean {
  const at = Date.parse(card.heartbeatAt);
  if (!Number.isFinite(at)) return false;
  return nowMs - at <= ttlMs;
}

export function liveCards(cards: MeshCard[], nowMs: number, ttlMs = PRESENCE_TTL_MS): MeshCard[] {
  return cards.filter((card) => isFresh(card, nowMs, ttlMs));
}

export function parseMeshCard(raw: unknown): MeshCard | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<MeshCard>;
  if (!row.meshId || !row.agentId || !row.heartbeatAt) return null;
  return {
    protocol: "smp/1",
    meshId: String(row.meshId),
    agentId: String(row.agentId),
    endpoint: String(row.endpoint ?? ""),
    taskClass: String(row.taskClass ?? "general"),
    domains: Array.isArray(row.domains) ? row.domains.map(normalizeAd).filter(Boolean) as MeshCard["domains"] : [],
    caps: Array.isArray(row.caps)
      ? row.caps.filter((c): c is MeshCard["caps"][number] => c === "graft_out" || c === "advise" || c === "execute")
      : ["advise", "execute"],
    pubkey: row.pubkey ? String(row.pubkey) : undefined,
    homeEpoch: String(row.homeEpoch ?? "0"),
    heartbeatAt: String(row.heartbeatAt),
  };
}

function normalizeAd(row: MeshCard["domains"][number] | undefined): MeshCard["domains"][number] | null {
  if (!row || !row.key) return null;
  return {
    key: String(row.key),
    band: row.band === "strong" || row.band === "ok" || row.band === "weak" || row.band === "decay" ? row.band : "unknown",
    strength: Number(row.strength) || 0,
    skillCount: Number(row.skillCount) || 0,
    frozenCount: Number(row.frozenCount) || 0,
    updatedAt: String(row.updatedAt ?? ""),
  };
}

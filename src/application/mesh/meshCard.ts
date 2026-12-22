import type { SkillBodyRecord } from "../context/bodyStability.ts";
import { buildDomainSubBodies, domainKey } from "../autonomy/domainSubBodies.ts";
import type { MeshCard, MeshCap, MeshDomainAd } from "./types.ts";
import { MESH_PROTOCOL } from "./types.ts";

export function domainsFromSkills(skills: SkillBodyRecord[], nowMs = Date.now()): MeshDomainAd[] {
  const nowIso = new Date(nowMs).toISOString();
  return buildDomainSubBodies(skills, nowMs).map((body) => ({
    key: body.domain,
    band: body.band,
    strength: body.avgStrength,
    skillCount: body.skillCount,
    frozenCount: skills.filter((rec) => rec.status === "frozen" && domainKey(rec.bornFromClass || rec.bornFromMode || rec.name) === body.domain).length,
    updatedAt: nowIso,
  }));
}

export function buildMeshCard(input: {
  meshId: string;
  agentId: string;
  endpoint: string;
  taskClass: string;
  skills: SkillBodyRecord[];
  homeEpoch?: string;
  caps?: MeshCap[];
  nowMs?: number;
}): MeshCard {
  const nowMs = input.nowMs ?? Date.now();
  return {
    protocol: MESH_PROTOCOL,
    meshId: input.meshId,
    agentId: input.agentId,
    endpoint: input.endpoint,
    taskClass: input.taskClass,
    domains: domainsFromSkills(input.skills, nowMs),
    caps: input.caps ?? ["graft_out", "advise", "execute"],
    homeEpoch: input.homeEpoch ?? "0",
    heartbeatAt: new Date(nowMs).toISOString(),
  };
}

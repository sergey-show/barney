import { admitGraft, type ExternalCapsule } from "../autonomy/capsuleGraft.ts";
import type { SkillBodyRecord } from "../context/bodyStability.ts";
import { redactSecrets } from "../context/packSession.ts";
import { contentHash } from "./types.ts";

export const MAX_RETURN_SKILLS = 3;

/** Export only the portable procedure. Never copy the worker's plugin, environment or scores. */
export function returnCapsule(
  skill: SkillBodyRecord,
  mask: (text: string) => string,
): ExternalCapsule | null {
  return portableReturn({
    name: skill.name,
    klass: skill.bornFromClass,
    sourceStatus: skill.status,
    procedure: skill.procedure ?? [],
  }, mask);
}

export function portableReturn(input: ExternalCapsule, mask: (text: string) => string = (text) => text): ExternalCapsule | null {
  const { name, klass, sourceStatus, procedure } = input;
  if (sourceStatus !== "verified" && sourceStatus !== "frozen") return null;
  if (typeof name !== "string" || typeof klass !== "string" || !Array.isArray(procedure)
    || procedure.some((step) => typeof step !== "string")) return null;
  if (mask(redactSecrets(name)) !== name || mask(redactSecrets(klass)) !== klass) return null;
  const capsule = { name, klass, sourceStatus, procedure: procedure.map((step) => mask(redactSecrets(step))) };
  const decision = admitGraft({ capsule, targetTaskClass: klass });
  if (!decision.admit || !decision.record.procedure) return null;
  return { ...capsule, procedure: decision.record.procedure };
}

export function returnHash(capsule: ExternalCapsule): string {
  return contentHash(`graft_back\n${JSON.stringify(capsule)}`);
}

export function checkedReturn(hash: string, capsule: ExternalCapsule | null): ExternalCapsule | null {
  if (!capsule || returnHash(capsule) !== hash) return null;
  return portableReturn(capsule);
}

/**
 * Plan freeze: the first plan_set writes a frozen checklist.
 * Later plan_set calls fail until the operator thaws the plan.
 */

export const PLAN_FROZEN_TAG = "plan-frozen";

export function planIsFrozen(tags: string[] | undefined): boolean {
  return Boolean(tags?.includes(PLAN_FROZEN_TAG));
}

export function freezePlanTags(tags: string[] = []): string[] {
  return [...new Set([...tags, "plan", PLAN_FROZEN_TAG])];
}

export function thawPlanTags(tags: string[] = []): string[] {
  return tags.filter((tag) => tag !== PLAN_FROZEN_TAG);
}

export function parsePlanTasks(body: string): string[] {
  return body
    .split(/\n+/)
    .map((line) => line.replace(/^\d+[.)]\s*/, "").replace(/^Analysis:\s*/i, "").trim())
    .filter((line) => line.length > 3 && !/^analysis:/i.test(line));
}

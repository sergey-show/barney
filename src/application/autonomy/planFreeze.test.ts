import { expect, test } from "bun:test";
import { freezePlanTags, parsePlanTasks, planIsFrozen, thawPlanTags } from "./planFreeze.ts";

test("freeze and thaw tags", () => {
  const frozen = freezePlanTags(["plan"]);
  expect(planIsFrozen(frozen)).toBe(true);
  expect(planIsFrozen(thawPlanTags(frozen))).toBe(false);
});

test("parsePlanTasks strips numbering", () => {
  expect(parsePlanTasks("1. Write out.md\n2. Run tests")).toEqual(["Write out.md", "Run tests"]);
});

import { expect, spyOn, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Kernel } from "../../composition/Kernel.ts";
import { HARD_TRANSFER_CASES, type HardTransferCase } from "./fourHandCurriculum.ts";
import { formatFourHandReport, runFourHandCurriculum } from "./fourHandRunner.ts";

// Keep real train homes, skill writes and report serialization; never call a model.
async function runFixture(overrides: Partial<HardTransferCase>) {
  const scratch = mkdtempSync(join(tmpdir(), "fourhand-test-"));
  const item: HardTransferCase = {
    ...HARD_TRANSFER_CASES[0]!,
    id: "fixture",
    verifyTest: () => ({ ok: true, detail: "test passed" }),
    ...overrides,
  };
  const pinnedAtTest: boolean[] = [];
  const send = spyOn(Kernel.prototype, "send").mockImplementation(async function (this: Kernel, id, goal) {
    const run = await this.getRun(id);
    if (!run) throw new Error("missing fixture run");
    if (goal === item.testGoal) {
      pinnedAtTest.push((await this.boot()).skillsLock.has("skill", "house-redact-tokens"));
    }
    run.attempts = 1;
    return run;
  });
  HARD_TRANSFER_CASES.push(item);
  try {
    const report = await runFourHandCurriculum({
      caseIds: [item.id], scratch, outDir: scratch, providerModel: "fixture", providerName: "fixture",
    });
    const result = report.cases[0]!;
    expect(JSON.parse(readFileSync(join(scratch, "fourhand-report.json"), "utf8"))).toEqual(report);
    expect(JSON.parse(readFileSync(join(scratch, "fixture.json"), "utf8"))).toEqual(result);
    expect(result.arms.map((a) => a.arm)).toEqual(["kernel-train", "kernel-test", "no-kernel", "kernel-fresh"]);
    return { report, result, train: result.arms[0]!, pinnedAtTest };
  } finally {
    HARD_TRANSFER_CASES.pop();
    send.mockRestore();
    rmSync(scratch, { recursive: true, force: true });
  }
}

test("a failed train goal stays failed after later passes; test runs without a seed", async () => {
  let i = 0;
  const { result, train, pinnedAtTest } = await runFixture({
    trainGoals: ["first", "second"],
    verifyTrain: () => ++i === 1 ? { ok: false, detail: "bad output" } : { ok: true, detail: "good output" },
  });
  expect(train.ok).toBe(false);
  expect(train.attempts).toBe(2);
  expect(train.detail).toContain("train[0] fail bad output");
  expect(train.detail).toContain("train[1] PASS good output");
  expect(result.arms[1]!.ok).toBe(true);
  expect(result.skillSeeded).toBe(false);
  expect(pinnedAtTest).toEqual([false, false, false]);
});

test("no verifier and no goals are unverified, never successful or seeded", async () => {
  for (const overrides of [{ verifyTrain: undefined }, { trainGoals: [] }]) {
    const { result, train, pinnedAtTest } = await runFixture(overrides);
    expect(train.ok).toBe(false);
    expect(train.detail).toContain("unverified");
    expect(result.skillSeeded).toBe(false);
    expect(pinnedAtTest).toEqual([false, false, false]);
  }
});

test("verified training and completed seeding survive a test crash; legacy fields remain optional", async () => {
  const { report, result, train, pinnedAtTest } = await runFixture({
    verifyTrain: () => ({ ok: true, detail: "verified" }),
    verifyTest: () => { throw new Error("test crash"); },
  });
  expect(train.ok).toBe(true);
  expect(result.arms[1]!.detail).toContain("test crash");
  expect(result.skillSeeded).toBe(true);
  expect(pinnedAtTest).toEqual([true, false, false]);
  expect(report.metrics.skillReuseRate).toBe(0);
  if (existsSync(join(import.meta.dir, "../../../.git")) && Bun.which("git")) {
    expect(report.codeRevision).toMatch(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  } else {
    expect(report.codeRevision).toBeNull();
  }
  expect(formatFourHandReport(report)).toContain("skill_seeded: true");
  delete report.codeRevision;
  delete result.skillSeeded;
  expect(formatFourHandReport(report)).not.toContain("skill_seeded:");
});

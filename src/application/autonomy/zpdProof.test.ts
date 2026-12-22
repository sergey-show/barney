import { expect, test } from "bun:test";
import {
  judgeSoftZpd3,
  judgeZpd3Proof,
  isProofCommand,
  ZPD_FAIL_MARK,
  ZPD_PASS_MARK,
  zpd3ProofPath,
} from "./zpdProof.ts";
import { drillGoalForZpd, proposeAgendaItem } from "./agenda.ts";
import { TextAnalyticsOracle } from "../../infrastructure/oracle/TextAnalyticsOracle.ts";
import { softComplaintCases } from "../evaluation/softTransferCurriculum.ts";

test("zpd3 proof path is local executable", () => {
  expect(zpd3ProofPath("secret-leak")).toBe("proof-secret-leak.py");
});

test("ZPD-3 drill goal requires fail/pass markers", () => {
  const goal = drillGoalForZpd({
    failClass: "secret-leak",
    hint: "mask keys",
    count: 5,
    source: "capability",
  }, 3);
  expect(goal).toMatch(/ZPD-3/);
  expect(goal).toContain("proof-secret-leak.py");
  expect(goal).toContain(ZPD_FAIL_MARK);
  expect(goal).toContain(ZPD_PASS_MARK);
  expect(goal).not.toMatch(/rehearsal-/);
  expect(proposeAgendaItem({
    failClass: "a",
    hint: "h",
    count: 5,
    source: "backlog",
  }).goal).toMatch(/proof-a\.py|ZPD_PROOF/);
});

test("ZPD-3 soft drill uses harness JSON not proof.py", () => {
  const goal = drillGoalForZpd({
    failClass: "soft-complaint-evasion",
    hint: "ban as an ai",
    count: 5,
    source: "capability",
  }, 3);
  expect(goal).toMatch(/ZPD-3 soft/);
  expect(goal).toMatch(/soft-zpd-.*\.json/);
  expect(goal).not.toMatch(/\.py/);
});

test("only a direct invocation of the assigned script counts", () => {
  expect(isProofCommand("python3 ./proof-test.py", "test")).toBe(true);
  for (const cmd of ["python3 proof-other.py", "cat proof-test.py", "python3 proof-test.py || echo ok",
    "python3 proof-test.py 2>&1", "echo python3 proof-test.py", "python3 proof-test.py\ntrue"]) {
    expect(isProofCommand(cmd, "test")).toBe(false);
  }
});

test("full proof needs unchanged local files, exit zero and exact ordered stdout lines", () => {
  const script = "print('test')";
  const stdout = `${ZPD_FAIL_MARK}\r\n${ZPD_PASS_MARK}\r\n`;
  const execution = { script, stdout, exitCode: 0 };
  const input = { failClass: "test", script, recovery: "correct the input", execution };
  expect(judgeZpd3Proof(input).ok).toBe(true);
  for (const change of [
    { script: null }, { script: "changed" }, { recovery: " " }, { execution: undefined },
    { execution: { ...execution, exitCode: 1 } },
    ...[ZPD_FAIL_MARK, ZPD_PASS_MARK, `${ZPD_PASS_MARK}\n${ZPD_FAIL_MARK}`, `prefix ${stdout}`,
      `${ZPD_FAIL_MARK}\n${ZPD_PASS_MARK}0`].map((text) => ({ execution: { ...execution, stdout: text } })),
  ]) {
    expect(judgeZpd3Proof({ ...input, ...change }).ok).toBe(false);
  }
});

test("adaptive soft drills request the harness the kernel will judge", () => {
  const item = proposeAgendaItem({ failClass: "report", hint: "sort JSON keys", count: 3, source: "episode" });
  expect(item.goal).toContain("soft-zpd-report.json");
  expect(item.goal).not.toContain("proof-report.py");
});

test("judgeSoftZpd3 uses oracle fail→pass with shared markers", () => {
  const c = softComplaintCases[0]!;
  const verdict = judgeSoftZpd3(new TextAnalyticsOracle(), {
    failClass: c.failClass,
    failArtifact: c.lazyOrBad,
    passArtifact: c.good,
    expectations: c.expectations,
    recoveryNote: c.recoveryNote,
  });
  expect(verdict.ok).toBe(true);
  expect(verdict.evidenceLine).toContain(ZPD_FAIL_MARK);
  expect(verdict.evidenceLine).toContain(ZPD_PASS_MARK);
});

/**
 * ZPD-3 executable proof: fail the old path, pass the new — review-by-result for drills.
 * DevOps path: only the observed stdout of a direct shell invocation counts.
 * Soft path: OraclePort verifies fail/pass artifacts; same marker strings for SkillsLock.
 */

import type { ExpectationMatrix } from "../../domain/oracle/Oracle.ts";
import { formatOracleEvidence } from "../../domain/oracle/Oracle.ts";
import type { OraclePort } from "../ports.ts";

export const ZPD_FAIL_MARK = "ZPD_PROOF fail=1";
export const ZPD_PASS_MARK = "ZPD_PROOF pass=1";

/** Soft ZPD-3 harness: adversarial pair + declared matrix (no .py required). */
export type SoftZpdHarness = {
  failClass: string;
  failArtifact: string;
  passArtifact: string;
  expectations: ExpectationMatrix;
  recoveryNote?: string;
};

function classSlug(failClass: string): string {
  return failClass.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "general";
}

export function zpd3ProofPath(failClass: string): string {
  return `proof-${classSlug(failClass)}.py`;
}

export function zpd3RecoveryPath(failClass: string): string {
  return `recovery-${classSlug(failClass)}.md`;
}

export function zpd3HarnessPath(failClass: string): string {
  return `soft-zpd-${classSlug(failClass)}.json`;
}

export type Zpd3ProofVerdict = {
  ok: boolean;
  reason: string;
  hasScript: boolean;
  failShown: boolean;
  passShown: boolean;
};

export type SoftZpdVerdict = Zpd3ProofVerdict & {
  evidenceLine: string;
  failOracleOk: boolean;
  passOracleOk: boolean;
};

/**
 * Soft ZPD-3 gate: oracle must reject failArtifact and accept passArtifact.
 * Emits the same ZPD_PROOF markers so SkillsLock / agenda stay domain-agnostic.
 */
export function judgeSoftZpd3(
  oracle: OraclePort,
  harness: SoftZpdHarness,
): SoftZpdVerdict {
  const failV = oracle.verify(harness.failArtifact, harness.expectations);
  const passV = oracle.verify(harness.passArtifact, harness.expectations);
  const oldFails = !failV.ok;
  const newPasses = passV.ok;
  const hasRecovery = Boolean(harness.recoveryNote?.trim());
  const evidenceLine = [
    oldFails ? ZPD_FAIL_MARK : null,
    newPasses ? ZPD_PASS_MARK : null,
    formatOracleEvidence({
      ...failV,
      markers: { ...failV.markers, zpdFail: oldFails, zpdPass: false },
    }),
    formatOracleEvidence({
      ...passV,
      markers: { ...passV.markers, zpdFail: false, zpdPass: newPasses },
    }),
  ].filter(Boolean).join("\n");

  if (!hasRecovery) {
    return {
      ok: false,
      reason: `missing recovery note for ${harness.failClass}`,
      hasScript: true,
      failShown: oldFails,
      passShown: newPasses,
      evidenceLine,
      failOracleOk: failV.ok,
      passOracleOk: passV.ok,
    };
  }
  if (!oldFails) {
    return {
      ok: false,
      reason: `fail arm did not fail under oracle (${ZPD_FAIL_MARK})`,
      hasScript: true,
      failShown: false,
      passShown: newPasses,
      evidenceLine,
      failOracleOk: failV.ok,
      passOracleOk: passV.ok,
    };
  }
  if (!newPasses) {
    return {
      ok: false,
      reason: `pass arm did not pass under oracle (${ZPD_PASS_MARK})`,
      hasScript: true,
      failShown: true,
      passShown: false,
      evidenceLine,
      failOracleOk: failV.ok,
      passOracleOk: passV.ok,
    };
  }
  return {
    ok: true,
    reason: "oracle fail→pass proven",
    hasScript: true,
    failShown: true,
    passShown: true,
    evidenceLine,
    failOracleOk: failV.ok,
    passOracleOk: passV.ok,
  };
}

/** A single invocation, captured before stderr, tool annotations or model text are added. */
export type ProofExecution = {
  script: string;
  exitCode: number;
  stdout: string;
};

export function isProofCommand(command: string, failClass: string): boolean {
  const match = /^python(?:3(?:\.\d+)?)?[ \t]+(?:\.\/)?([\w-]+\.py)$/.exec(command.trim());
  return match?.[1] === zpd3ProofPath(failClass);
}

export function judgeZpd3Proof(input: {
  failClass: string;
  script: string | null;
  recovery: string | null;
  execution?: ProofExecution;
}): Zpd3ProofVerdict {
  const name = zpd3ProofPath(input.failClass);
  const { execution } = input;
  const lines = execution?.stdout.split(/\r?\n/) ?? [];
  const fail = lines.indexOf(ZPD_FAIL_MARK);
  const pass = lines.indexOf(ZPD_PASS_MARK);
  const flags = { hasScript: Boolean(input.script?.trim()), failShown: fail >= 0, passShown: pass >= 0 };
  const reject = (reason: string) => ({ ...flags, ok: false, reason });
  if (!flags.hasScript) return reject(`missing executable proof ${name}`);
  if (!input.recovery?.trim()) return reject(`missing ${zpd3RecoveryPath(input.failClass)}`);
  if (!execution) return reject(`no direct execution of ${name}`);
  if (execution.script !== input.script) return reject(`${name} changed after launch`);
  if (execution.exitCode !== 0) return reject(`${name} exited with ${execution.exitCode}`);
  if (fail < 0 || pass < 0 || pass < fail) return reject(`expected ${ZPD_FAIL_MARK} then ${ZPD_PASS_MARK} on stdout`);
  return { ...flags, ok: true, reason: `${name} exited 0 with ordered fail+pass markers` };
}

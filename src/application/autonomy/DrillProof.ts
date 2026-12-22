import type { Run } from "../../domain/run/Run.ts";
import { markPassedRun } from "../context/validationLedger.ts";
import type { OraclePort } from "../ports.ts";
import { parseSoftZpdHarness } from "./softZpdHarness.ts";
import {
  isProofCommand,
  judgeSoftZpd3,
  judgeZpd3Proof,
  type ProofExecution,
  zpd3HarnessPath,
  zpd3ProofPath,
  zpd3RecoveryPath,
} from "./zpdProof.ts";

/** One self-run only. Never execute a model-written file again to check it. */
export class DrillProof {
  private execution?: ProofExecution;
  private passedRun?: Run;

  constructor(
    private readonly failClass: string,
    private readonly soft: boolean,
    private readonly read: (name: string) => string | null,
    private readonly oracle: OraclePort,
  ) {}

  onShellStart(command: string) {
    if (this.soft || !isProofCommand(command, this.failClass)) return;
    this.execution = undefined;
    const script = this.read(zpd3ProofPath(this.failClass));
    if (!script) return;
    return (exitCode: number, stdout: string) => {
      this.execution = { script, exitCode, stdout };
    };
  }

  /** The file ledger must see the actual check before the generic reviewer runs. */
  validateFiles(run: Run): void {
    if (!this.check().ok) return;
    markPassedRun(run.id.value, zpd3RecoveryPath(this.failClass));
    markPassedRun(run.id.value, this.soft ? zpd3HarnessPath(this.failClass) : zpd3ProofPath(this.failClass));
  }

  private check() {
    const recovery = this.read(zpd3RecoveryPath(this.failClass));
    if (this.soft) {
      const evidence = this.read(zpd3HarnessPath(this.failClass));
      const harness = evidence && parseSoftZpdHarness(evidence, this.failClass);
      if (!harness) return { ok: false, reason: "missing soft-zpd harness JSON" };
      return judgeSoftZpd3(this.oracle, { ...harness, recoveryNote: recovery ?? "" });
    }
    return judgeZpd3Proof({
      failClass: this.failClass,
      script: this.read(zpd3ProofPath(this.failClass)),
      recovery,
      execution: this.execution,
    });
  }

  /** Recheck the final files before learning, even if the model reported success. */
  verify(run: Run, outcomeOk: boolean): boolean {
    const verdict = this.check();
    const label = this.soft ? "zpd3_soft" : "zpd3_proof";
    run.append("system", `${label}: ${verdict.ok ? "pass" : "fail"} · ${verdict.reason}`);
    if (verdict.ok && "evidenceLine" in verdict && typeof verdict.evidenceLine === "string") {
      run.append("system", verdict.evidenceLine);
    }
    this.passedRun = outcomeOk && verdict.ok ? run : undefined;
    return verdict.ok;
  }

  passed(run: Run): boolean {
    return this.passedRun === run && run.status === "ready";
  }
}

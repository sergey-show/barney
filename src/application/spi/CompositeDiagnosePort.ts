import type { FsProviderStore } from "../../infrastructure/spi/FsProviderStore.ts";
import { runShellVerify } from "../../infrastructure/spi/ShellVerifyAdapter.ts";
import { ShellLspDiagnostics } from "../../infrastructure/lsp/ShellLspDiagnostics.ts";
import { formatLspEvidence } from "../lsp/LspDiagnostics.ts";
import { providerEligibleForRun, recordProviderOutcome } from "./providerStability.ts";
import type { ProviderManifest, VerifyRequest, VerifyResult } from "./providerTypes.ts";

export type DiagnosePort = {
  diagnose(req: VerifyRequest, opts?: { builtin?: boolean }): Promise<VerifyResult[]>;
  exam(name: string, req: VerifyRequest, opts?: { transfer?: boolean }): Promise<VerifyResult>;
  list(): ProviderManifest[];
};

/**
 * Kernel diagnose port: SPI providers plus optional local tsc diagnostics.
 * Observation only unless BARNEY_SPI_AFFECTS_OUTCOME=1 is reused by the caller.
 */
export class CompositeDiagnosePort implements DiagnosePort {
  constructor(private readonly store: FsProviderStore) {}

  list(): ProviderManifest[] {
    return this.store.list().filter((p) => p.port === "diagnose");
  }

  async diagnose(req: VerifyRequest, opts?: { builtin?: boolean }): Promise<VerifyResult[]> {
    const results: VerifyResult[] = [];
    const active = this.store.list().filter((p) => p.port === "diagnose" && providerEligibleForRun(p));
    for (const manifest of active) {
      results.push(await this.invoke(manifest, req));
    }
    if (opts?.builtin) {
      const builtin = await builtinDiagnose(req.worktree);
      if (builtin) results.push(builtin);
    }
    return results;
  }

  async exam(
    name: string,
    req: VerifyRequest,
    opts?: { transfer?: boolean },
  ): Promise<VerifyResult> {
    const manifest = this.store.get(name);
    if (!manifest) {
      return { ok: false, detail: "provider not found", provider: name, status: "quarantine" };
    }
    if (manifest.port !== "diagnose") {
      return {
        ok: false,
        detail: `port ${manifest.port} is not diagnose`,
        provider: manifest.name,
        status: manifest.status,
      };
    }
    const result = await this.invoke(manifest, req);
    const next = recordProviderOutcome(manifest, {
      success: result.ok,
      transfer: Boolean(opts?.transfer),
    });
    this.store.save(next);
    return { ...result, status: next.status };
  }

  private async invoke(manifest: ProviderManifest, req: VerifyRequest): Promise<VerifyResult> {
    const dir = this.store.dir(manifest.name);
    if (!dir) {
      return {
        ok: false,
        detail: "invalid provider dir",
        provider: manifest.name,
        status: manifest.status,
      };
    }
    if (manifest.invoke.kind === "shell") {
      return runShellVerify(dir, manifest, req);
    }
    return {
      ok: false,
      detail: "unsupported invoke",
      provider: manifest.name,
      status: manifest.status,
    };
  }
}

async function builtinDiagnose(worktree: string): Promise<VerifyResult | null> {
  try {
    const rows = await new ShellLspDiagnostics().collect(worktree);
    const detail = formatLspEvidence(rows) || "no diagnostics";
    const errors = rows.filter((row) => row.severity === "error");
    return {
      ok: errors.length === 0,
      detail,
      provider: "builtin-tsc",
      status: "verified",
    };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
      provider: "builtin-tsc",
      status: "verified",
    };
  }
}

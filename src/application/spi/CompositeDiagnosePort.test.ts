import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FsProviderStore } from "../../infrastructure/spi/FsProviderStore.ts";
import { admitNewProvider } from "./providerStability.ts";
import { CompositeDiagnosePort } from "./CompositeDiagnosePort.ts";

test("diagnose exam runs shell provider", async () => {
  const home = mkdtempSync(join(tmpdir(), "barney-diag-"));
  const worktree = mkdtempSync(join(tmpdir(), "barney-diag-wt-"));
  writeFileSync(join(worktree, "ok.txt"), "yes\n");
  const store = new FsProviderStore(join(home, "providers"));
  const manifest = admitNewProvider({
    name: "diag-ok",
    port: "diagnose",
    invoke: { kind: "shell", command: "./diagnose.sh", timeoutSec: 15 },
  });
  store.save(manifest);
  const dir = store.dir("diag-ok")!;
  const script = join(dir, "diagnose.sh");
  writeFileSync(script, "#!/bin/sh\ntest -f \"$BARNEY_SPI_WORKTREE/ok.txt\"\n");
  chmodSync(script, 0o755);

  const port = new CompositeDiagnosePort(store);
  const result = await port.exam("diag-ok", { worktree, goal: "check" }, { transfer: true });
  expect(result.ok).toBe(true);
  expect(result.status).toBe("frozen");
});

import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Kernel } from "./Kernel.ts";

test("session sandbox defaults off and persists toggle plus allowlist", async () => {
  const home = mkdtempSync(join(tmpdir(), "barney-sandbox-"));
  const kernel = new Kernel(home);
  await kernel.boot();
  const run = await kernel.createRun("sandbox session");
  expect(kernel.sandboxFor(run.id.value)).toEqual({ enabled: false, egress: [] });

  const on = await kernel.setSandbox(run.id.value, { enabled: true });
  expect(on.enabled).toBe(true);
  expect(on.egress).toEqual([]);
  const allowed = await kernel.setSandbox(run.id.value, { egressAdd: "127.0.0.1" });
  expect(allowed.egress).toEqual(["127.0.0.1"]);

  const reloaded = new Kernel(home);
  expect(reloaded.sandboxFor(run.id.value)).toEqual({ enabled: true, egress: ["127.0.0.1"] });
  const stored = await reloaded.getRun(run.id.value);
  expect(stored?.sandboxEnabled).toBe(true);
  expect(stored?.sandboxEgress).toEqual(["127.0.0.1"]);

  const off = await reloaded.setSandbox(run.id.value, { enabled: false });
  expect(off.enabled).toBe(false);
});

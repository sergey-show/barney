import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agendaMemoryKey, formatAgenda, parseAgenda, proposeAgendaItem } from "../application/autonomy/agenda.ts";
import { formatWakes, parseWakes, wakeMemoryKey, type WakeItem } from "../application/autonomy/wake.ts";
import { MemoryNote } from "../domain/memory/MemoryNote.ts";
import { Kernel } from "./Kernel.ts";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function localKernel() {
  const home = mkdtempSync(join(tmpdir(), "barney-autonomy-"));
  homes.push(home);
  const kernel = new Kernel(home);
  kernel["research"].lookup = async () => [];
  kernel["research"].search = async () => "";
  return kernel;
}

async function exercise(failClass: string, files: Record<string, string>, command?: string) {
  const kernel = localKernel();
  const agentId = (await kernel.boot()).id.value;
  const item = proposeAgendaItem({ failClass, hint: "handle empty input", count: 2, source: "episode" });
  const key = agendaMemoryKey(agentId);
  await kernel.memories.save(new MemoryNote({ key, title: "Agenda", body: formatAgenda([item]), tags: ["agenda"] }));

  // Script the model, not the tool runner, proof, review pipeline or session lifecycle.
  const calls = Object.entries(files).map(([path, content]) => ({
    id: path, name: "fs_write", arguments: { path, content },
  }));
  let sent = false;
  kernel["llm"].embed = async () => null;
  kernel["llm"].complete = async (role, _messages, options) => {
    const base = { tokens: 5, usd: 0 };
    if (role === "coder" && options?.tools?.length && !sent) {
      sent = true;
      const shell = command ? [{ id: "run", name: "shell", arguments: { command } }] : [];
      return { ...base, text: "", toolCalls: [...calls, ...shell] };
    }
    if (role === "coder") return { ...base, text: `Wrote ${Object.keys(files).join(" ")}. ZPD_PROOF fail=1\nZPD_PROOF pass=1` };
    if (role === "reviewer") return { ...base, text: JSON.stringify({
      verdict: "pass", achieved: true, summary: "Both phases verified", needsResearch: false,
    }) };
    return { ...base, text: '{"short":false,"need_research":false,"plan":["exercise"]}' };
  };
  await kernel["runAutonomyDrill"](agentId, item.id, item.goal, failClass);
  const result = parseAgenda((await kernel.memories.get(key))!.body)[0]!;
  const run = (await kernel.getRun(result.runId!))!;
  const log = run.transcript.map((entry) => entry.text).join("\n");
  const episode = (await kernel.episodes.findRecent(5)).find((ep) => ep.runId === run.id.value);
  return { result, run, log, episode };
}

const files = {
  "recovery-empty.md": "Check that the input is nonempty before indexing.",
  "proof-empty.py": `try:
    [][0]
except IndexError:
    print("ZPD_PROOF fail=1")
if next(iter([]), None) is None:
    print("ZPD_PROOF pass=1")
`,
};

test("the goal, tool arguments and assistant cannot prove an unexecuted drill", async () => {
  const { log, result, episode } = await exercise("empty", files);
  expect(log).toContain("zpd3_proof: fail");
  expect(result.status).toBe("dropped");
  expect(episode?.outcome).toBe("fail");
}, 15_000);

const hasSandbox = Boolean(Bun.which("python3") && (process.platform === "darwin"
  ? Bun.which("sandbox-exec") : process.platform === "linux" && Bun.which("bwrap")));
test.if(hasSandbox)("a real sandboxed Python proof closes the reviewed turn", async () => {
  const { log, result, run, episode } = await exercise("empty", files, "python3 proof-empty.py");
  expect(log).toContain("zpd3_proof: pass");
  expect(episode?.outcome, log).toBe("success");
  expect(result.status).toBe("done");
  expect(run.status).toBe("done");
}, 15_000);

test.if(hasSandbox)("stderr is not proof even though the console displays both streams", async () => {
  const { log, result, episode } = await exercise("empty", {
    ...files,
    "proof-empty.py": 'import sys\nprint("ZPD_PROOF fail=1")\nprint("ZPD_PROOF pass=1", file=sys.stderr)',
  }, "python3 proof-empty.py");
  expect(log).toContain("zpd3_proof: fail");
  expect(result.status).toBe("dropped");
  expect(episode?.outcome).toBe("fail");
}, 15_000);

test("soft drills use the saved JSON and recovery file without executing Python", async () => {
  const { log, result } = await exercise("soft-reply", {
    "recovery-soft-reply.md": "Include the ticket number.",
    "soft-zpd-soft-reply.json": JSON.stringify({
      failArtifact: "Hello", passArtifact: "Ticket 123", expectations: { requiredEntities: ["ticket"] },
    }),
  });
  expect(log).toContain("zpd3_soft: pass");
  expect(result.status, log).toBe("done");
}, 15_000);

test("busy, concurrent and simultaneous wakes do not lose or duplicate a turn", async () => {
  const kernel = localKernel();
  const agentId = (await kernel.boot()).id.value;
  const runId = (await kernel.createRun("Check the build")).id.value;
  const key = wakeMemoryKey(agentId);
  const wake: WakeItem = {
    id: "first", agentId, runId, kind: "defer", status: "armed", reason: "check",
    createdAt: new Date(0).toISOString(), fireAt: new Date(1).toISOString(),
  };
  const store = (items: WakeItem[]) => kernel.memories.save(new MemoryNote({
    key, title: "Wakes", body: formatWakes(items), tags: ["wake"],
  }));
  const load = async () => parseWakes((await kernel.memories.get(key))!.body);
  await store([wake, { ...wake, id: "second" }, { ...wake, id: "lost", runId: "missing" }]);
  const calls: string[] = [];
  kernel["driveSolve"].execute = async ({ message }) => {
    calls.push(message);
    if (calls.length === 1) await store([...await load(), { ...wake, id: "new" }]);
    return (await kernel.getRun(runId))!;
  };
  const lock = kernel["sessionService"]["lock"];
  const busy = lock.begin(runId);
  expect(await kernel.deliverWakes()).toBeNull();
  expect((await load()).map((w) => w.status)).toEqual(["armed", "armed", "cancelled"]);
  expect(kernel.events.history.some((e) => e.type === "wake.fired")).toBe(false);
  lock.end(runId, busy);
  expect(await Promise.all([kernel.deliverWakes(), kernel.deliverWakes()])).toEqual(["first", null]);
  expect((await load()).map((w) => w.status)).toEqual(["fired", "armed", "cancelled", "armed"]);
  expect(await kernel.deliverWakes()).toBe("second");
  expect(calls).toHaveLength(2);
  expect(kernel.events.history.filter((e) => e.type === "wake.fired")).toHaveLength(2);
  await kernel.closeSession(runId);
  expect(await kernel.deliverWakes()).toBeNull();
  expect((await load()).at(-1)?.status).toBe("cancelled");
});

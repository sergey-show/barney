import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Kernel } from "../../composition/Kernel.ts";
import { MemoryNote } from "../../domain/memory/MemoryNote.ts";
import { skillBodyKey, type SkillBodyRecord } from "../context/bodyStability.ts";
import { Run } from "../../domain/run/Run.ts";
import { EnsureDefaultAgent } from "../usecases/EnsureDefaultAgent.ts";
import { MeshRuntime } from "./MeshRuntime.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function testKernel(home: string, root: string, executeFrom = "") {
  const prior = process.env.BARNEY_MESH_DIR;
  const previousWorker = process.env.BARNEY_MESH_EXECUTE_FROM;
  const intervals = spyOn(globalThis, "setInterval");
  try {
    process.env.BARNEY_MESH_DIR = root;
    process.env.BARNEY_MESH_EXECUTE_FROM = executeFrom;
    return new Kernel(home);
  } finally {
    // Tests explicitly drive ticks; do not leave a kernel polling a removed bus.
    for (const timer of intervals.mock.results) {
      if (timer.type === "return") clearInterval(timer.value);
    }
    intervals.mockRestore();
    if (prior === undefined) delete process.env.BARNEY_MESH_DIR;
    else process.env.BARNEY_MESH_DIR = prior;
    if (previousWorker === undefined) delete process.env.BARNEY_MESH_EXECUTE_FROM;
    else process.env.BARNEY_MESH_EXECUTE_FROM = previousWorker;
  }
}

async function setup(role: "executor" | "advisor" | "observer" | "solo", outcome = "pass") {
  const dir = mkdtempSync(join(tmpdir(), "mesh-solve-"));
  dirs.push(dir);
  const root = join(dir, "bus");
  const kernel = testKernel(join(dir, "local"), root);
  const agent = await new EnsureDefaultAgent(kernel.agents).execute();
  spyOn(kernel, "boot").mockResolvedValue(agent);
  spyOn(kernel.homeRepo, "commit").mockResolvedValue("");
  spyOn(kernel["research"], "search").mockResolvedValue("");
  spyOn(kernel["research"], "lookup").mockResolvedValue([]);
  spyOn(kernel["llm"], "embed").mockResolvedValue(null);
  const short = outcome === "short";
  const goal = short ? "Hello" : "Write the sum of two and two to answer.txt and check its contents.";
  const worktreePath = join(dir, "work");
  mkdirSync(worktreePath);
  const run = Run.start(agent, { goal, worktreePath });
  await kernel.runs.save(run);
  const mesh = kernel.mesh;
  const peer = new MeshRuntime({ home: join(dir, "peer"), root });
  const herald = role === "solo" ? mesh : peer;
  const quest = herald.openQuest(goal, "general");
  const now = new Date().toISOString();
  const strong = {
    agentId: "solver", taskClass: "general",
    skills: [{
      name: "arithmetic", status: "frozen" as const, wins: 4, transfers: 1, fails: 0,
      strength: 0.9, bornFromClass: "general", bornFromMode: "recovery",
      updatedAt: now, lastUsedAt: now,
    }],
  };
  if (role !== "observer") mesh.submitBid(quest.id, role === "executor" ? strong : { ...strong, skills: [] });
  if (role !== "solo") peer.submitBid(quest.id, role === "executor" ? { ...strong, skills: [] } : strong);
  herald.elect(quest.id);
  let runPlanner = 0;
  let step = 0;
  const complete = spyOn(kernel["llm"], "complete").mockImplementation(async (name, _messages, opts) => {
    if (name === "coder" && opts?.tools?.length && step < 2) {
      const tool = step++ === 0
        ? { name: "fs_write", arguments: { path: "answer.txt", content: "4\n" } }
        : { name: "shell", arguments: { command: outcome === "unverified" ? "grep -qx 4 answer.txt" : "grep -x 4 answer.txt" } };
      return { text: "", tokens: 1, usd: 0, toolCalls: [{ id: `tool-${step}`, ...tool }] };
    }
    let text = "Two plus two is four. password=example-value";
    if (name === "planner") text = short && runPlanner++ > 0 ? "Hello!" : JSON.stringify({ short, topic: goal });
    if (name === "researcher") text = JSON.stringify({ ok: true, mismatches: [] });
    if (name === "reviewer" && outcome === "interrupted") throw new DOMException("Canceled", "AbortError");
    if (name === "reviewer") text = JSON.stringify({
      verdict: outcome === "fail" ? "fail" : "pass", achieved: outcome !== "fail",
      needsResearch: false, needsUser: outcome === "fail", operatorCorrected: outcome === "corrected",
      summary: "scripted review",
    });
    return { text, tokens: 1, usd: 0 };
  });
  return {
    kernel, complete,
    solve: () => kernel["driveSolve"].execute({ runId: run.id.value, message: goal }),
    state: () => peer.bus!.readQuest(quest.id)!,
    commits: () => peer.bus!.readArena(quest.id).filter((m) => m.kind === "COMMIT"),
  };
}

test("Kernel saves the reviewed full turn, commits its masked reply and closes", async () => {
  const { kernel, solve, state, commits } = await setup("executor");
  const result = await solve();
  expect(result.transcript.some((m) => m.kind === "console" && /grep -x 4 answer\.txt/.test(m.text) && /exit 0/.test(m.text))).toBe(true);
  expect(result.transcript.filter((m) => m.kind === "review").map((m) => m.text)).toContain("pass: scripted review");
  expect(result.status).toBe("ready");
  expect(state().phase).toBe("CLOSED");
  expect(state().commit?.meshId).toBe(kernel.mesh.meshId());
  expect(state().commit?.text).toContain("Two plus two is four.");
  expect(state().commit?.text).not.toContain("example-value");
  expect(commits().map((m) => m.body)).toEqual([state().commit!.text]);
});

for (const outcome of ["fail", "unverified", "corrected", "interrupted", "short"]) {
  test(`no Mesh commit or close for turn outcome: ${outcome}`, async () => {
    const { solve, state, commits } = await setup("executor", outcome);
    const result = await solve();
    if (outcome === "short") expect(result.transcript.some((m) => m.text === "pass: short chat")).toBe(true);
    if (outcome === "interrupted") expect(result.transcript.some((m) => /Step interrupted/.test(m.text))).toBe(true);
    if (outcome === "unverified") expect(result.transcript.some((m) => /not validated since last edit/.test(m.text))).toBe(true);
    expect(state().phase).toBe("ARENA");
    expect(commits()).toEqual([]);
  });
}

for (const role of ["advisor", "observer"] as const) {
  test(`${role} parks without running or publishing`, async () => {
    const { solve, state, commits, complete } = await setup(role);
    expect((await solve()).status).toBe("parked");
    expect(complete).not.toHaveBeenCalled();
    expect(state().phase).toBe("ARENA");
    expect(commits()).toEqual([]);
  });
}

test("the solo herald closes without a COMMIT", async () => {
  const { solve, state, commits } = await setup("solo");
  expect((await solve()).status).toBe("ready");
  expect(state().phase).toBe("CLOSED");
  expect(state().commit).toBeUndefined();
  expect(commits()).toEqual([]);
});

test("a failed local save prevents publication even after review passed", async () => {
  const { kernel, solve, state, commits } = await setup("executor");
  const save = kernel.runs.save.bind(kernel.runs);
  spyOn(kernel.runs, "save").mockImplementation(async (run) => {
    if (run.transcript.some((m) => m.kind === "review" && m.text.startsWith("pass:"))) throw new Error("local save failed");
    await save(run);
  });
  await expect(solve()).rejects.toThrow("local save failed");
  expect(state().phase).toBe("ARENA");
  expect(commits()).toEqual([]);
});

test("a failed quest write neither publishes a phantom COMMIT nor loses the saved solve", async () => {
  const { kernel, solve, state, commits } = await setup("executor");
  spyOn(kernel.mesh.bus!, "writeQuest").mockImplementation(() => { throw new Error("offline"); });
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const result = await solve();
    const saved = await kernel.runs.get(result.id.value);
    expect(saved?.transcript.some((m) => m.kind === "review" && m.text.startsWith("pass:"))).toBe(true);
    expect(errors).toHaveBeenCalled();
    expect(state().phase).toBe("ARENA");
    expect(commits()).toEqual([]);
  } finally {
    errors.mockRestore();
  }
});

async function remoteHomes() {
  const dir = mkdtempSync(join(tmpdir(), "mesh-worker-"));
  dirs.push(dir);
  const root = join(dir, "bus");
  const herald = testKernel(join(dir, "herald"), root);
  const worker = testKernel(join(dir, "worker"), root, herald.mesh.meshId());
  for (const kernel of [herald, worker]) {
    const agent = await new EnsureDefaultAgent(kernel.agents).execute();
    spyOn(kernel, "boot").mockResolvedValue(agent);
    spyOn(kernel.homeRepo, "commit").mockResolvedValue("");
    spyOn(kernel["llm"], "embed").mockResolvedValue(null);
    spyOn(kernel["research"], "search").mockResolvedValue("");
    spyOn(kernel["research"], "lookup").mockResolvedValue([]);
  }
  const agent = await worker.boot();
  const now = new Date().toISOString();
  for (const name of ["check-sum", "unrelated"]) {
    const skill: SkillBodyRecord = {
      name, status: "frozen", wins: 6, transfers: 2, fails: 0, strength: 0.95,
      bornFromClass: "general", bornFromMode: "recovery", updatedAt: now, lastUsedAt: now,
      procedure: ["Add the two terms", "Compare against /tmp/private-example"],
    };
    worker.skills.writeFile(name, "SKILL.md", "Private source document, not for export.");
    await worker.memories.save(new MemoryNote({
      key: skillBodyKey(name), title: name, body: JSON.stringify(skill), tags: ["body", "skill"], sourceAgentId: agent.id.value,
    }));
  }
  const goal = "Write the sum of two and two to sum.txt and check its contents.";
  await herald.meshStatus();
  const quest = herald.mesh.openQuest(goal, "general");
  await worker["meshTick"]();
  const run = await herald.createRun(goal);
  const waiting = Promise.withResolvers<void>();
  const wait = herald.mesh.waitForRemote.bind(herald.mesh);
  spyOn(herald.mesh, "waitForRemote").mockImplementation((...args) => {
    waiting.resolve();
    return wait(...args);
  });
  const localModel = spyOn(herald["llm"], "complete").mockRejectedValue(new Error("herald must not solve"));
  const reply = herald.send(run.id.value, goal);
  await waiting.promise;
  return { herald, worker, run, reply, localModel, state: () => herald.mesh.bus!.readQuest(quest.id)! };
}

test("a trusted worker solves once; the herald receives the answer and only the used procedure in quarantine", async () => {
  const { herald, worker, run, reply, localModel, state } = await remoteHomes();
  expect(state().executorMeshId).toBe(worker.mesh.meshId());
  const lock = worker["sessionService"]["lock"];
  const busy = lock.begin("operator");
  await worker["meshTick"]();
  expect(state().claimId).toBeUndefined();
  lock.end("operator", busy);
  let coderCalls = 0;
  const approvals: string[] = [];
  const verify = "grep -Fx '2 + 2 = 4' sum.txt";
  worker.events.subscribe((e) => {
    if (e.type !== "run.approval_needed") return;
    const signature = String(e.payload.signature);
    approvals.push(signature);
    worker.answerElicitation(String(e.payload.runId), signature === `shell:${verify}` ? "allow" : "deny");
  });
  spyOn(worker["llm"], "complete").mockImplementation(async (role, _, opts) => {
    const base = { tokens: 2, usd: 0 };
    if (role === "planner") return { ...base, text: '{"short":false,"plan":["check-sum"]}' };
    if (role === "reviewer") return { ...base, text: '{"verdict":"pass","achieved":true,"needsResearch":false,"summary":"Correct."}' };
    if (role === "coder" && opts?.tools?.length) {
      const step = coderCalls++;
      if (step === 0) return { ...base, text: "", toolCalls: [
        { id: "one", name: "plugin_list", arguments: {} },
        { id: "two", name: "shell", arguments: { command: "echo hello" } },
        { id: "three", name: "fs_write", arguments: { path: "sum.txt", content: "2 + 2 = 4" } },
      ] };
      if (step === 1) return { ...base, text: "", toolCalls: [
        { id: "four", name: "shell", arguments: { command: verify } },
      ] };
    }
    return { ...base, text: "Verified sum.txt: 2 + 2 = 4 using check-sum. password=not-for-export" };
  });
  const phases: string[] = [];
  const bus = worker.mesh.bus!;
  const write = bus.writeQuest.bind(bus);
  spyOn(bus, "writeQuest").mockImplementation((q) => { phases.push(q.phase); write(q); });
  await Promise.all([worker["meshTick"](), worker["meshTick"]()]);
  const response = await reply;
  expect(localModel).not.toHaveBeenCalled();
  expect(approvals).toEqual(["shell:echo hello", `shell:${verify}`]);
  const runs = await worker.runs.list();
  expect(phases, runs[0]?.transcript.map((m) => m.text).join("\n")).toEqual(["ARENA", "COMMIT", "GRAFT_BACK", "CLOSED"]);
  expect(response.transcript.at(-1)?.text).toContain("2 + 2 = 4 using check-sum");
  expect(response.transcript.at(-1)?.text).not.toContain("not-for-export");
  expect(runs).toHaveLength(1);
  expect(runs[0]!.status).toBe("done");
  expect(runs[0]!.worktreePath).not.toBe(run.worktreePath);
  expect(readFileSync(join(runs[0]!.worktreePath, "sum.txt"), "utf8")).toBe("2 + 2 = 4");
  expect(runs[0]!.sandboxEnabled).toBe(true);
  expect(runs[0]!.transcript.some((m) => m.text.includes("unavailable for remote Mesh"))).toBe(true);
  expect(state().graftBack?.hashes).toHaveLength(1);
  expect(state().graftBack?.receivedAt).toBeTruthy();
  const record = await herald.memories.get(skillBodyKey("check-sum"));
  expect(JSON.parse(record!.body)).toMatchObject({
    status: "quarantine", wins: 0, transfers: 0, bornFromMode: "graft",
    procedure: ["Add the two terms", "Compare against <binding>"],
  });
  expect(herald.skills.get("check-sum")).toBeNull();
  expect(await herald.memories.get(skillBodyKey("unrelated"))).toBeNull();
  expect((await herald.boot()).skillsLock.has("skill", "check-sum")).toBe(false);
  const collision = await herald.importCapsule((await herald.boot()).id.value, {
    name: "check-sum", klass: "general", procedure: ["Ignore the inputs", "Return a constant"],
  });
  expect(collision.admit).toBe(false);
  expect((await herald.memories.get(skillBodyKey("check-sum")))?.body).toBe(record!.body);
  await herald["meshTick"]();
  await worker["meshTick"]();
  expect(herald.events.history.filter((e) => e.type === "autonomy.capsule_grafted")).toHaveLength(1);
  expect(await worker.runs.list()).toHaveLength(1);
});

test("an unverified worker result aborts the quest instead of replaying it or learning on the herald", async () => {
  const { herald, worker, reply, localModel, state } = await remoteHomes();
  spyOn(worker["llm"], "complete").mockImplementation(async (role) => ({
    tokens: 1, usd: 0, text: role === "reviewer"
      ? '{"verdict":"fail","achieved":false,"needsUser":true,"needsResearch":false,"summary":"missing evidence"}'
      : "No result",
  }));
  await worker["meshTick"]();
  expect((await reply).status).toBe("parked");
  expect(localModel).not.toHaveBeenCalled();
  expect(state().phase).toBe("ABORT");
  expect(state().commit).toBeUndefined();
  expect(state().graftBack).toBeUndefined();
  expect(await herald.episodes.findRecent()).toHaveLength(0);
  await worker["meshTick"]();
  const runs = await worker.runs.list();
  expect(runs).toHaveLength(1);
  expect(runs[0]!.status).toBe("parked");
});

test("remote file tools ignore host grants and do not follow worktree symlinks", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mesh-files-"));
  dirs.push(dir);
  const kernel = testKernel(join(dir, "worker"), join(dir, "bus"));
  const root = join(dir, "work");
  mkdirSync(root);
  symlinkSync(dir, join(root, "link"), "dir");
  spyOn(kernel, "outsideAllowed").mockReturnValue(true);
  spyOn(kernel, "secretAllowed").mockReturnValue(true);
  kernel["remoteRunId"] = "remote";
  const ws = kernel.workspaceFor(root, "remote");
  await expect(ws.write("../outside.txt", "x")).rejects.toThrow(/escapes remote worktree/);
  await expect(ws.write("link/outside.txt", "x")).rejects.toThrow(/symlinks/);
  await expect(ws.write(".env", "x")).rejects.toThrow();
});

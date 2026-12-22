import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, spyOn, test } from "bun:test";
import type { SkillBodyRecord } from "../context/bodyStability.ts";
import { MeshRuntime } from "./MeshRuntime.ts";
import { returnCapsule } from "./graftBack.ts";

const skill = (over: Partial<SkillBodyRecord> = {}): SkillBodyRecord => ({
  name: "shell-openssl-decrypt",
  status: "frozen",
  wins: 4,
  transfers: 1,
  fails: 0,
  strength: 0.9,
  bornFromClass: "shell openssl decrypt",
  bornFromMode: "recovery",
  updatedAt: "2026-12-20T00:00:00Z",
  lastUsedAt: "2026-12-21T00:00:00Z",
  procedure: ["shell openssl enc -d -aes-256-cbc -in secret.enc", "fs_write out/plain.txt"],
  ...over,
});

function homes() {
  const root = mkdtempSync(join(tmpdir(), "barney-mesh-bus-"));
  const homeA = mkdtempSync(join(tmpdir(), "barney-mesh-a-"));
  const homeB = mkdtempSync(join(tmpdir(), "barney-mesh-b-"));
  let now = Date.parse("2026-12-22T12:00:00.000Z");
  const clock = () => now;
  const a = new MeshRuntime({ home: homeA, root, now: clock, biddingMs: 1_000, newId: () => "quest_test" });
  const b = new MeshRuntime({ home: homeB, root, now: clock, biddingMs: 1_000, newId: () => "quest_other" });
  return {
    a, b, root,
    advance(ms: number) { now += ms; },
    bodyA: { agentId: "agent_a", taskClass: "python parse", skills: [skill({ bornFromClass: "python parse", strength: 0.4, name: "py-parse", status: "verified" })] },
    bodyB: { agentId: "agent_b", taskClass: "shell openssl", skills: [skill()] },
  };
}

test("two homes discover, elect stronger domain, advisor cannot commit", () => {
  const { a, b, bodyA, bodyB, advance } = homes();
  a.heartbeat(bodyA);
  b.heartbeat(bodyB);
  expect(a.peers().map((p) => p.meshId)).toContain(b.meshId());
  const quest = a.openQuest("decrypt openssl secret", "shell openssl", 60_000);
  a.submitBid(quest.id, bodyA);
  b.submitBid(quest.id, bodyB);
  advance(1_500);
  const elected = a.elect(quest.id);
  expect(elected.phase).toBe("ARENA");
  expect(elected.executorMeshId).toBe(b.meshId());
  expect(elected.advisorMeshIds).toContain(a.meshId());
  b.tick(bodyB);
  a.tick(bodyA);
  const viewB = b.viewFor(quest.goal);
  expect(viewB.role).toBe("executor");
  expect(viewB.digest).toContain("mesh_arena");
  expect(() => a.commit(quest.id, "advisor steal")).toThrow(/executor/);
  const committed = b.commit(quest.id, "plain written");
  expect(committed.phase).toBe("COMMIT");
  const closed = b.close(quest.id);
  expect(closed.phase).toBe("CLOSED");
});

test("capsule offer is pulled through admitGraft quarantine law", () => {
  const { a, b, bodyA, bodyB } = homes();
  a.heartbeat(bodyA);
  b.heartbeat(bodyB);
  const quest = a.openQuest("decrypt openssl secret", "shell openssl");
  a.submitBid(quest.id, bodyA);
  b.submitBid(quest.id, bodyB);
  a.elect(quest.id);
  a.tick({ ...bodyA, skills: [skill()] });
  const pulled = b.pullOffers(quest.id, "shell openssl decrypt");
  expect(pulled.length).toBeGreaterThan(0);
  expect(pulled[0]?.admit).toBe(true);
});

test("commons publish requires local admission", () => {
  const { a, bodyA } = homes();
  a.heartbeat(bodyA);
  expect(a.publishCommons({
    kind: "skill_meta",
    admittedLocally: false,
    title: "x",
    body: "y",
  }).admit).toBe(false);
  expect(a.publishCommons({
    kind: "skill_meta",
    admittedLocally: true,
    title: "shell-openssl-decrypt",
    body: "klass=shell openssl",
  }).admit).toBe(true);
  expect(a.viewFor("openssl").commons).toContain("mesh_commons");
});

function arena() {
  const pair = homes();
  const { a, b, bodyA, bodyB } = pair;
  const quest = a.openQuest("parse a report", "shell", 2_000);
  a.submitBid(quest.id, bodyA);
  b.submitBid(quest.id, bodyB);
  expect(() => b.elect(quest.id)).toThrow(/herald/);
  a.elect(quest.id);
  return { ...pair, quest, view: b.viewFor(quest.goal) };
}

test("overlapping prepares and heartbeat bids share one election for the same goal", async () => {
  const { a, b, bodyA, bodyB } = homes();
  const goal = "parse a report";
  const herald = { ...bodyA, taskClass: "shell" };
  b.heartbeat(bodyB);
  const opened = a.prepare(goal, herald);
  b.tick(bodyB);
  const [advisor, executor] = await Promise.all([opened, b.prepare(goal, bodyB)]);
  expect(advisor.role).toBe("advisor");
  expect(executor.role).toBe("executor");
  expect(advisor.questId).toBe(executor.questId);
  expect(a.bus!.listQuests()).toHaveLength(1);
  expect(a.bus!.readQuest(executor.questId!)?.bids).toHaveLength(2);
});

test("finish is bound to the exact goal, quest and current executor", () => {
  const { a, b, quest, view } = arena();
  expect(b.viewFor("parse").questId).toBeUndefined();
  expect(b.viewFor("unrelated").questId).toBeUndefined();
  expect(() => b.finishVerified(view, "different", "wrong")).toThrow(/goal/);
  expect(() => b.postArena(quest.id, "COMMIT", "bypass")).toThrow(/commit/);
  a.finishVerified(a.viewFor(quest.goal), quest.goal, "advisor");
  const current = a.bus!.readQuest(quest.id)!;
  a.bus!.writeQuest({ ...current, executorMeshId: a.meshId() });
  expect(() => b.finishVerified(view, quest.goal, "stale")).toThrow(/executor/);
  expect(a.bus!.readArena(quest.id)).toEqual([]);
  expect(a.bus!.readQuest(quest.id)?.phase).toBe("ARENA");
});

test("the deadline applies before a herald tick and ABORT cannot be resurrected", () => {
  const { a, b, bodyA, advance, quest, view } = arena();
  advance(2_000);
  expect(() => b.finishVerified(view, quest.goal, "late")).toThrow(/expired/);
  a.tick(bodyA);
  expect(() => b.finishVerified(view, quest.goal, "late")).toThrow(/ABORT/);
  expect(a.bus!.readQuest(quest.id)?.phase).toBe("ABORT");
  expect(a.bus!.readArena(quest.id)).toEqual([]);
});

test("a stale herald timeout cannot overwrite a concurrent executor commit", () => {
  const { a, b, bodyA, bodyB, advance, quest } = arena();
  const stale = a.bus!.readQuest(quest.id)!;
  b.commit(quest.id, "result");
  expect(() => a.close(quest.id)).toThrow(/executor/);
  advance(2_100);
  spyOn(a.bus!, "readQuest").mockReturnValueOnce(stale);
  a.tick(bodyA);
  expect(a.bus!.readQuest(quest.id)?.phase).toBe("COMMIT");
  b.tick(bodyB);
  b.tick(bodyB);
  expect(a.bus!.readQuest(quest.id)?.phase).toBe("CLOSED");
  expect(a.bus!.readArena(quest.id).map((m) => m.body)).toEqual(["result"]);
});

test("interrupted log append recovers only from a persisted commit on the executor", () => {
  const { a, b, bodyA, bodyB, quest, view } = arena();
  spyOn(b.bus!, "appendArena").mockImplementationOnce(() => { throw new Error("offline"); });
  expect(() => b.finishVerified(view, quest.goal, "result")).toThrow(/offline/);
  a.tick(bodyA);
  expect(a.bus!.readQuest(quest.id)?.phase).toBe("COMMIT");
  expect(a.bus!.readArena(quest.id)).toEqual([]);
  b.tick(bodyB);
  expect(a.bus!.readQuest(quest.id)?.phase).toBe("CLOSED");
  expect(a.bus!.readArena(quest.id).map((m) => m.body)).toEqual(["result"]);
});

test("the shared circle cannot opt a worker into remote execution", () => {
  const { a, b, bodyA, bodyB } = homes();
  a.heartbeat(bodyA);
  a.trust(b.meshId());
  const q = a.openQuest("make a report", "shell");
  b.tick(bodyB);
  expect(a.bus!.readQuest(q.id)?.bids[0]?.mode).toBe("advise");
  expect(a.elect(q.id).phase).toBe("SOLO");
  expect(b.claimRemote()).toBeNull();
});

test("only one worker may claim an election; cancellation prevents a late commit", async () => {
  const { a, b, bodyA, bodyB, root } = homes();
  const opts = { home: b.home, root, executeFrom: [a.meshId()], now: () => Date.parse("2026-12-22T12:00:00Z") };
  const worker = new MeshRuntime(opts);
  a.heartbeat(bodyA);
  const q = a.openQuest("make a report", "shell");
  worker.tick(bodyB);
  expect(a.elect(q.id).executorMeshId).toBe(worker.meshId());
  const job = worker.claimRemote()!;
  expect(job.questId).toBe(q.id);
  expect(new MeshRuntime(opts).claimRemote()).toBeNull();
  expect(() => worker.assignmentView(job, "another goal")).toThrow(/invalid assignment/);
  expect(() => worker.commit(q.id, "no claim")).toThrow(/claim/);
  const view = worker.assignmentView(job, job.goal);
  const abort = new AbortController();
  abort.abort();
  expect(await a.waitForRemote(a.viewFor(q.goal), q.goal, abort.signal)).toBeNull();
  expect(() => worker.finishVerified(view, job.goal, "late")).toThrow(/ABORT/);
  expect(worker.endRemote(job).phase).toBe("ABORT");
});

test("GRAFT_BACK recovers after interrupted close; only the herald can consume intact capsules", async () => {
  const { a, b, bodyB, quest, view } = arena();
  const capsule = returnCapsule(skill({ name: "report", procedure: ["Summarize /tmp/input", "Verify password=private"] }), (s) => s)!;
  expect(capsule.procedure).toEqual(["Summarize <binding>", "Verify password [redacted]"]);
  expect(returnCapsule(skill({ status: "quarantine" }), (s) => s)).toBeNull();
  const bus = b.bus!;
  const write = bus.writeQuest.bind(bus);
  const fail = spyOn(bus, "writeQuest").mockImplementation((q) => {
    if (q.phase === "CLOSED") throw new Error("offline");
    write(q);
  });
  expect(() => b.finishVerified(view, quest.goal, "ok", [capsule, { ...capsule, name: "other" }])).toThrow(/offline/);
  expect(bus.readQuest(quest.id)?.phase).toBe("GRAFT_BACK");
  fail.mockRestore();
  b.tick(bodyB);
  const saved = bus.readQuest(quest.id)!;
  expect(saved.phase).toBe("CLOSED");
  expect(bus.readArena(quest.id).filter((m) => m.kind === "COMMIT")).toHaveLength(1);
  bus.writeCapsule(saved.graftBack!.hashes[1]!, { ...capsule, skillMd: "changed" });
  const names: string[] = [];
  await b.receiveReturns(async (cap) => { names.push(cap.name); });
  expect(names).toEqual([]);
  await a.receiveReturns(async (cap) => { names.push(cap.name); });
  await a.receiveReturns(async (cap) => { names.push(cap.name); });
  expect(names).toEqual(["report"]);
});

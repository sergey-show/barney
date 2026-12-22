import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import type { SkillBodyRecord } from "../context/bodyStability.ts";
import { MeshRuntime } from "./MeshRuntime.ts";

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

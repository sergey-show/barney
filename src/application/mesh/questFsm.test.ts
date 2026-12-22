import { expect, test } from "bun:test";
import { applyQuestEvent, arenaExpired, biddingExpired } from "./questFsm.ts";
import type { MeshQuest } from "./types.ts";

const base = (over: Partial<MeshQuest> = {}): MeshQuest => ({
  id: "q1",
  goal: "decrypt openssl",
  domainHint: "shell",
  budgetMs: 10_000,
  phase: "OPEN",
  heraldMeshId: "mesh_a",
  executorMeshId: null,
  advisorMeshIds: [],
  bids: [],
  openedAt: "2026-12-22T07:00:00.000Z",
  biddingUntil: "2026-12-22T07:00:08.000Z",
  ...over,
});

test("quest walks OPEN → BIDDING → ELECTED → ARENA → COMMIT → CLOSED", () => {
  let q = applyQuestEvent(base(), { type: "start_bidding" });
  expect(q.phase).toBe("BIDDING");
  q = applyQuestEvent(q, {
    type: "elect",
    executorMeshId: "mesh_b",
    advisorMeshIds: ["mesh_a", "mesh_b"],
    at: "2026-12-22T07:00:09.000Z",
  });
  expect(q.phase).toBe("ELECTED");
  expect(q.executorMeshId).toBe("mesh_b");
  expect(q.advisorMeshIds).toEqual(["mesh_a"]);
  q = applyQuestEvent(q, { type: "enter_arena" });
  expect(q.phase).toBe("ARENA");
  q = applyQuestEvent(q, { type: "commit", meshId: "mesh_b", text: "done", at: "2026-12-22T07:01:00.000Z" });
  expect(q.phase).toBe("COMMIT");
  q = applyQuestEvent(q, { type: "graft_back" });
  q = applyQuestEvent(q, { type: "close", at: "2026-12-22T07:01:01.000Z" });
  expect(q.phase).toBe("CLOSED");
});

test("only executor may COMMIT", () => {
  let q = applyQuestEvent(base(), { type: "start_bidding" });
  q = applyQuestEvent(q, {
    type: "elect",
    executorMeshId: "mesh_b",
    advisorMeshIds: ["mesh_a"],
    at: "t",
  });
  q = applyQuestEvent(q, { type: "enter_arena" });
  expect(() => applyQuestEvent(q, { type: "commit", meshId: "mesh_a", text: "nope", at: "t" })).toThrow(/executor/);
});

test("illegal transition throws", () => {
  expect(() => applyQuestEvent(base(), { type: "enter_arena" })).toThrow(/expected ELECTED/);
});

test("all-weak bids go SOLO then CLOSED", () => {
  let q = applyQuestEvent(base(), { type: "start_bidding" });
  q = applyQuestEvent(q, { type: "solo", reason: "all execute bids weak" });
  expect(q.phase).toBe("SOLO");
  q = applyQuestEvent(q, { type: "close", at: "t" });
  expect(q.phase).toBe("CLOSED");
});

test("bidding and arena timeouts are clock checks", () => {
  const q = applyQuestEvent(base(), { type: "start_bidding" });
  expect(biddingExpired(q, Date.parse("2026-12-22T07:00:07.000Z"))).toBe(false);
  expect(biddingExpired(q, Date.parse("2026-12-22T07:00:08.000Z"))).toBe(true);
  const arena = { ...q, phase: "ARENA" as const, electedAt: "2026-12-22T07:00:09.000Z", budgetMs: 5_000 };
  expect(arenaExpired(arena, Date.parse("2026-12-22T07:00:13.000Z"))).toBe(false);
  expect(arenaExpired(arena, Date.parse("2026-12-22T07:00:14.000Z"))).toBe(true);
});

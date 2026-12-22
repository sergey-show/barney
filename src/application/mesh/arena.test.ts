import { expect, test } from "bun:test";
import { assertArenaPost, canPostArena, digestArena, formatArenaDigest } from "./arena.ts";
import type { ArenaMessage, MeshQuest } from "./types.ts";

const quest = (over: Partial<MeshQuest> = {}): MeshQuest => ({
  id: "q1",
  goal: "g",
  domainHint: "shell",
  budgetMs: 1000,
  phase: "ARENA",
  heraldMeshId: "mesh_a",
  executorMeshId: "mesh_b",
  advisorMeshIds: ["mesh_a"],
  bids: [],
  openedAt: "t",
  biddingUntil: "t",
  ...over,
});

test("advisor cannot COMMIT; executor can", () => {
  expect(canPostArena("advisor", "COMMIT")).toBe(false);
  expect(canPostArena("executor", "COMMIT")).toBe(true);
  expect(() => assertArenaPost({ quest: quest(), from: "mesh_a", kind: "COMMIT", role: "advisor" })).toThrow(/executor-only/);
});

test("digest collapses flood into hints/offers/challenges", () => {
  const msgs: ArenaMessage[] = [
    { id: "1", questId: "q1", from: "mesh_a", kind: "HINT", body: "use aes-256", lamport: 1, at: "t1" },
    { id: "2", questId: "q1", from: "mesh_a", kind: "CAPSULE_OFFER", body: "openssl-dec", hash: "abc", lamport: 2, at: "t2" },
    { id: "3", questId: "q1", from: "mesh_a", kind: "CHALLENGE", body: "missing iv", lamport: 3, at: "t3" },
    { id: "4", questId: "q1", from: "mesh_b", kind: "SOLUTION_DRAFT", body: "wrote flag", lamport: 4, at: "t4" },
  ];
  const d = digestArena("q1", msgs);
  expect(d.hints[0]).toContain("aes-256");
  expect(d.offers[0]?.hash).toBe("abc");
  expect(d.challenges[0]).toContain("missing iv");
  expect(d.draft).toBe("wrote flag");
  const text = formatArenaDigest(d);
  expect(text).toContain("mesh_arena");
  expect(text).toContain("capsule_offers");
});

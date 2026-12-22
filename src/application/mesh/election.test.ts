import { expect, test } from "bun:test";
import { bidFromCard, electExecutor, overlappingDomain } from "./election.ts";
import type { MeshBid, MeshCard } from "./types.ts";

const bid = (over: Partial<MeshBid>): MeshBid => ({
  meshId: "mesh_a",
  domainKey: "shell",
  strength: 0.8,
  band: "strong",
  evidenceRefs: [],
  frozenCount: 2,
  mode: "execute",
  at: "t",
  ...over,
});

test("elects max strength then band then frozen then lex mesh_id", () => {
  const result = electExecutor([
    bid({ meshId: "mesh_b", strength: 0.7, band: "ok", frozenCount: 9 }),
    bid({ meshId: "mesh_a", strength: 0.9, band: "ok", frozenCount: 1 }),
    bid({ meshId: "mesh_c", strength: 0.9, band: "strong", frozenCount: 0 }),
  ], "shell openssl");
  expect(result.kind).toBe("elected");
  if (result.kind === "elected") expect(result.executorMeshId).toBe("mesh_c");
});

test("tie on strength/band/frozen breaks by lex mesh_id", () => {
  const result = electExecutor([
    bid({ meshId: "mesh_z", strength: 0.8, band: "strong", frozenCount: 2 }),
    bid({ meshId: "mesh_a", strength: 0.8, band: "strong", frozenCount: 2 }),
  ], "shell");
  expect(result.kind).toBe("elected");
  if (result.kind === "elected") expect(result.executorMeshId).toBe("mesh_a");
});

test("all weak execute bids → SOLO", () => {
  const result = electExecutor([
    bid({ meshId: "mesh_a", strength: 0.2, band: "weak", mode: "execute" }),
    bid({ meshId: "mesh_b", strength: 0.1, band: "decay", mode: "execute" }),
  ], "shell");
  expect(result.kind).toBe("solo");
});

test("no execute bids → SOLO", () => {
  const result = electExecutor([
    bid({ mode: "advise", band: "ok", strength: 0.6 }),
  ], "shell");
  expect(result.kind).toBe("solo");
});

test("domain hint filters non-overlapping bids", () => {
  expect(overlappingDomain("shell openssl", "shell")).toBe(true);
  expect(overlappingDomain("python pandas", "shell")).toBe(false);
  const result = electExecutor([
    bid({ meshId: "mesh_py", domainKey: "python", strength: 0.99 }),
    bid({ meshId: "mesh_sh", domainKey: "shell", strength: 0.6, band: "ok" }),
  ], "shell decrypt");
  expect(result.kind).toBe("elected");
  if (result.kind === "elected") expect(result.executorMeshId).toBe("mesh_sh");
});

test("bidFromCard uses published domain ads, not self-report prose", () => {
  const card: MeshCard = {
    protocol: "smp/1",
    meshId: "mesh_a",
    agentId: "agent_1",
    endpoint: "",
    taskClass: "shell crypto",
    domains: [{ key: "shell", band: "strong", strength: 0.82, skillCount: 3, frozenCount: 2, updatedAt: "t" }],
    caps: ["advise", "execute"],
    homeEpoch: "0",
    heartbeatAt: "t",
  };
  const b = bidFromCard(card, "shell openssl", "t");
  expect(b.mode).toBe("execute");
  expect(b.strength).toBe(0.82);
  expect(b.domainKey).toBe("shell");
});

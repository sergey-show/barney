import { expect, test } from "bun:test";
import { decideCommonsPublish, formatCommonsHint } from "./commons.ts";
import { isFresh, liveCards } from "./presence.ts";
import type { MeshCard } from "./types.ts";

test("commons refuses Samost, episodes, and unadmitted writes", () => {
  expect(decideCommonsPublish({
    kind: "samost", admittedLocally: true, sourceMeshId: "m", title: "Self", body: "I am",
  }).admit).toBe(false);
  expect(decideCommonsPublish({
    kind: "episode", admittedLocally: true, sourceMeshId: "m", title: "ep", body: "trace",
  }).admit).toBe(false);
  expect(decideCommonsPublish({
    kind: "skill_meta", admittedLocally: false, sourceMeshId: "m", title: "sk", body: "proc",
  }).admit).toBe(false);
});

test("commons admits failure_rule after local admission and hashes content", () => {
  const d = decideCommonsPublish({
    kind: "failure_rule",
    admittedLocally: true,
    sourceMeshId: "mesh_a",
    title: "openssl iv",
    body: "Always pass -iv with -aes-256-cbc",
    nowIso: "2026-12-22T00:00:00.000Z",
  });
  expect(d.admit).toBe(true);
  if (d.admit) {
    expect(d.entry.hash).toHaveLength(32);
    expect(d.entry.admitted).toBe(true);
    const hint = formatCommonsHint([d.entry], "openssl decrypt");
    expect(hint).toContain("mesh:mesh_a");
  }
});

test("stale MeshCards drop out of presence", () => {
  const card = (id: string, at: string): MeshCard => ({
    protocol: "smp/1",
    meshId: id,
    agentId: "a",
    endpoint: "",
    taskClass: "shell",
    domains: [],
    caps: ["advise"],
    homeEpoch: "0",
    heartbeatAt: at,
  });
  const now = Date.parse("2026-12-22T10:00:00.000Z");
  expect(isFresh(card("a", "2026-12-22T09:59:00.000Z"), now)).toBe(true);
  expect(isFresh(card("b", "2026-12-22T09:50:00.000Z"), now)).toBe(false);
  expect(liveCards([
    card("a", "2026-12-22T09:59:30.000Z"),
    card("b", "2026-12-22T09:00:00.000Z"),
  ], now).map((c) => c.meshId)).toEqual(["a"]);
});

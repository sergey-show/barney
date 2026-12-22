/**
 * Quest FSM — deterministic transitions. Timeouts are explicit events.
 *
 * OPEN → BIDDING → ELECTED → ARENA → COMMIT → (GRAFT_BACK) → CLOSED
 *              ↘ SOLO / ABORT
 */

import type { MeshQuest, QuestPhase } from "./types.ts";

export type QuestEvent =
  | { type: "start_bidding" }
  | { type: "elect"; executorMeshId: string; advisorMeshIds: string[]; at: string }
  | { type: "solo"; reason: string }
  | { type: "enter_arena" }
  | { type: "commit"; meshId: string; text: string; at: string }
  | { type: "graft_back" }
  | { type: "close"; at: string }
  | { type: "abort"; reason: string; at: string };

const TERMINAL: ReadonlySet<QuestPhase> = new Set(["CLOSED", "SOLO", "ABORT"]);

export function isTerminal(phase: QuestPhase): boolean {
  return TERMINAL.has(phase);
}

export function applyQuestEvent(quest: MeshQuest, event: QuestEvent): MeshQuest {
  if (isTerminal(quest.phase) && event.type !== "close") {
    throw new Error(`mesh · quest ${quest.id} is ${quest.phase}`);
  }
  switch (event.type) {
    case "start_bidding":
      assertPhase(quest, "OPEN");
      return { ...quest, phase: "BIDDING" };
    case "elect":
      assertPhase(quest, "BIDDING");
      if (!event.executorMeshId) throw new Error("mesh · elect needs executor");
      return {
        ...quest,
        phase: "ELECTED",
        executorMeshId: event.executorMeshId,
        advisorMeshIds: [...new Set(event.advisorMeshIds.filter((id) => id !== event.executorMeshId))],
        electedAt: event.at,
      };
    case "solo":
      if (quest.phase !== "OPEN" && quest.phase !== "BIDDING") {
        throw new Error(`mesh · solo from ${quest.phase}`);
      }
      return { ...quest, phase: "SOLO", abortReason: event.reason, executorMeshId: quest.heraldMeshId };
    case "enter_arena":
      assertPhase(quest, "ELECTED");
      return { ...quest, phase: "ARENA" };
    case "commit":
      assertPhase(quest, "ARENA");
      if (event.meshId !== quest.executorMeshId) {
        throw new Error("mesh · only executor may COMMIT");
      }
      return {
        ...quest,
        phase: "COMMIT",
        commit: { meshId: event.meshId, text: event.text, at: event.at },
      };
    case "graft_back":
      assertPhase(quest, "COMMIT");
      return { ...quest, phase: "GRAFT_BACK" };
    case "close":
      if (quest.phase !== "COMMIT" && quest.phase !== "GRAFT_BACK" && quest.phase !== "SOLO") {
        throw new Error(`mesh · close from ${quest.phase}`);
      }
      return { ...quest, phase: "CLOSED", closedAt: event.at };
    case "abort":
      if (isTerminal(quest.phase)) throw new Error(`mesh · abort from ${quest.phase}`);
      return { ...quest, phase: "ABORT", abortReason: event.reason, closedAt: event.at };
    default: {
      const _never: never = event;
      throw new Error(`mesh · unknown event ${JSON.stringify(_never)}`);
    }
  }
}

function assertPhase(quest: MeshQuest, expected: QuestPhase): void {
  if (quest.phase !== expected) {
    throw new Error(`mesh · expected ${expected}, got ${quest.phase}`);
  }
}

export function biddingExpired(quest: MeshQuest, nowMs: number): boolean {
  if (quest.phase !== "BIDDING" && quest.phase !== "OPEN") return false;
  const until = Date.parse(quest.biddingUntil);
  return Number.isFinite(until) && nowMs >= until;
}

export function arenaExpired(quest: MeshQuest, nowMs: number): boolean {
  if (quest.phase !== "ARENA" && quest.phase !== "ELECTED") return false;
  const start = Date.parse(quest.electedAt ?? quest.openedAt);
  if (!Number.isFinite(start)) return false;
  return nowMs >= start + Math.max(1_000, quest.budgetMs);
}

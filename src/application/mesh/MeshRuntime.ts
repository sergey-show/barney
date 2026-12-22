/**
 * Mesh runtime: presence, quest election, arena, capsule pull, commons.
 * Decision logic is deterministic; this class only wires the folder bus.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExternalCapsule } from "../autonomy/capsuleGraft.ts";
import { admitGraft } from "../autonomy/capsuleGraft.ts";
import type { SkillBodyRecord } from "../context/bodyStability.ts";
import { FolderMeshBus } from "../../infrastructure/mesh/FolderMeshBus.ts";
import { digestArena, formatArenaDigest, assertArenaPost } from "./arena.ts";
import { decideCommonsPublish, formatCommonsHint } from "./commons.ts";
import { bidFromCard, electExecutor, roleOnQuest } from "./election.ts";
import { buildMeshCard } from "./meshCard.ts";
import { liveCards } from "./presence.ts";
import { applyQuestEvent, arenaExpired, biddingExpired } from "./questFsm.ts";
import {
  BIDDING_MS,
  contentHash,
  meshRootFromEnv,
  type ArenaKind,
  type ArenaMessage,
  type MeshQuest,
  type MeshSolveView,
} from "./types.ts";

export type MeshLocalBody = {
  agentId: string;
  taskClass: string;
  skills: SkillBodyRecord[];
  skillMd?: (name: string) => string | undefined;
  homeEpoch?: string;
};

export type MeshRuntimeOpts = {
  home: string;
  root?: string | null;
  now?: () => number;
  biddingMs?: number;
  newId?: () => string;
};

export class MeshRuntime {
  readonly home: string;
  readonly root: string | null;
  readonly bus: FolderMeshBus | null;
  private readonly now: () => number;
  private readonly biddingMs: number;
  private readonly newId: () => string;
  private contributed = new Set<string>();

  constructor(opts: MeshRuntimeOpts) {
    this.home = opts.home;
    this.root = opts.root === undefined ? meshRootFromEnv(opts.home) : opts.root;
    this.bus = this.root ? new FolderMeshBus(this.root) : null;
    this.now = opts.now ?? Date.now;
    this.biddingMs = opts.biddingMs ?? BIDDING_MS;
    this.newId = opts.newId ?? (() => `quest_${this.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`);
  }

  enabled(): boolean {
    return Boolean(this.bus);
  }

  meshId(): string {
    const path = join(this.home, "mesh-id");
    mkdirSync(this.home, { recursive: true });
    if (existsSync(path)) {
      const id = readFileSync(path, "utf8").trim();
      if (id) return id;
    }
    const id = `mesh_${Math.random().toString(36).slice(2, 10)}`;
    writeFileSync(path, `${id}\n`);
    return id;
  }

  heartbeat(body: MeshLocalBody): void {
    if (!this.bus) return;
    const card = buildMeshCard({
      meshId: this.meshId(),
      agentId: body.agentId,
      endpoint: this.root ?? "",
      taskClass: body.taskClass,
      skills: body.skills,
      homeEpoch: body.homeEpoch,
      nowMs: this.now(),
    });
    this.bus.writeCard(card);
  }

  peers(nowMs = this.now()) {
    if (!this.bus) return [];
    const circle = this.bus.readCircle();
    const live = liveCards(this.bus.listCards(), nowMs);
    const self = this.meshId();
    return live.filter((card) => card.meshId !== self && (circle.length === 0 || circle.includes(card.meshId)));
  }

  trust(peerMeshId: string): void {
    if (!this.bus) return;
    const members = this.bus.readCircle();
    this.bus.writeCircle([...members, this.meshId(), peerMeshId]);
  }

  openQuest(goal: string, domainHint: string, budgetMs = 120_000): MeshQuest {
    if (!this.bus) throw new Error("mesh · disabled");
    const now = this.now();
    const quest: MeshQuest = {
      id: this.newId(),
      goal,
      domainHint,
      budgetMs,
      phase: "OPEN",
      heraldMeshId: this.meshId(),
      executorMeshId: null,
      advisorMeshIds: [],
      bids: [],
      openedAt: new Date(now).toISOString(),
      biddingUntil: new Date(now + this.biddingMs).toISOString(),
    };
    const bidding = applyQuestEvent(quest, { type: "start_bidding" });
    this.bus.writeQuest(bidding);
    return bidding;
  }

  submitBid(questId: string, body: MeshLocalBody): MeshQuest {
    if (!this.bus) throw new Error("mesh · disabled");
    this.heartbeat(body);
    const quest = this.requireQuest(questId);
    if (quest.phase !== "BIDDING") return quest;
    const card = buildMeshCard({
      meshId: this.meshId(),
      agentId: body.agentId,
      endpoint: this.root ?? "",
      taskClass: body.taskClass,
      skills: body.skills,
      nowMs: this.now(),
    });
    const bid = bidFromCard(card, quest.domainHint || quest.goal, new Date(this.now()).toISOString());
    const bids = [...quest.bids.filter((b) => b.meshId !== bid.meshId), bid];
    const next = { ...quest, bids };
    this.bus.writeQuest(next);
    return next;
  }

  elect(questId: string): MeshQuest {
    if (!this.bus) throw new Error("mesh · disabled");
    let quest = this.requireQuest(questId);
    if (quest.phase === "OPEN") quest = applyQuestEvent(quest, { type: "start_bidding" });
    if (quest.phase !== "BIDDING") return quest;
    const result = electExecutor(quest.bids, quest.domainHint || quest.goal);
    const at = new Date(this.now()).toISOString();
    const next = result.kind === "solo"
      ? applyQuestEvent(quest, { type: "solo", reason: result.reason })
      : applyQuestEvent(quest, {
        type: "elect",
        executorMeshId: result.executorMeshId,
        advisorMeshIds: result.advisorMeshIds,
        at,
      });
    this.bus.writeQuest(next);
    if (next.phase === "ELECTED") {
      const arena = applyQuestEvent(next, { type: "enter_arena" });
      this.bus.writeQuest(arena);
      return arena;
    }
    return next;
  }

  postArena(questId: string, kind: ArenaKind, body: string, hash?: string): ArenaMessage {
    if (!this.bus) throw new Error("mesh · disabled");
    const quest = this.requireQuest(questId);
    const role = roleOnQuest(quest, this.meshId());
    assertArenaPost({ quest, from: this.meshId(), kind, role });
    const msg: ArenaMessage = {
      id: `m_${this.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      questId,
      from: this.meshId(),
      kind,
      body: body.slice(0, 2_000),
      lamport: this.bus.nextLamport(questId),
      at: new Date(this.now()).toISOString(),
      hash,
    };
    this.bus.appendArena(msg);
    return msg;
  }

  offerCapsule(questId: string, capsule: ExternalCapsule): ArenaMessage {
    if (!this.bus) throw new Error("mesh · disabled");
    const hash = contentHash(JSON.stringify({ name: capsule.name, klass: capsule.klass, procedure: capsule.procedure }));
    this.bus.writeCapsule(hash, capsule);
    return this.postArena(questId, "CAPSULE_OFFER", `${capsule.name} · ${capsule.klass}`, hash);
  }

  pullOffers(questId: string, targetTaskClass: string): Array<{ hash: string; admit: boolean; reason: string; capsule?: ExternalCapsule }> {
    if (!this.bus) return [];
    const digest = digestArena(questId, this.bus.readArena(questId));
    const out: Array<{ hash: string; admit: boolean; reason: string; capsule?: ExternalCapsule }> = [];
    for (const offer of digest.offers) {
      if (!offer.hash) continue;
      const capsule = this.bus.readCapsule(offer.hash);
      if (!capsule) {
        out.push({ hash: offer.hash, admit: false, reason: "mesh · capsule payload missing" });
        continue;
      }
      const decision = admitGraft({ capsule, targetTaskClass });
      out.push({
        hash: offer.hash,
        admit: decision.admit,
        reason: decision.reason,
        capsule: decision.admit ? capsule : undefined,
      });
    }
    return out;
  }

  publishCommons(input: { kind: string; admittedLocally: boolean; title: string; body: string }): { admit: boolean; reason: string } {
    if (!this.bus) return { admit: false, reason: "mesh · disabled" };
    const decision = decideCommonsPublish({
      ...input,
      sourceMeshId: this.meshId(),
      nowIso: new Date(this.now()).toISOString(),
    });
    if (!decision.admit) return { admit: false, reason: decision.reason };
    this.bus.writeCommons(decision.entry);
    return { admit: true, reason: "commons · published" };
  }

  commit(questId: string, text: string): MeshQuest {
    if (!this.bus) throw new Error("mesh · disabled");
    this.postArena(questId, "COMMIT", text);
    const quest = this.requireQuest(questId);
    const next = applyQuestEvent(quest, {
      type: "commit",
      meshId: this.meshId(),
      text,
      at: new Date(this.now()).toISOString(),
    });
    this.bus.writeQuest(next);
    return next;
  }

  close(questId: string): MeshQuest {
    if (!this.bus) throw new Error("mesh · disabled");
    let quest = this.requireQuest(questId);
    if (quest.phase === "COMMIT") quest = applyQuestEvent(quest, { type: "graft_back" });
    const closed = applyQuestEvent(quest, { type: "close", at: new Date(this.now()).toISOString() });
    this.bus.writeQuest(closed);
    return closed;
  }

  viewFor(goal: string): MeshSolveView {
    if (!this.bus) return { enabled: false, role: "none", digest: "", commons: "" };
    const quest = this.activeQuest(goal);
    const commons = formatCommonsHint(this.bus.listCommons(), goal);
    if (!quest) return { enabled: true, role: "none", digest: "", commons };
    const role = roleOnQuest(quest, this.meshId());
    const digest = quest.phase === "ARENA" || quest.phase === "COMMIT"
      ? formatArenaDigest(digestArena(quest.id, this.bus.readArena(quest.id)))
      : "";
    return {
      enabled: true,
      role,
      questId: quest.id,
      executorMeshId: quest.executorMeshId,
      digest,
      commons,
    };
  }

  /**
   * Idle/heartbeat tick: advertise, auto-bid, herald elects after window,
   * advisors contribute deterministic hints/offers, timeouts abort.
   */
  tick(body: MeshLocalBody): void {
    if (!this.bus) return;
    this.heartbeat(body);
    const now = this.now();
    for (const listed of this.bus.listQuests()) {
      let quest = this.bus.readQuest(listed.id) ?? listed;
      if (quest.phase === "CLOSED" || quest.phase === "ABORT") continue;
      if (quest.phase === "SOLO") continue;
      if ((quest.phase === "OPEN" || quest.phase === "BIDDING") && biddingExpired(quest, now)) {
        if (quest.heraldMeshId === this.meshId()) this.elect(quest.id);
        continue;
      }
      if (quest.phase === "BIDDING" && !quest.bids.some((b) => b.meshId === this.meshId())) {
        this.submitBid(quest.id, body);
        quest = this.requireQuest(quest.id);
      }
      if (arenaExpired(quest, now) && quest.heraldMeshId === this.meshId()) {
        this.bus.writeQuest(applyQuestEvent(quest, {
          type: "abort",
          reason: "arena timeout",
          at: new Date(now).toISOString(),
        }));
        continue;
      }
      if (quest.phase === "ARENA" && roleOnQuest(quest, this.meshId()) === "advisor") {
        this.contribute(quest, body);
      }
    }
  }

  /**
   * Prepare a solve turn: heartbeat, open/bid, wait for bids, herald elects.
   * Advisors later park in DriveSolve; executor receives ArenaDigest.
   */
  async prepare(goal: string, body: MeshLocalBody): Promise<MeshSolveView> {
    if (!this.bus) return { enabled: false, role: "none", digest: "", commons: "" };
    this.tick(body);
    const peers = this.peers();
    const commonsOnly = (): MeshSolveView => this.viewFor(goal);
    if (!peers.length && !this.activeQuest(goal)) return commonsOnly();
    let quest = this.activeQuest(goal);
    if (!quest || quest.phase === "CLOSED" || quest.phase === "ABORT") {
      quest = this.openQuest(goal, body.taskClass || goal);
    }
    if (quest.phase === "BIDDING" || quest.phase === "OPEN") {
      this.submitBid(quest.id, body);
      const until = Date.parse(quest.biddingUntil);
      for (let spin = 0; spin < 250 && this.now() < until; spin++) {
        const current = this.requireQuest(quest.id);
        const expected = this.peers().length + 1;
        if (current.bids.length >= expected) break;
        await sleep(40);
        this.heartbeat(body);
        if (current.phase !== "BIDDING") break;
      }
      quest = this.requireQuest(quest.id);
      if ((quest.phase === "BIDDING" || quest.phase === "OPEN") && quest.heraldMeshId === this.meshId()) {
        this.elect(quest.id);
      }
      const waitUntil = this.now() + this.biddingMs;
      for (let spin = 0; spin < 250 && this.now() < waitUntil; spin++) {
        quest = this.requireQuest(quest.id);
        if (quest.phase !== "BIDDING" && quest.phase !== "OPEN") break;
        await sleep(40);
      }
    }
    this.tick(body);
    return this.viewFor(goal);
  }

  activeQuest(goal?: string): MeshQuest | null {
    if (!this.bus) return null;
    const open = this.bus.listQuests()
      .filter((q) => q.phase !== "CLOSED" && q.phase !== "ABORT")
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
    if (goal) {
      const hit = open.find((q) => q.goal === goal || goal.includes(q.goal) || q.goal.includes(goal));
      if (hit) return hit;
    }
    return open[0] ?? null;
  }

  private contribute(quest: MeshQuest, body: MeshLocalBody): void {
    const key = `${quest.id}:${this.meshId()}`;
    if (this.contributed.has(key)) return;
    this.contributed.add(key);
    const card = buildMeshCard({
      meshId: this.meshId(),
      agentId: body.agentId,
      endpoint: this.root ?? "",
      taskClass: body.taskClass,
      skills: body.skills,
      nowMs: this.now(),
    });
    const bid = bidFromCard(card, quest.domainHint || quest.goal, new Date(this.now()).toISOString());
    this.postArena(quest.id, "HINT", `domain=${bid.domainKey} band=${bid.band} strength=${bid.strength}`);
    const frozen = body.skills.filter((s) => (s.status === "frozen" || s.status === "verified") && s.procedure?.length);
    for (const rec of frozen.slice(0, 3)) {
      this.offerCapsule(quest.id, {
        name: rec.name,
        klass: rec.bornFromClass,
        procedure: rec.procedure ?? [],
        sourceStatus: rec.status,
        sourceWins: rec.wins,
        sourceTransfers: rec.transfers,
        sourceFails: rec.fails,
        sourceStrength: rec.strength,
        sourceAgentId: body.agentId,
        sourceEnv: rec.env,
        skillMd: body.skillMd?.(rec.name),
      });
    }
  }

  private requireQuest(id: string): MeshQuest {
    const quest = this.bus?.readQuest(id);
    if (!quest) throw new Error(`mesh · quest not found: ${id}`);
    return quest;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

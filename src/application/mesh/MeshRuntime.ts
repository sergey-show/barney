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
import { checkedReturn, MAX_RETURN_SKILLS, portableReturn, returnHash } from "./graftBack.ts";
import { buildMeshCard } from "./meshCard.ts";
import { liveCards } from "./presence.ts";
import { applyQuestEvent, arenaExpired, biddingExpired } from "./questFsm.ts";
import {
  BIDDING_MS,
  contentHash,
  meshRootFromEnv,
  type ArenaKind,
  type ArenaMessage,
  type MeshAssignment,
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
  executeFrom?: string[];
};

export class MeshRuntime {
  readonly home: string;
  readonly root: string | null;
  readonly bus: FolderMeshBus | null;
  private readonly now: () => number;
  private readonly biddingMs: number;
  private readonly newId: () => string;
  private readonly executeFrom: Set<string>;
  private contributed = new Set<string>();

  constructor(opts: MeshRuntimeOpts) {
    this.home = opts.home;
    this.root = opts.root === undefined ? meshRootFromEnv(opts.home) : opts.root;
    this.bus = this.root ? new FolderMeshBus(this.root) : null;
    this.now = opts.now ?? Date.now;
    this.biddingMs = opts.biddingMs ?? BIDDING_MS;
    const allowed = opts.executeFrom ?? (process.env.BARNEY_MESH_EXECUTE_FROM ?? "").split(",");
    this.executeFrom = new Set(allowed.map((id) => id.trim()).filter((id) => /^mesh_[\w-]+$/.test(id)));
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
    const bus = this.bus;
    if (!bus) throw new Error("mesh · disabled");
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
    bus.withQuestLock(quest.id, () => {
      if (bus.readQuest(quest.id)) throw new Error("mesh · duplicate quest id");
      bus.writeQuest(bidding);
    });
    return bidding;
  }

  submitBid(questId: string, body: MeshLocalBody, automatic = false): MeshQuest {
    if (!this.bus) throw new Error("mesh · disabled");
    this.heartbeat(body);
    const card = buildMeshCard({
      meshId: this.meshId(),
      agentId: body.agentId,
      endpoint: this.root ?? "",
      taskClass: body.taskClass,
      skills: body.skills,
      nowMs: this.now(),
    });
    return this.updateQuest(questId, (quest) => {
      if (quest.phase !== "BIDDING" || biddingExpired(quest, this.now())) return quest;
      const bid = bidFromCard(card, quest.domainHint || quest.goal, new Date(this.now()).toISOString());
      if (automatic && bid.mode === "execute" && quest.heraldMeshId !== card.meshId) {
        // A heartbeat advertises expertise, not permission to start an unattended turn.
        if (this.acceptsRemote(quest)) bid.remote = true;
        else bid.mode = "advise";
      }
      return { ...quest, bids: [...quest.bids.filter((b) => b.meshId !== bid.meshId), bid] };
    });
  }

  elect(questId: string): MeshQuest {
    return this.updateQuest(questId, (quest) => {
      if (quest.heraldMeshId !== this.meshId()) throw new Error("mesh · only herald may elect");
      if (quest.phase === "OPEN") quest = applyQuestEvent(quest, { type: "start_bidding" });
      if (quest.phase !== "BIDDING") return quest;
      const result = electExecutor(quest.bids, quest.domainHint || quest.goal);
      if (result.kind === "solo") return applyQuestEvent(quest, { type: "solo", reason: result.reason });
      const elected = applyQuestEvent(quest, {
        type: "elect",
        executorMeshId: result.executorMeshId,
        advisorMeshIds: result.advisorMeshIds,
        at: new Date(this.now()).toISOString(),
      });
      return applyQuestEvent(elected, { type: "enter_arena" });
    });
  }

  postArena(questId: string, kind: ArenaKind, body: string, hash?: string): ArenaMessage {
    if (!this.bus) throw new Error("mesh · disabled");
    return this.bus.withQuestLock(questId, () => {
      const quest = this.requireQuest(questId);
      const from = this.meshId();
      assertArenaPost({ quest, from, kind, role: roleOnQuest(quest, from) });
      if (kind === "COMMIT") throw new Error("mesh · use commit() for COMMIT");
      return this.appendArena(questId, from, kind, body, hash);
    });
  }

  private appendArena(questId: string, from: string, kind: ArenaKind, body: string, hash?: string): ArenaMessage {
    if (!this.bus) throw new Error("mesh · disabled");
    const msg: ArenaMessage = {
      id: `m_${this.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      questId,
      from,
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

  /** A saved full solve, never a short-chat pass or an inferred transcript result. */
  finishVerified(view: MeshSolveView, goal: string, text: string, returns: ExternalCapsule[] = []): void {
    if (!this.bus || !view.enabled || !view.questId || !text.trim()) return;
    if (view.executorMeshId !== this.meshId()) return;
    if (view.role === "executor") this.commit(view.questId, text, goal, view.claimId, returns);
    else if (view.role !== "solo") return;
    this.close(view.questId, goal);
  }

  commit(questId: string, text: string, goal?: string, claimId?: string, returns: ExternalCapsule[] = []): MeshQuest {
    return this.updateQuest(questId, (quest) => {
      if (goal !== undefined && quest.goal !== goal) throw new Error("mesh · quest goal changed");
      if (arenaExpired(quest, this.now())) throw new Error("mesh · arena expired");
      if (!text.trim()) throw new Error("mesh · empty commit");
      if (quest.claimId !== claimId || (remoteExecutor(quest) && !claimId)) {
        throw new Error("mesh · missing or stale worker claim");
      }
      const committed = applyQuestEvent(quest, {
        type: "commit",
        meshId: this.meshId(),
        text,
        at: new Date(this.now()).toISOString(),
      });
      if (quest.heraldMeshId === quest.executorMeshId) return committed;
      const hashes = new Set<string>();
      for (const offer of returns.slice(0, MAX_RETURN_SKILLS)) {
        const capsule = portableReturn(offer);
        if (!capsule) continue;
        const hash = returnHash(capsule);
        try {
          this.bus!.writeCapsule(hash, capsule);
          hashes.add(hash);
        } catch (err) {
          // A return offer is optional; do not lose a verified answer on a failed export.
          console.error("mesh graft back", quest.id, err);
        }
      }
      if (hashes.size) committed.graftBack = { hashes: [...hashes] };
      return committed;
    });
  }

  close(questId: string, goal?: string): MeshQuest {
    const next = this.updateQuest(questId, (quest) => {
      if (goal !== undefined && quest.goal !== goal) throw new Error("mesh · quest goal changed");
      const self = this.meshId();
      if (quest.executorMeshId !== self) throw new Error("mesh · only executor may close");
      if (quest.phase === "CLOSED") return quest;
      if (quest.phase === "SOLO") {
        if (quest.heraldMeshId !== self) throw new Error("mesh · only herald may close SOLO");
      } else if (quest.phase === "COMMIT" || quest.phase === "GRAFT_BACK") {
        if (quest.commit?.meshId !== self || !quest.commit.text?.trim()) throw new Error("mesh · missing executor commit");
        // A previous write may have persisted COMMIT but failed to append the JSONL row.
        if (!this.bus!.readArena(quest.id).some((m) => m.kind === "COMMIT" && m.from === self)) {
          this.appendArena(quest.id, self, "COMMIT", quest.commit.text);
        }
        if (quest.phase === "COMMIT" && quest.graftBack?.hashes.length) {
          return applyQuestEvent(quest, { type: "graft_back" });
        }
      }
      return applyQuestEvent(quest, { type: "close", at: new Date(this.now()).toISOString() });
    });
    // Persist GRAFT_BACK before CLOSED so a restart can finish the same handoff.
    return next.phase === "GRAFT_BACK" ? this.close(questId, next.goal) : next;
  }

  async receiveReturns(accept: (capsule: ExternalCapsule) => Promise<void>): Promise<void> {
    if (!this.bus) return;
    const self = this.meshId();
    for (const quest of this.bus.listQuests()) {
      if (quest.phase !== "CLOSED" || quest.heraldMeshId !== self || quest.executorMeshId === self
        || !quest.commit || quest.commit.meshId !== quest.executorMeshId
        || !Array.isArray(quest.graftBack?.hashes) || quest.graftBack.receivedAt) continue;
      const hashes = quest.graftBack.hashes;
      for (const hash of new Set(hashes.slice(0, MAX_RETURN_SKILLS))) {
        if (typeof hash !== "string" || !/^[a-f0-9]{32}$/.test(hash)) continue;
        const capsule = checkedReturn(hash, this.bus.readCapsule(hash));
        if (capsule) await accept(capsule);
      }
      this.updateQuest(quest.id, (current) => {
        if (current.phase !== "CLOSED" || current.heraldMeshId !== self || !current.graftBack
          || current.graftBack.receivedAt || current.executorMeshId !== quest.executorMeshId
          || JSON.stringify(current.graftBack.hashes) !== JSON.stringify(hashes)) return current;
        return { ...current, graftBack: { hashes, receivedAt: new Date(this.now()).toISOString() } };
      });
    }
  }

  private acceptsRemote(quest: MeshQuest): boolean {
    return this.executeFrom.has(quest.heraldMeshId) && quest.heraldMeshId !== this.meshId()
      && typeof quest.goal === "string" && Boolean(quest.goal.trim()) && quest.goal.length <= 16_000
      && Number.isFinite(quest.budgetMs) && quest.budgetMs >= 1_000 && quest.budgetMs <= 120_000
      && this.peers().some((card) => card.meshId === quest.heraldMeshId);
  }

  /** One durable claim. Never replay a possibly side-effecting turn after a crash. */
  claimRemote(): MeshAssignment | null {
    if (!this.bus || !this.executeFrom.size) return null;
    const self = this.meshId();
    for (const row of this.bus.listQuests()) {
      if (row.phase !== "ARENA" || row.executorMeshId !== self || row.claimId) continue;
      const claimId = crypto.randomUUID();
      const quest = this.updateQuest(row.id, (current) => {
        if (current.phase !== "ARENA" || current.executorMeshId !== self || current.claimId
          || !remoteExecutor(current) || !this.acceptsRemote(current)) return current;
        const start = Date.parse(current.electedAt ?? "");
        if (!Number.isFinite(start) || start > this.now() || arenaExpired(current, this.now())) return current;
        return { ...current, claimId };
      });
      if (quest.claimId === claimId) {
        return { questId: quest.id, goal: quest.goal, claimId, deadline: Date.parse(quest.electedAt!) + quest.budgetMs };
      }
    }
    return null;
  }

  assignmentView(job: MeshAssignment, goal: string): MeshSolveView {
    const quest = this.requireQuest(job.questId);
    if (quest.claimId !== job.claimId || quest.goal !== goal || job.goal !== goal
      || quest.executorMeshId !== this.meshId() || quest.phase !== "ARENA" || !remoteExecutor(quest)
      || !this.acceptsRemote(quest) || arenaExpired(quest, this.now()) || this.now() >= job.deadline) {
      throw new Error("mesh · invalid assignment");
    }
    return { ...this.solveView(goal, quest), role: "executor", claimId: job.claimId };
  }

  endRemote(job: MeshAssignment): MeshQuest {
    return this.updateQuest(job.questId, (quest) => {
      if (quest.claimId !== job.claimId || quest.goal !== job.goal || quest.executorMeshId !== this.meshId()
        || quest.phase !== "ARENA") return quest;
      return applyQuestEvent(quest, {
        type: "abort", reason: "remote turn did not produce a verified result", at: new Date(this.now()).toISOString(),
      });
    });
  }

  async waitForRemote(view: MeshSolveView, goal: string, signal?: AbortSignal): Promise<string | null> {
    if (!view.awaitRemote || !view.questId) return null;
    const id = view.questId;
    const self = this.meshId();
    const until = Date.now() + 120_000;
    for (;;) {
      const q = this.requireQuest(id);
      if (q.heraldMeshId !== self || q.goal !== goal || q.executorMeshId !== view.executorMeshId) return null;
      if (q.phase === "CLOSED") return q.commit?.meshId === q.executorMeshId ? q.commit.text : null;
      if (q.phase === "ABORT") return null;
      if (signal?.aborted || arenaExpired(q, this.now()) || Date.now() >= until) {
        this.updateQuest(id, (current) => {
          if (current.phase !== "ARENA" || current.heraldMeshId !== self || current.goal !== goal) return current;
          return applyQuestEvent(current, {
            type: "abort", reason: signal?.aborted ? "herald cancelled" : "arena timeout", at: new Date(this.now()).toISOString(),
          });
        });
        return null;
      }
      await sleep(200);
    }
  }

  viewFor(goal: string): MeshSolveView {
    return this.solveView(goal, this.activeQuest(goal));
  }

  private solveView(goal: string, quest: MeshQuest | null): MeshSolveView {
    if (!this.bus) return { enabled: false, role: "none", digest: "", commons: "" };
    const commons = formatCommonsHint(this.bus.listCommons(), goal);
    if (!quest) return { enabled: true, role: "none", digest: "", commons };
    const role = quest.goal === goal && (quest.phase === "SOLO" || (quest.phase === "ARENA" && !arenaExpired(quest, this.now())))
      ? roleOnQuest(quest, this.meshId())
      : "none";
    const digest = quest.phase === "ARENA" || quest.phase === "COMMIT"
      ? formatArenaDigest(digestArena(quest.id, this.bus.readArena(quest.id)))
      : "";
    return {
      enabled: true,
      role: role === "executor" && remoteExecutor(quest) ? "none" : role,
      awaitRemote: quest.heraldMeshId === this.meshId() && remoteExecutor(quest),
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
      if ((quest.phase === "COMMIT" || quest.phase === "GRAFT_BACK") && quest.executorMeshId === this.meshId()) {
        this.close(quest.id);
        continue;
      }
      if ((quest.phase === "OPEN" || quest.phase === "BIDDING") && biddingExpired(quest, now)) {
        if (quest.heraldMeshId === this.meshId()) this.elect(quest.id);
        continue;
      }
      if (quest.phase === "BIDDING" && !quest.bids.some((b) => b.meshId === this.meshId())) {
        this.submitBid(quest.id, body, true);
        quest = this.requireQuest(quest.id);
      }
      if (arenaExpired(quest, now)) {
        if (quest.heraldMeshId !== this.meshId()) continue;
        this.updateQuest(quest.id, (current) => {
          if (current.heraldMeshId !== this.meshId() || !arenaExpired(current, now)) return current;
          return applyQuestEvent(current, {
            type: "abort",
            reason: "arena timeout",
            at: new Date(now).toISOString(),
          });
        });
        continue;
      }
      if (quest.phase === "ARENA" && roleOnQuest(quest, this.meshId()) === "advisor") {
        try {
          this.contribute(quest, body);
        } catch (err) {
          // Another home may have committed or aborted between listing and posting.
          if (this.requireQuest(quest.id).phase === "ARENA") throw err;
        }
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
    let quest = this.bus.withQuestLock(`goal_${contentHash(goal)}`, () =>
      this.activeQuest(goal) ?? (this.peers().length ? this.openQuest(goal, body.taskClass || goal) : null));
    if (!quest) return this.solveView(goal, null);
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
    return this.solveView(goal, this.requireQuest(quest.id));
  }

  activeQuest(goal?: string): MeshQuest | null {
    if (!this.bus) return null;
    const open = this.bus.listQuests()
      .filter((q) => q.phase !== "CLOSED" && q.phase !== "ABORT")
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
    if (goal !== undefined) return open.find((q) => q.goal === goal) ?? null;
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

  private updateQuest(id: string, apply: (quest: MeshQuest) => MeshQuest): MeshQuest {
    const bus = this.bus;
    if (!bus) throw new Error("mesh · disabled");
    return bus.withQuestLock(id, () => {
      const current = this.requireQuest(id);
      const next = apply(current);
      if (next !== current) {
        bus.writeQuest(next);
        // Persist the authoritative transition first. An executor tick can repair
        // the log and close if the append or the subsequent close fails.
        if (next.phase === "COMMIT" && next.commit) {
          this.appendArena(id, next.commit.meshId, "COMMIT", next.commit.text);
        }
      }
      return next;
    });
  }

  private requireQuest(id: string): MeshQuest {
    const quest = this.bus?.readQuest(id);
    if (!quest || quest.id !== id) throw new Error(`mesh · quest not found: ${id}`);
    return quest;
  }
}

function remoteExecutor(quest: MeshQuest): boolean {
  return quest.executorMeshId !== quest.heraldMeshId && quest.bids.some((bid) =>
    bid.meshId === quest.executorMeshId && bid.mode === "execute" && bid.remote === true);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

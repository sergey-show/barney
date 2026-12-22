import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { Agent } from "../domain/agent/Agent.ts";
import { GuardPolicy } from "../domain/guard/GuardPolicy.ts";
import { MemoryNote } from "../domain/memory/MemoryNote.ts";
import type { Run } from "../domain/run/Run.ts";
import { event } from "../domain/shared/DomainEvent.ts";
import { formatBoard, parseBoard } from "../application/psyche/board.ts";
import { appendExistence, formatExistence, parseExistence } from "../application/psyche/existence.ts";
import { nextIdleWork, studyQuery } from "../application/psyche/idleTick.ts";
import {
  applyInnerThinkBoard,
  innerThinkLocalFallback,
  innerThinkSystemPrompt,
  innerThinkUserPrompt,
  parseInnerThink,
  parseInnerThinkDirectives,
} from "../application/psyche/innerThink.ts";
import {
  agendaMemoryKey,
  formatAgenda,
  gapsFromBacklogRows,
  gapsFromFailEpisodes,
  markAgenda,
  mergeAgenda,
  nextPending,
  parseAgenda,
  proposeAgendaItem,
  type AgendaItem,
} from "../application/autonomy/agenda.ts";
import { DrillProof } from "../application/autonomy/DrillProof.ts";
import { AutonomyScheduler } from "../application/autonomy/AutonomyScheduler.ts";
import {
  buildAdversarialTriggers,
  judgeFuzzOutcome,
  applyFuzzVerdict,
  FUZZ_COOLDOWN_MS,
} from "../application/autonomy/adversarialFuzz.ts";
import {
  admitGraft,
  graftProvenanceNote,
  type ExternalCapsule,
} from "../application/autonomy/capsuleGraft.ts";
import {
  buildDomainSubBodies,
  formatDomainSubBodiesHint,
  gapsFromDomainSubBodies,
} from "../application/autonomy/domainSubBodies.ts";
import { MeshRuntime, type MeshLocalBody } from "../application/mesh/MeshRuntime.ts";
import type { MeshAssignment, MeshSolveView } from "../application/mesh/types.ts";
import { MAX_RETURN_SKILLS, returnCapsule } from "../application/mesh/graftBack.ts";
import { loadMcpConfig, listRemoteMcpUrls, mcpExposureMap } from "../application/mcp/mcpConfig.ts";
import { CompositeOracle } from "../infrastructure/oracle/CompositeOracle.ts";
import type { OraclePort } from "../application/ports.ts";
import {
  consolidateLearnedBlocks,
  consolidateRuleLines,
  needsLearnedConsolidation,
} from "../application/context/consolidateLearned.ts";
import {
  buildCapabilityMap,
  capabilityMapKey,
  formatCapabilityMap,
} from "../application/context/capabilityMap.ts";
import { pulseFromEpisodes } from "../application/experience/experiencePulse.ts";
import {
  parseTransferStats,
  transferMemoryKey,
} from "../application/context/transferLedger.ts";
import {
  emptyLedger,
  formatSelfLedger,
  parseSelfLedger,
  projectSamost,
  pruneSelfLedger,
  selfLedgerKey,
  syncFromCapability,
  upsertShadow,
} from "../application/psyche/individuation.ts";
import {
  cancelWakesForRun,
  dueWakes,
  formatWakes,
  markWakeFired,
  parseWakes,
  wakeMemoryKey,
  wakePrompt,
  type WakeItem,
} from "../application/autonomy/wake.ts";
import { parseBacklog } from "../application/context/failureClass.ts";
import {
  needsPlasticSleep,
  planPlasticSleep,
  planSynapseSleep,
  parseSynapse,
  formatSynapse,
  synapseKey,
} from "../application/plasticity/plasticity.ts";
import { parseSkillBody, skillBodyKey } from "../application/context/bodyStability.ts";
import {
  buildPsycheEvolution,
  parseFrustrationFromMarkers,
  parseFrustrationFromTranscript,
} from "../application/psyche/evolution.ts";
import {
  applyDreamHeuristics,
  compressShadowLocally,
  compressSoftOracleRules,
  dreamSystemPrompt,
  dreamUserPrompt,
  mergeFailureRules,
  parseDreamHeuristics,
  protectOracleHeuristics,
} from "../application/psyche/dream.ts";
import { slugKey } from "../domain/memory/MemoryNote.ts";
import {
  DESIGN_GOAL,
  DESIGN_MARKER,
  DESIGN_PROMPT,
  IMMUNE_CONSTITUTION,
  isDesignGoal,
  isDesignSealed,
  isPersonaConstitution,
} from "../application/psyche/design.ts";
import { boardKey, designKey, existenceKey, samostKey } from "../application/psyche/keys.ts";
import { isRecapLesson, pickRules } from "../application/context/lessonRule.ts";
import { absorbIntoSamost, formatSamost, parseSamost, seedSamost } from "../application/psyche/samost.ts";
import { seedStarterSkills } from "../application/skills/starterSkills.ts";
import { DriveSolve } from "../application/usecases/DriveSolve.ts";
import { EnsureDefaultAgent } from "../application/usecases/EnsureDefaultAgent.ts";
import { FormAgentFromRun } from "../application/usecases/FormAgentFromRun.ts";
import { StartRun } from "../application/usecases/StartRun.ts";
import { BusyError, SessionService } from "../application/services/SessionService.ts";
import type { TeamAgentView } from "../application/ports.ts";
import { InMemoryEventBus } from "../infrastructure/events/InMemoryEventBus.ts";
import { GitWorktree } from "../infrastructure/git/GitWorktree.ts";
import { HomeRepo } from "../infrastructure/git/HomeRepo.ts";
import { MemoryVault } from "../infrastructure/guard/MemoryVault.ts";
import { RegexSecretScanner } from "../infrastructure/guard/RegexSecretScanner.ts";
import { LlmProvider } from "../domain/provider/LlmProvider.ts";
import { lanesFromBindings } from "../domain/provider/lanes.ts";
import { ROLES } from "../domain/provider/Role.ts";
import { listRemoteModels, RoleRouter, seedBuiltinProviders, seedUnifiedRoleBindings } from "../infrastructure/llm/RoleRouter.ts";
import type { McpPort } from "../application/ports.ts";
import { SqliteAgentRepository } from "../infrastructure/persistence/SqliteAgentRepository.ts";
import { SqliteEpisodeRepository } from "../infrastructure/persistence/SqliteEpisodeRepository.ts";
import { SqliteExperienceGraph } from "../infrastructure/persistence/SqliteExperienceGraph.ts";
import { SqliteMemoryRepository } from "../infrastructure/persistence/SqliteMemoryRepository.ts";
import { memoryShelf } from "../domain/memory/experienceGraph.ts";
import { SqliteProviderCatalog } from "../infrastructure/persistence/SqliteProviderCatalog.ts";
import { SqliteRunRepository } from "../infrastructure/persistence/SqliteRunRepository.ts";
import { openStore } from "../infrastructure/persistence/SqliteStore.ts";
import { ProcessTable } from "../infrastructure/process/ProcessTable.ts";
import { Context7FirstResearch } from "../infrastructure/research/Context7FirstResearch.ts";
import { CompositeResearch, DuckDuckGoSearch } from "../infrastructure/research/webSearch.ts";
import { PlaywrightBrowser } from "../infrastructure/browser/PlaywrightBrowser.ts";
import { FsPluginStore, defaultCompatDirs, mcpView } from "../infrastructure/plugins/FsPluginStore.ts";
import { FsProviderStore } from "../infrastructure/spi/FsProviderStore.ts";
import { CompositeVerifyPort } from "../application/spi/CompositeVerifyPort.ts";
import { CompositeDiagnosePort } from "../application/spi/CompositeDiagnosePort.ts";
import { ChildRunRegistry, mergeAbortSignals, type ChildRunView } from "../application/session/ChildRunRegistry.ts";
import { thawPlanTags, planIsFrozen } from "../application/autonomy/planFreeze.ts";
import { McpRuntime } from "../infrastructure/mcp/McpRuntime.ts";
import { NodeWorkspace } from "../infrastructure/workspace/NodeWorkspace.ts";
import { createDefaultToolRegistry } from "../application/tools/ToolRegistry.ts";
import {
  autoApproveOutside,
  pathAllowedByGrants,
  permissionGrantedMessage,
  permissionPrefix,
} from "../domain/guard/outsideAccess.ts";

export class Kernel {
  readonly home: string;
  readonly events: InMemoryEventBus;
  readonly scanner: RegexSecretScanner;
  private readonly vault: MemoryVault;
  readonly processes: ProcessTable;
  readonly agents: SqliteAgentRepository;
  readonly runs: SqliteRunRepository;
  readonly episodes: SqliteEpisodeRepository;
  readonly memories: SqliteMemoryRepository;
  readonly experience: SqliteExperienceGraph;
  readonly providers: SqliteProviderCatalog;
  readonly plugins: FsPluginStore;
  readonly skills: FsPluginStore;
  /** Body SPI providers (~/.barney/providers) — not LLM catalog. */
  readonly spiProviders: FsProviderStore;
  readonly verifyPort: CompositeVerifyPort;
  readonly diagnosePort: CompositeDiagnosePort;
  readonly oracle: OraclePort;
  readonly mcp: McpPort;
  readonly mcpRuntime: McpRuntime;
  readonly browser: PlaywrightBrowser;
  readonly homeRepo: HomeRepo;
  private readonly llm: RoleRouter;
  private readonly startRun: StartRun;
  private readonly driveSolve: DriveSolve;
  private readonly sessionService: SessionService;
  private readonly formAgent: FormAgentFromRun;
  private readonly ensureAgent: EnsureDefaultAgent;
  private seeded = false;
  private recovered = false;
  private readonly autonomy = new AutonomyScheduler();
  private readonly activeDrills = new Map<string, DrillProof>();
  private deliveringWakes = false;
  private readonly research = new CompositeResearch(new Context7FirstResearch(), new DuckDuckGoSearch());
  /** Session grants for fs_* paths outside the worktree (prefix → allowed). */
  private readonly outsideGrants = new Map<string, Set<string>>();
  /** Session grants for secret-file reads (.env, keys). */
  private readonly secretGrants = new Map<string, Set<string>>();
  /** Live session sandbox policy. Default off; operator toggles in-session. */
  private readonly sessionSandbox = new Map<string, { enabled: boolean; egress: string[] }>();
  readonly children: ChildRunRegistry;
  /** Per-agent adversarial-fuzz cooldown state: agentId → (skillName → lastFuzzedMs). */
  private readonly fuzzState = new Map<string, Map<string, number>>();
  readonly mesh: MeshRuntime;
  private meshWorkerBusy = false;
  private receivingReturns?: Promise<void>;
  private remoteRunId?: string;

  constructor(home = join(homedir(), ".barney")) {
    this.home = home;
    this.mesh = new MeshRuntime({ home });
    const db = openStore(join(home, "barney.sqlite"));
    this.events = new InMemoryEventBus();
    this.agents = new SqliteAgentRepository(db);
    this.runs = new SqliteRunRepository(db, this.agents);
    this.episodes = new SqliteEpisodeRepository(db);
    this.memories = new SqliteMemoryRepository(db);
    this.experience = new SqliteExperienceGraph(db);
    this.providers = new SqliteProviderCatalog(db);
    this.processes = new ProcessTable();
    this.processes.onSettled(() => {
      void this.deliverWakes().catch((err) => console.error("wake deliver", err));
    });
    this.vault = new MemoryVault();
    this.scanner = new RegexSecretScanner(new GuardPolicy(), this.vault);
    this.plugins = new FsPluginStore(join(home, "plugins"), {
      skills: join(home, "skills"),
      mcp: join(home, "mcp"),
      extra: defaultCompatDirs(),
    });
    this.skills = this.plugins;
    this.spiProviders = new FsProviderStore(join(home, "providers"));
    this.verifyPort = new CompositeVerifyPort(this.spiProviders);
    this.mcp = mcpView(this.plugins);
    this.mcpRuntime = new McpRuntime();
    this.browser = new PlaywrightBrowser();
    this.diagnosePort = new CompositeDiagnosePort(this.spiProviders);
    this.children = new ChildRunRegistry();
    this.homeRepo = new HomeRepo(home);
    const worktrees = new GitWorktree(home);
    this.llm = new RoleRouter(this.providers);
    this.startRun = new StartRun(this.agents, this.runs, worktrees, this.events);
    this.oracle = new CompositeOracle();
    this.driveSolve = new DriveSolve(
      this.agents,
      this.runs,
      this.episodes,
      this.llm,
      this.research,
      this.events,
      (root, runId) => this.workspaceFor(root, runId),
      this.skills,
      this.browser,
      this.memories,
      this.experience,
      this.mcp,
      {
        list: () => this.listTeam(),
        spawn: (input) => this.spawnSpecialist(input),
        delegate: (input) => this.delegateTask(input),
      },
      this.homeRepo,
      this.processes,
      this.mcpRuntime,
      this.spiProviders,
      this.verifyPort,
      this.oracle,
      process.env.BARNEY_SPI_AFFECTS_OUTCOME === "1",
      createDefaultToolRegistry(),
      this.mesh.enabled() ? {
        prepare: (goal, agentId, taskClass) => this.prepareMeshSolve(goal, agentId, taskClass),
        assigned: (job, goal) => this.mesh.assignmentView(job, goal),
        waitForRemote: async (view, goal, signal) => {
          const reply = await this.mesh.waitForRemote(view, goal, signal);
          if (reply) {
            try {
              await this.receiveMeshReturns();
            } catch (err) {
              console.error("mesh receive", err);
            }
          }
          return reply;
        },
        ingestOffers: (questId, agentId, taskClass) => this.ingestMeshOffers(questId, agentId, taskClass),
        finishVerified: (view, goal, text, reused) => this.finishMeshSolve(view, goal, text, reused),
        publishAdmitted: (kind, title, body) => {
          this.mesh.publishCommons({ kind, admittedLocally: true, title, body });
        },
      } : undefined,
      this.diagnosePort,
      (runId) => this.sandboxFor(runId),
    );
    this.sessionService = new SessionService(
      () => this.boot(),
      this.startRun,
      this.driveSolve,
      this.runs,
      this.agents,
      this.memories,
      this.browser,
      this.processes,
      this.events,
      (text) => this.mask(text),
    );
    this.formAgent = new FormAgentFromRun(this.agents, this.runs, this.events);
    this.ensureAgent = new EnsureDefaultAgent(this.agents);
    if (this.mesh.enabled()) {
      const timer = setInterval(() => {
        void this.meshTick();
      }, 2_000);
      timer.unref?.();
    }
  }

  async boot(): Promise<Agent> {
    if (!this.seeded) {
      await seedBuiltinProviders(this.providers);
      this.seeded = true;
    }
    if (!this.recovered) {
      this.recovered = true;
      await this.sessionService.recoverInterrupted();
    }
    const agent = await this.ensureAgent.execute();
    await this.homeRepo.ensure();
    const seededSkills = seedStarterSkills(this.plugins);
    const designed = await this.memories.get(designKey(agent.id.value));
    if (!isDesignSealed(designed?.body) && isPersonaConstitution(agent.constitution)) {
      agent.constitution = IMMUNE_CONSTITUTION;
      await this.agents.save(agent);
    }
    const existing = await this.memories.get(samostKey(agent.id.value));
    if (!existing) {
      await this.memories.save(new MemoryNote({
        key: samostKey(agent.id.value),
        title: "Self",
        body: formatSamost(seedSamost()),
        tags: ["samost", "psyche"],
        sourceAgentId: agent.id.value,
      }));
    }
    const becomeMsg = !existing
      ? "barney: seed samost"
      : seededSkills.length
        ? "barney: seed starter skills"
        : "barney: boot";
    await this.become(agent.id.value, becomeMsg);
    if (!isDesignSealed(designed?.body)) {
      await this.postDesignSession(agent.id.value);
    }
    await this.bootMcpFromConfig();
    return agent;
  }

  private async bootMcpFromConfig(): Promise<void> {
    const remotes = listRemoteMcpUrls(this.home);
    if (remotes.length) {
      await this.memories.save(new MemoryNote({
        key: "mcp/remote-pending",
        title: "MCP remote URLs (SSE not auto-started yet)",
        body: remotes.map((r) => `${r.name}: ${r.url}`).join("\n"),
        tags: ["mcp", "config"],
      }));
    }
    for (const server of loadMcpConfig(this.home)) {
      try {
        await this.mcpRuntime.start(server, this.home);
      } catch (err) {
        await this.memories.save(new MemoryNote({
          key: `mcp/boot-fail/${server.name}`,
          title: `MCP boot failed: ${server.name}`,
          body: err instanceof Error ? err.message : String(err),
          tags: ["mcp", "config", "error"],
        }));
      }
    }
    this.driveSolve.refreshMcpRegistry(mcpExposureMap(this.home));
  }

  async tick(): Promise<string | null> {
    await this.deliverWakes();
    await this.meshTick();
    if (this.sessionService.isBusy()) return null;
    if (!this.autonomy.tryBeginIdle()) return null;
    const agent = await this.boot();
    const runs = await this.runs.list();
    const open = runs
      .filter((run) => run.status !== "done" && run.status !== "failed")
      .sort((a, b) => (b.transcript.at(-1)?.at ?? "").localeCompare(a.transcript.at(-1)?.at ?? ""))[0];
    const samostNote = await this.memories.get(samostKey(agent.id.value));
    const samost = samostNote ? parseSamost(samostNote.body) : seedSamost();
    const existence = parseExistence(open ? (await this.memories.get(existenceKey(open.id.value)))?.body ?? "" : "");
    const board = parseBoard(open ? (await this.memories.get(boardKey(open.id.value)))?.body ?? "" : "");
    const recent = await this.memories.recent(40);
    const rules = pickRules(recent, agent.taskClass);
    const studied = recent.filter((note) => note.tags.includes("study")).map((note) => `${note.title} ${note.body}`);
    const fails = (await this.episodes.findRecent(12)).filter((episode) => episode.outcome === "fail");
    const lastUserAt = runs
      .flatMap((run) => run.transcript.filter((item) => item.kind === "user"))
      .map((item) => Date.parse(item.at))
      .filter((ms) => Number.isFinite(ms))
      .sort((a, b) => b - a)[0];
    const agenda = await this.refreshAgenda(agent.id.value, fails, recent);
    await this.writeExperiencePulse(agent.id.value);
    const pending = nextPending(agenda);
    const operatorBusy = Boolean(
      open
      && !isDesignGoal(open.goal)
      && !/^Autonomy drill\b/i.test(open.goal),
    );
    const wakeItems = parseWakes((await this.memories.get(wakeMemoryKey(agent.id.value)))?.body ?? "");
    const waitingOnWake = Boolean(
      open
      && wakeItems.some((item) => item.status === "armed" && item.runId === open.id.value),
    );
    const skillNotes = recent.filter((note) => note.tags.includes("body") && note.tags.includes("skill"));
    const skillRecs = skillNotes.map((note) => {
      const name = note.key.replace(/^body\/skill\//, "") || note.title;
      return parseSkillBody(note.body, name);
    });
    const work = nextIdleWork({
      samostPresent: Boolean(samostNote),
      samost,
      existence,
      board,
      rules,
      idleMs: lastUserAt ? Date.now() - lastUserAt : 0,
      failHints: fails.map((episode) => episode.nextHint || episode.goal),
      studied,
      studyCooldownMs: this.autonomy.cooldownMs("study"),
      selfRunCooldownMs: this.autonomy.cooldownMs("self_run"),
      plasticSleepCooldownMs: this.autonomy.cooldownMs("plastic_sleep"),
      innerThinkCooldownMs: this.autonomy.cooldownMs("inner_think"),
      needsPlasticSleep: needsPlasticSleep(skillRecs),
      waitingOnWake,
      pendingSelfRun: !operatorBusy && pending
        ? { agendaId: pending.id, goal: pending.goal, failClass: pending.failClass }
        : null,
      frozenSkills: skillRecs.filter((rec) => rec.status === "frozen"),
      fuzzLastAt: this.fuzzLastAt(agent.id.value),
      fuzzCooldownMs: FUZZ_COOLDOWN_MS,
    });
    if (work.item === "none") return null;
    const designed = await this.memories.get(designKey(agent.id.value));
    if (
      (work.item === "study" || work.item === "self_run" || work.item === "inner_think")
      && !isDesignSealed(designed?.body)
    ) {
      return null;
    }    if (work.item === "seed_samost") {
      await this.memories.save(new MemoryNote({
        key: samostKey(agent.id.value),
        title: "Self",
        body: formatSamost(seedSamost()),
        tags: ["samost", "psyche"],
        sourceAgentId: agent.id.value,
      }));
    } else if (work.item === "absorb_shadow") {
      if (isRecapLesson(work.rule)) return work.item;
      await this.memories.save(new MemoryNote({
        key: samostKey(agent.id.value),
        title: "Self",
        body: formatSamost(absorbIntoSamost(samost, work.rule, "shadow")),
        tags: ["samost", "psyche"],
        sourceAgentId: agent.id.value,
      }));
    } else if (work.item === "dream") {
      const heuristics = await this.dreamCompress(samost.shadow, rules);
      if (heuristics.length) {
        await this.memories.save(new MemoryNote({
          key: samostKey(agent.id.value),
          title: "Self",
          body: formatSamost(applyDreamHeuristics(samost, heuristics)),
          tags: ["samost", "psyche", "dream"],
          sourceAgentId: agent.id.value,
        }));
      }
      // Body consolidation only: # Learned appendages + rule lines — never immune base.
      if (needsLearnedConsolidation(agent.constitution)) {
        const learned = consolidateLearnedBlocks(agent.constitution);
        if (learned.changed) {
          agent.replaceConstitution(learned.constitution);
          await this.agents.save(agent);
          await this.memories.save(new MemoryNote({
            key: slugKey(`plasticity/learned/${new Date().toISOString().slice(0, 13)}`),
            title: "Learned consolidation",
            body: `learned ${learned.before}→${learned.after}`,
            tags: ["plasticity", "learned", "consolidate"],
            sourceAgentId: agent.id.value,
          }));
        }
      }
      const ruleConsol = consolidateRuleLines(rules);
      if (ruleConsol.changed && ruleConsol.lines.length) {
        await this.memories.save(new MemoryNote({
          key: slugKey(`plasticity/rules/${new Date().toISOString().slice(0, 13)}`),
          title: "Rules consolidation",
          body: ruleConsol.lines.join("\n"),
          tags: ["plasticity", "rules", "consolidate"],
          sourceAgentId: agent.id.value,
        }));
      }
    } else if (work.item === "board_to_existence" && open) {
      const next = appendExistence(existence, { kind: "idle", text: work.text });
      await this.memories.save(new MemoryNote({
        key: existenceKey(open.id.value),
        title: "Existence",
        body: formatExistence(next),
        tags: ["existence", "psyche"],
        sourceRunId: open.id.value,
        sourceAgentId: agent.id.value,
      }));
    } else if (work.item === "study") {
      this.autonomy.mark("study");
      const raw = await this.research.search(studyQuery(work.topic));
      const body = raw.replace(/\s+/g, " ").trim().slice(0, 1600);
      await this.memories.save(new MemoryNote({
        key: slugKey(`study/${work.topic}`),
        title: `Study: ${work.topic.slice(0, 80)}`,
        body: body || work.topic,
        tags: ["study", "experience", agent.taskClass],
        sourceAgentId: agent.id.value,
        sourceRunId: open?.id.value ?? "",
      }));
      if (open) {
        await this.memories.save(new MemoryNote({
          key: existenceKey(open.id.value),
          title: "Existence",
          body: formatExistence(appendExistence(existence, { kind: "idle", text: `studied: ${work.topic.slice(0, 140)}` })),
          tags: ["existence", "psyche"],
          sourceRunId: open.id.value,
          sourceAgentId: agent.id.value,
        }));
      }
    } else if (work.item === "self_run") {
      await this.runAutonomyDrill(agent.id.value, work.agendaId, work.goal, work.failClass);
    } else if (work.item === "inner_think") {
      await this.runInnerThink({
        agentId: agent.id.value,
        runId: open?.id.value,
        reason: work.reason,
        samost,
        board,
        existence,
        failHints: fails.map((episode) => episode.nextHint || episode.goal),
        wakeReasons: wakeItems
          .filter((item) => item.status === "armed")
          .map((item) => `${item.kind}: ${item.reason}`)
          .slice(0, 4),
      });
    } else if (work.item === "plastic_sleep") {
      await this.runPlasticSleep(agent.id.value, skillRecs, recent);
    } else if (work.item === "adversarial_fuzz") {
      await this.runAdversarialFuzz(agent.id.value, work.skillName, skillRecs);
    }
    if (
      work.item === "seed_samost"
      || work.item === "absorb_shadow"
      || work.item === "dream"
      || work.item === "study"
      || work.item === "self_run"
      || work.item === "plastic_sleep"
      || work.item === "inner_think"
      || work.item === "adversarial_fuzz"
    ) {
      await this.become(agent.id.value, `become: idle ${work.item}`);
    }
    this.events.publish([event("psyche.tick", { item: work.item })]);
    return work.item;
  }

  /** Deliver due wakes; may resume at most one free session per call. */
  async deliverWakes(): Promise<string | null> {
    if (this.deliveringWakes) return null;
    this.deliveringWakes = true;
    try {
      return await this.deliverNextWake();
    } finally {
      this.deliveringWakes = false;
    }
  }

  private async deliverNextWake(): Promise<string | null> {
    const agent = (await this.agents.list())[0];
    if (!agent) return null;
    const key = wakeMemoryKey(agent.id.value);
    const load = async () => parseWakes((await this.memories.get(key))?.body ?? "");
    const save = (items: WakeItem[]) => this.memories.save(new MemoryNote({
      key,
      title: "Wakes",
      body: formatWakes(items),
      tags: ["wake", "autonomy"],
      sourceAgentId: agent.id.value,
    }));
    const items = await load();
    if (!items.some((item) => item.status === "armed")) return null;

    const processStatus = new Map<string, string>();
    const processLogs = new Map<string, string>();
    for (const item of items) {
      if (item.status !== "armed" || !item.processId || processStatus.has(item.processId)) continue;
      const proc = await this.processes.get(item.processId);
      processStatus.set(item.processId, proc?.status ?? "missing");
      processLogs.set(item.processId, await this.processes.logs(item.processId));
    }

    const due = dueWakes(items, Date.now(), processStatus, processLogs);
    if (!due.length) return null;

    let candidate: WakeItem | undefined;
    const closed = new Set<string>();
    const matched = new Set<string>();
    for (const wake of due) {
      const run = await this.runs.get(wake.runId);
      if (!run || run.status === "done" || run.status === "parked" || run.status === "failed") {
        closed.add(wake.runId);
        continue;
      }
      if (wake.kind === "process_log" && !wake.matchedAt) matched.add(wake.id);
      if (run.status === "ready") candidate ??= wake;
    }
    if (closed.size || matched.size) {
      let current = await load();
      for (const runId of closed) current = cancelWakesForRun(current, runId);
      const matchedAt = new Date().toISOString();
      await save(current.map((item) => matched.has(item.id) && item.status === "armed"
        ? { ...item, matchedAt } : item));
    }
    if (!candidate || this.sessionService.isBusy()) return null;
    const wake = candidate;
    const extra = wake.processId ? `Process status: ${processStatus.get(wake.processId) ?? "unknown"}` : "";
    try {
      await this.sessionService.prompt(wake.runId, wakePrompt(wake, extra), {
        whenBusy: "reject",
        claimWake: async () => {
          const run = await this.runs.get(wake.runId);
          const current = await load();
          if (run?.status !== "ready" || !current.some((item) => item.id === wake.id && item.status === "armed")) {
            throw new BusyError(wake.runId, "wake no longer available");
          }
          await save(markWakeFired(current, wake.id));
          run.append("system", `Wake fired: ${wake.id} (${wake.kind}) — ${wake.reason}${extra ? `\n${extra}` : ""}`);
          await this.runs.save(run);
          this.events.publish([event("wake.fired", { wakeId: wake.id, runId: wake.runId, kind: wake.kind })]);
        },
      });
      return wake.id;
    } catch (err) {
      if (!(err instanceof BusyError)) console.error("wake resume", err);
      return null;
    }
  }

  private async writeExperiencePulse(agentId: string): Promise<void> {
    const episodes = await this.episodes.findRecent(20);
    const transferNote = await this.memories.get(transferMemoryKey(agentId));
    const transfer = transferNote ? parseTransferStats(transferNote.body) : null;
    const pulse = pulseFromEpisodes(episodes, transfer);
    const key = `metrics/experience/${agentId}`;
    const prev = await this.memories.get(key);
    if (prev?.body === pulse.line) return;
    await this.memories.save(new MemoryNote({
      key,
      title: "Experience pulse",
      body: pulse.line,
      tags: ["metrics", "experience", "pulse"],
      sourceAgentId: agentId,
    }));
  }

  private async refreshAgenda(
    agentId: string,
    fails: Array<{ failureMode?: string | null; nextHint?: string | null; outcome: string; markers?: string[] }>,
    recent: MemoryNote[],
  ): Promise<AgendaItem[]> {
    const key = agendaMemoryKey(agentId);
    const existing = parseAgenda((await this.memories.get(key))?.body ?? "");
    const backlogRows = recent
      .filter((note) => note.tags.includes("backlog"))
      .map((note) => {
        const row = parseBacklog(note.body);
        return row ? { klass: row.klass, count: row.count, hint: note.title } : null;
      })
      .filter((row): row is { klass: string; count: number; hint: string } => Boolean(row));
    const backlogGaps = gapsFromBacklogRows(backlogRows);
    const episodeGaps = gapsFromFailEpisodes(fails);
    const skillNotes = recent.filter((note) => note.tags.includes("body") && note.tags.includes("skill"));
    const skillRecs = skillNotes.map((note) => {
      const name = note.key.replace(/^body\/skill\//, "") || note.title;
      return parseSkillBody(note.body, name);
    });
    const capMap = buildCapabilityMap({
      skills: skillRecs,
      failClasses: backlogRows.map((row) => ({ klass: row.klass, count: row.count, hint: row.hint })),
    });
    await this.memories.save(new MemoryNote({
      key: capabilityMapKey(agentId),
      title: "Capability map",
      body: formatCapabilityMap(capMap),
      tags: ["capability", "self-model", "autonomy"],
      sourceAgentId: agentId,
    }));
    // Autonomy closure: agenda only from repeated backlog / PE episode gaps (not capability/inner).
    const proposed = [...backlogGaps, ...episodeGaps].map((gap) => proposeAgendaItem(gap));
    const merged = mergeAgenda(existing, proposed);
    if (JSON.stringify(merged) !== JSON.stringify(existing)) {
      await this.memories.save(new MemoryNote({
        key,
        title: "Autonomy agenda",
        body: formatAgenda(merged),
        tags: ["agenda", "autonomy"],
        sourceAgentId: agentId,
      }));
    }
    return merged;
  }

  private async runPlasticSleep(
    agentId: string,
    skillRecs: ReturnType<typeof parseSkillBody>[],
    recent: MemoryNote[],
  ): Promise<void> {
    this.autonomy.mark("plastic_sleep");
    const { next, actions } = planPlasticSleep(skillRecs);
    for (const rec of next) {
      const prev = skillRecs.find((item) => item.name === rec.name);
      if (!prev || JSON.stringify(prev) === JSON.stringify(rec)) continue;
      await this.memories.save(new MemoryNote({
        key: skillBodyKey(rec.name),
        title: `Body: ${rec.name}`,
        body: JSON.stringify(rec),
        tags: ["body", "skill", rec.status, "plasticity", "sleep"],
        sourceAgentId: agentId,
      }));
    }
    const synNotes = recent.filter((note) => note.tags.includes("synapse"));
    const synapses = synNotes.map((note) => {
      const ref = note.key.replace(/^plasticity\/rule\//, "") || note.title;
      return parseSynapse(note.body, "rule", ref);
    });
    const slept = planSynapseSleep(synapses);
    for (const syn of slept) {
      await this.memories.save(new MemoryNote({
        key: synapseKey(syn.kind, syn.ref),
        title: `Synapse ${syn.kind} ${syn.ref}`,
        body: formatSynapse(syn),
        tags: ["plasticity", "synapse", syn.kind, syn.status, "sleep"],
        sourceAgentId: agentId,
      }));
    }
    const meaningful = actions.filter((action) => action.op !== "keep");
    await this.memories.save(new MemoryNote({
      key: slugKey(`plasticity/sleep/${new Date().toISOString().slice(0, 13)}`),
      title: "Plastic sleep",
      body: meaningful.length
        ? meaningful.map((action) => JSON.stringify(action)).join("\n")
        : "no structural changes",
      tags: ["plasticity", "sleep"],
      sourceAgentId: agentId,
    }));
    // Individuation: prune Light/Shadow ledger and resync from capability canon.
    const ledgerNote = await this.memories.get(selfLedgerKey(agentId));
    let ledger = ledgerNote ? parseSelfLedger(ledgerNote.body) : emptyLedger();
    const capEntries = buildCapabilityMap({ skills: skillRecs });
    ledger = pruneSelfLedger(syncFromCapability(ledger, capEntries));
    await this.memories.save(new MemoryNote({
      key: selfLedgerKey(agentId),
      title: "Self ledger (Light/Shadow)",
      body: formatSelfLedger(ledger),
      tags: ["self", "individuation", "ledger", "plasticity"],
      sourceAgentId: agentId,
    }));
    // Domain sub-bodies (P.2): cluster skills by domain, score each cluster,
    // persist the sub-body map so individuation can report per-domain bands.
    const subBodies = buildDomainSubBodies(skillRecs);
    const subBodyGaps = gapsFromDomainSubBodies(subBodies);
    await this.memories.save(new MemoryNote({
      key: slugKey(`capability/domains/${new Date().toISOString().slice(0, 13)}`),
      title: "Domain sub-bodies",
      body: JSON.stringify({ subBodies, gaps: subBodyGaps, hint: formatDomainSubBodiesHint(subBodies) }, null, 2),
      tags: ["capability", "domains", "sub-bodies", "individuation", ...(subBodyGaps.length ? ["drill-target"] : [])],
      sourceAgentId: agentId,
    }));
    const samostNote = await this.memories.get(samostKey(agentId));
    if (samostNote) {
      const samost = projectSamost(parseSamost(samostNote.body), ledger);
      await this.memories.save(new MemoryNote({
        key: samostKey(agentId),
        title: "Self",
        body: formatSamost(samost),
        tags: ["samost", "psyche", "individuation"],
        sourceAgentId: agentId,
      }));
    }
  }

  /** Per-skill last-fuzzed timestamps, persisted across ticks. */
  private fuzzLastAt(agentId: string): Map<string, number> {
    const raw = this.fuzzState.get(agentId);
    return raw ? new Map(raw) : new Map();
  }

  private async runAdversarialFuzz(
    agentId: string,
    skillName: string,
    skillRecs: ReturnType<typeof parseSkillBody>[],
  ): Promise<void> {
    // Cooldown is tracked per-skill in this.fuzzState, not via AutonomyScheduler.
    const rec = skillRecs.find((item) => item.name === skillName && item.status === "frozen");
    if (!rec) return; // skill was demoted/removed between tick and dispatch
    const variants = buildAdversarialTriggers(rec);
    if (!variants.length) return;
    const verdict = judgeFuzzOutcome({ rec, variants, skills: skillRecs });
    const next = applyFuzzVerdict(rec, verdict);
    // Persist the updated skill body.
    await this.memories.save(new MemoryNote({
      key: skillBodyKey(rec.name),
      title: `Body: ${rec.name}`,
      body: JSON.stringify(next),
      tags: ["body", "skill", next.status, "adversarial", "fuzz", verdict.outcome],
      sourceAgentId: agentId,
    }));
    // Record last-fuzzed timestamp so cooldown applies.
    const state = this.fuzzLastAt(agentId);
    state.set(rec.name, Date.now());
    this.fuzzState.set(agentId, state);
    await this.memories.save(new MemoryNote({
      key: slugKey(`autonomy/fuzz/${new Date().toISOString().slice(0, 13)}`),
      title: `Adversarial fuzz: ${rec.name}`,
      body: `${verdict.outcome} · ${verdict.reason}`,
      tags: ["autonomy", "adversarial", "fuzz", verdict.outcome, rec.name],
      sourceAgentId: agentId,
    }));
  }

  /**
   * barney graft (P.3): import an external skill capsule into quarantine.
   * The capsule enters as `quarantine` regardless of source status; promotion
   * to verified/frozen happens only after a ZPD-3 local proof on this agent's
   * environment (via the existing skill_exam_path / runAutonomyDrill pipeline).
   */
  async importCapsule(agentId: string, capsule: ExternalCapsule): Promise<{ admit: boolean; reason: string }> {
    const agent = await this.agents.get(agentId);
    if (!agent) return { admit: false, reason: "graft · unknown agent" };
    let decision = admitGraft({ capsule, targetTaskClass: agent.taskClass });
    if (decision.admit && (await this.memories.get(skillBodyKey(decision.record.name)) || this.skills.get(decision.record.name))) {
      decision = { admit: false, reason: "graft · local skill already exists" };
    }
    // Always record provenance — admit or reject — so the ledger can audit grafts.
    await this.memories.save(new MemoryNote({
      key: slugKey(`autonomy/graft/${new Date().toISOString().slice(0, 13)}/${capsule.name}`),
      title: `Graft: ${capsule.name}`,
      body: graftProvenanceNote(capsule, decision),
      tags: ["autonomy", "graft", decision.admit ? "admit" : "reject", capsule.name],
      sourceAgentId: agentId,
    }));
    if (!decision.admit) return { admit: false, reason: decision.reason };
    // Persist the quarantine skill body + optional SKILL.md.
    await this.memories.save(new MemoryNote({
      key: skillBodyKey(decision.record.name),
      title: `Body: ${decision.record.name}`,
      body: JSON.stringify(decision.record),
      tags: ["body", "skill", "quarantine", "graft", "transfer", decision.record.bornFromClass],
      sourceAgentId: agentId,
    }));
    if (decision.skillMd) {
      this.skills.writeFile(decision.record.name, "SKILL.md", decision.skillMd);
    }
    this.events.publish([event("autonomy.capsule_grafted", {
      agentId,
      skill: decision.record.name,
      klass: decision.record.bornFromClass,
      bindingHits: decision.bindingHits,
    })]);
    return { admit: true, reason: decision.reason };
  }

  async meshStatus(): Promise<{
    enabled: boolean;
    meshId: string | null;
    root: string | null;
    peers: Array<{ meshId: string; taskClass: string; domains: string }>;
    quest: { id: string; phase: string; executor: string | null } | null;
  }> {
    if (!this.mesh.enabled()) {
      return { enabled: false, meshId: null, root: null, peers: [], quest: null };
    }
    const body = await this.loadMeshBody();
    this.mesh.heartbeat(body);
    const quest = this.mesh.activeQuest();
    return {
      enabled: true,
      meshId: this.mesh.meshId(),
      root: this.mesh.root,
      peers: this.mesh.peers().map((card) => ({
        meshId: card.meshId,
        taskClass: card.taskClass,
        domains: card.domains.map((d) => `${d.key}:${d.band}:${d.strength}`).join(","),
      })),
      quest: quest ? { id: quest.id, phase: quest.phase, executor: quest.executorMeshId } : null,
    };
  }

  async meshTrust(peerMeshId: string): Promise<void> {
    this.mesh.trust(peerMeshId);
  }

  private async meshTick(): Promise<void> {
    if (!this.mesh.enabled()) return;
    try {
      const body = await this.loadMeshBody();
      this.mesh.tick(body);
      await this.receiveMeshReturns();
      if (this.meshWorkerBusy || this.sessionService.isBusy()) return;
      const job = this.mesh.claimRemote();
      if (job) await this.runMeshAssignment(job, body.agentId);
    } catch (err) {
      console.error("mesh tick", err);
    }
  }

  private async runMeshAssignment(job: MeshAssignment, agentId: string): Promise<void> {
    this.meshWorkerBusy = true;
    try {
      // A shared quest never supplies the worker's cwd, agent or granted paths.
      const run = await this.createRun(job.goal, agentId);
      const id = run.id.value;
      this.remoteRunId = id;
      await this.setSandbox(id, { enabled: true });
      const monitor = setInterval(() => {
        const current = this.mesh.bus?.readQuest(job.questId);
        if (Date.now() >= job.deadline || current?.phase === "ABORT" || current?.claimId !== job.claimId
          || current.goal !== job.goal || current.executorMeshId !== this.mesh.meshId()) {
          this.sessionService.cancel(id);
        }
      }, 250);
      try {
        await this.sessionService.prompt(id, job.goal, { whenBusy: "reject", meshAssignment: job });
      } finally {
        clearInterval(monitor);
      }
    } finally {
      this.meshWorkerBusy = false;
      const id = this.remoteRunId;
      this.remoteRunId = undefined;
      const result = this.mesh.endRemote(job);
      if (id && result.commit?.meshId === this.mesh.meshId() && result.claimId === job.claimId) {
        await this.sessionService.close(id);
      } else if (id && !this.sessionService.isRunning(id)) {
        const run = await this.runs.get(id);
        if (run && run.status !== "done" && run.status !== "failed" && run.status !== "parked") {
          this.events.publish(run.park("mesh remote turn ended without a verified result"));
          await this.runs.save(run);
        }
      }
    }
  }

  private async finishMeshSolve(view: MeshSolveView, goal: string, text: string, reused: string[]): Promise<void> {
    const offers: ExternalCapsule[] = [];
    for (const name of new Set(reused)) {
      if (view.role !== "executor" || offers.length >= MAX_RETURN_SKILLS) break;
      const note = await this.memories.get(skillBodyKey(name));
      if (!note) continue;
      const capsule = returnCapsule(parseSkillBody(note.body, name), (value) => this.mask(value));
      if (capsule) offers.push(capsule);
    }
    this.mesh.finishVerified(view, goal, this.mask(text), offers);
  }

  private receiveMeshReturns(): Promise<void> {
    return this.receivingReturns ??= this.mesh.receiveReturns(async (capsule) => {
      const agent = await this.ensureAgent.execute();
      await this.importCapsule(agent.id.value, capsule);
    }).finally(() => { this.receivingReturns = undefined; });
  }

  private async loadMeshBody(): Promise<MeshLocalBody> {
    const agent = await this.boot();
    const skillNotes = await this.memories.search("body/skill", 80);
    const skills = skillNotes
      .filter((note) => note.key.startsWith("body/skill/"))
      .map((note) => parseSkillBody(note.body, note.key.replace(/^body\/skill\//, "")));
    return {
      agentId: agent.id.value,
      taskClass: agent.taskClass,
      skills,
      skillMd: (name) => {
        try {
          return this.skills.readAsset(name, "SKILL.md");
        } catch {
          return undefined;
        }
      },
    };
  }

  private async prepareMeshSolve(goal: string, agentId: string, taskClass: string): Promise<MeshSolveView> {
    const body = await this.loadMeshBody();
    return this.mesh.prepare(goal, { ...body, agentId, taskClass });
  }

  private async ingestMeshOffers(questId: string, agentId: string, taskClass: string): Promise<string> {
    const pulled = this.mesh.pullOffers(questId, taskClass);
    const lines: string[] = [];
    for (const row of pulled) {
      if (!row.capsule) {
        lines.push(`mesh_graft reject ${row.hash}: ${row.reason}`);
        continue;
      }
      const result = await this.importCapsule(agentId, row.capsule);
      lines.push(`mesh_graft ${result.admit ? "quarantine" : "reject"} ${row.capsule.name}: ${result.reason}`);
    }
    return lines.join("\n");
  }

  private async runAutonomyDrill(
    agentId: string,
    agendaId: string,
    goal: string,
    failClass: string,
  ): Promise<void> {
    this.autonomy.mark("self_run");
    const key = agendaMemoryKey(agentId);
    let items = parseAgenda((await this.memories.get(key))?.body ?? "");
    const drill = items.find((item) => item.id === agendaId);
    const zpd = drill?.zpdLevel ?? 3;
    items = markAgenda(items, agendaId, { status: "running" });
    await this.memories.save(new MemoryNote({
      key,
      title: "Autonomy agenda",
      body: formatAgenda(items),
      tags: ["agenda", "autonomy"],
      sourceAgentId: agentId,
    }));
    try {
      const created = await this.createRun(goal, agentId);
      items = markAgenda(items, agendaId, { status: "running", runId: created.id.value });
      await this.memories.save(new MemoryNote({
        key,
        title: "Autonomy agenda",
        body: formatAgenda(items),
        tags: ["agenda", "autonomy"],
        sourceAgentId: agentId,
      }));
      if (zpd !== 3) throw new Error("self_run requires ZPD-3");
      const runId = created.id.value;
      // Older agenda rows only encoded the selected mode in the exercise heading.
      const soft = drill?.zpdDepth ? drill.zpdDepth === "soft" : goal.startsWith("Autonomy drill (ZPD-3 soft)");
      const proof = new DrillProof(failClass, soft, (name) => {
        const path = join(created.worktreePath, name);
        try {
          const stat = lstatSync(path);
          if (!stat.isFile() || stat.size > 200_000) return null;
          return readFileSync(path, "utf8");
        } catch {
          return null;
        }
      }, this.oracle);
      if (!soft) await this.setSandbox(runId, { enabled: true });
      this.activeDrills.set(runId, proof);
      let done: Run;
      try {
        done = await this.sessionService.prompt(runId, goal, { whenBusy: "reject", drill: proof });
      } finally {
        this.activeDrills.delete(runId);
      }
      // A reviewed turn returns ready, not done. Only close this private drill after proof.
      const ok = proof.passed(done);
      if (ok) await this.sessionService.close(runId);
      items = markAgenda(items, agendaId, {
        status: ok ? "done" : "dropped",
        runId: created.id.value,
        finishedAt: new Date().toISOString(),
      });
      await this.memories.save(new MemoryNote({
        key,
        title: "Autonomy agenda",
        body: formatAgenda(items),
        tags: [
          "agenda",
          "autonomy",
          failClass,
          ok ? "done" : "dropped",
          "zpd3",
          ...(!ok ? ["zpd3-unproven"] : []),
        ],
        sourceAgentId: agentId,
        sourceRunId: created.id.value,
      }));
    } catch {
      items = markAgenda(items, agendaId, {
        status: "dropped",
        finishedAt: new Date().toISOString(),
      });
      await this.memories.save(new MemoryNote({
        key,
        title: "Autonomy agenda",
        body: formatAgenda(items),
        tags: ["agenda", "autonomy", "dropped"],
        sourceAgentId: agentId,
      }));
    }
  }

  private async dreamCompress(shadow: string[], rules: string[]): Promise<string[]> {
    const softRules = compressSoftOracleRules(shadow);
    const mergedRules = mergeFailureRules([...rules, ...softRules]);
    try {
      const result = await this.llm.complete("planner", [
        { role: "system", content: dreamSystemPrompt() },
        { role: "user", content: dreamUserPrompt(shadow, mergedRules) },
      ]);
      const parsed = parseDreamHeuristics(result.text || result.thinking || "");
      if (parsed.length) {
        return protectOracleHeuristics(
          mergeFailureRules([...parsed, ...mergedRules]),
          softRules,
        );
      }
    } catch {
      /* local fallback */
    }
    return protectOracleHeuristics(
      mergeFailureRules([...compressShadowLocally(shadow), ...mergedRules]),
      softRules,
    );
  }

  /** Bounded self-dialogue: board/memory/existence only — never an operator reply. */
  private async runInnerThink(input: {
    agentId: string;
    runId?: string;
    reason: "waiting" | "idle";
    samost: ReturnType<typeof seedSamost>;
    board: ReturnType<typeof parseBoard>;
    existence: ReturnType<typeof parseExistence>;
    failHints: string[];
    wakeReasons: string[];
  }): Promise<void> {
    this.autonomy.mark("inner_think");
    let draft = innerThinkLocalFallback({
      shadow: input.samost.shadow,
      board: input.board,
      failHints: input.failHints,
    });
    try {
      const result = await this.llm.complete("planner", [
        { role: "system", content: innerThinkSystemPrompt() },
        {
          role: "user",
          content: innerThinkUserPrompt({
            reason: input.reason,
            motive: input.board.find((e) => e.kind === "motive")?.text,
            board: input.board,
            shadow: input.samost.shadow,
            failHints: input.failHints,
            wakeReasons: input.wakeReasons,
          }),
        },
      ]);
      const parsed = parseInnerThink(result.text || result.thinking || "");
      if (parsed.thoughts || parsed.board.length || parsed.note) draft = parsed;
    } catch {
      /* keep local fallback */
    }

    if (input.runId) {
      const nextBoard = applyInnerThinkBoard(input.board, draft.board);
      await this.memories.save(new MemoryNote({
        key: boardKey(input.runId),
        title: "Board",
        body: formatBoard(nextBoard),
        tags: ["board", "psyche", "inner"],
        sourceRunId: input.runId,
        sourceAgentId: input.agentId,
      }));
      const thought = draft.thoughts || "inner think";
      await this.memories.save(new MemoryNote({
        key: existenceKey(input.runId),
        title: "Existence",
        body: formatExistence(appendExistence(input.existence, {
          kind: "idle",
          text: `inner(${input.reason}): ${thought.slice(0, 160)}`,
        })),
        tags: ["existence", "psyche", "inner"],
        sourceRunId: input.runId,
        sourceAgentId: input.agentId,
      }));
    }

    if (draft.note) {
      await this.memories.save(new MemoryNote({
        key: slugKey(`inner/${Date.now()}`),
        title: `Inner think (${input.reason})`,
        body: draft.note,
        tags: ["inner", "think", "experience"],
        sourceAgentId: input.agentId,
        sourceRunId: input.runId ?? "",
      }));
      const directives = parseInnerThinkDirectives(draft.note);
      if (directives.shadow && !isRecapLesson(directives.shadow)) {
        const note = await this.memories.get(samostKey(input.agentId));
        const samost = note ? parseSamost(note.body) : input.samost;
        await this.memories.save(new MemoryNote({
          key: samostKey(input.agentId),
          title: "Self",
          body: formatSamost(absorbIntoSamost(samost, directives.shadow, "shadow")),
          tags: ["samost", "psyche", "inner"],
          sourceAgentId: input.agentId,
        }));
      }
      // Autonomy closure: inner think must not invent agenda items.
      if (directives.agenda) {
        await this.memories.save(new MemoryNote({
          key: slugKey(`inner/agenda-ignored/${Date.now()}`),
          title: "Inner agenda ignored",
          body: `${directives.agenda.failClass}: ${directives.agenda.hint}`,
          tags: ["inner", "agenda", "ignored"],
          sourceAgentId: input.agentId,
          sourceRunId: input.runId ?? "",
        }));
      }
    }

    this.events.publish([event("psyche.inner_think", {
      reason: input.reason,
      boardAdds: draft.board.length,
      hasNote: Boolean(draft.note),
    })]);
  }

  private async postDesignSession(agentId: string): Promise<void> {
    const runs = await this.runs.list();
    const open = runs.find((run) => isDesignGoal(run.goal) && run.status !== "done" && run.status !== "failed");
    if (open) {
      const knowsName = open.transcript.some((item) => item.text.includes("The name Barney is a dedication"));
      if (!knowsName) {
        open.append("assistant", DESIGN_PROMPT);
        await this.runs.save(open);
        this.events.publish([event("run.design", { runId: open.id.value, posted: DESIGN_MARKER })]);
      }
      return;
    }
    if (runs.some((run) => isDesignGoal(run.goal))) return;
    const run = await this.startRun.execute({ goal: DESIGN_GOAL, agentId });
    run.append("assistant", DESIGN_PROMPT);
    await this.runs.save(run);
    this.events.publish([event("run.design", { runId: run.id.value, posted: DESIGN_MARKER })]);
  }

  private async become(agentId: string, message: string): Promise<void> {
    try {
      const note = await this.memories.get(samostKey(agentId));
      if (note) await this.homeRepo.exportSamost(note.body);
      await this.homeRepo.commit(message);
    } catch {
      // home git is biography; boot/tick must still work if git is unavailable
    }
  }

  mask(text: string, path?: string): string {
    return this.scanner.scan(text, path).text;
  }

  reveal(text: string): string {
    return this.vault.reveal(text);
  }

  /** Allow fs_* under a path prefix outside the worktree for this session. */
  async grantOutside(runId: string, path: string): Promise<string> {
    const abs = resolve(String(path || "").trim() || ".");
    const prefix = permissionPrefix(abs) || abs;
    if (!prefix) throw new Error("path required");
    const grants = this.outsideGrants.get(runId) ?? new Set<string>();
    grants.add(prefix);
    this.outsideGrants.set(runId, grants);
    this.events.publish([event("run.permission_granted", { runId, prefix, mode: "user" })]);
    const run = await this.runs.get(runId);
    if (run) {
      run.append("system", permissionGrantedMessage(prefix, "user"));
      await this.runs.save(run);
    }
    return prefix;
  }

  listOutsideGrants(runId: string): string[] {
    return [...(this.outsideGrants.get(runId) ?? [])].sort();
  }

  outsideAllowed(runId: string | undefined, absPath: string): boolean {
    if (autoApproveOutside()) return true;
    if (!runId) return false;
    return pathAllowedByGrants(absPath, this.outsideGrants.get(runId) ?? []);
  }

  async grantSecret(runId: string, path: string): Promise<string> {
    const rel = String(path || "").trim().replaceAll("\\", "/").replace(/^\/+/, "");
    if (!rel) throw new Error("path required");
    const grants = this.secretGrants.get(runId) ?? new Set<string>();
    grants.add(rel);
    this.secretGrants.set(runId, grants);
    this.events.publish([event("run.secret_granted", { runId, path: rel })]);
    const run = await this.runs.get(runId);
    if (run) {
      run.append("system", `secret_granted: ${rel}`);
      await this.runs.save(run);
    }
    return rel;
  }

  secretAllowed(runId: string | undefined, rel: string): boolean {
    if (!runId) return false;
    const grants = this.secretGrants.get(runId);
    if (!grants?.size) return false;
    const norm = rel.replaceAll("\\", "/");
    return [...grants].some((prefix) => norm === prefix || norm.endsWith(`/${prefix}`) || norm.startsWith(`${prefix}/`));
  }

  async thawPlan(runId: string): Promise<string> {
    const note = await this.memories.get(`plan/${runId}`);
    if (!note) return "no plan";
    if (!planIsFrozen(note.tags)) return "plan is not frozen";
    await this.memories.save(new MemoryNote({
      key: note.key,
      title: note.title,
      body: note.body,
      tags: thawPlanTags(note.tags),
      sourceRunId: note.sourceRunId,
      sourceAgentId: note.sourceAgentId,
    }));
    return "plan thawed";
  }

  listChildren(runId: string): ChildRunView[] {
    return this.children.list(runId);
  }

  abortChild(childRunId: string): { ok: boolean } {
    return { ok: this.children.abort(childRunId) };
  }

  /** Session tool approval (+ optional durable exec-policy amendment). */
  async approveTool(
    runId: string,
    signature: string,
    opts?: { command?: string; amend?: boolean },
  ): Promise<{ signature: string; amended: boolean }> {
    const run = await this.runs.get(runId);
    return this.driveSolve.approveTool({
      runId,
      signature,
      command: opts?.command,
      amend: runId !== this.remoteRunId && (opts?.amend ?? true),
      agentId: run?.agentId,
    });
  }

  denyTool(runId: string, signature: string): void {
    this.driveSolve.denyTool(runId, signature);
  }

  answerElicitation(runId: string, text: string): boolean {
    return this.driveSolve.answerElicitation(runId, text);
  }

  async consolidateMemory(agentId?: string): Promise<{ bytes: number; kept: number }> {
    const agent = agentId
      ? await this.agents.get(agentId)
      : await this.ensureAgent.execute();
    if (!agent) throw new Error("agent missing");
    return this.driveSolve.consolidateAgentMemory(agent.id.value);
  }

  workspaceFor(root: string, runId?: string): NodeWorkspace {
    const remote = runId !== undefined && runId === this.remoteRunId;
    return new NodeWorkspace(
      root,
      (text, path) => this.mask(text, path),
      (text) => remote ? text : this.reveal(text),
      {
        worktreeOnly: remote,
        isAllowed: (abs) => this.outsideAllowed(runId, abs),
        secretAllowed: (rel) => this.secretAllowed(runId, rel),
        sandbox: () => this.sandboxFor(runId),
        onShellStart: (command) => runId ? this.activeDrills.get(runId)?.onShellStart(command) : undefined,
      },
    );
  }

  sandboxFor(runId?: string): { enabled: boolean; egress: string[] } {
    if (!runId) return { enabled: false, egress: [] };
    if (runId === this.remoteRunId) return { enabled: true, egress: [] };
    const owner = this.children.parentOf(runId) ?? runId;
    const cached = this.sessionSandbox.get(owner);
    if (cached) return { enabled: cached.enabled, egress: [...cached.egress] };
    const peeked = this.runs.peekSandbox(owner) ?? { enabled: false, egress: [] };
    this.sessionSandbox.set(owner, peeked);
    return { enabled: peeked.enabled, egress: [...peeked.egress] };
  }

  private rememberSandbox(run: Run): void {
    this.sessionSandbox.set(run.id.value, {
      enabled: run.sandboxEnabled,
      egress: [...run.sandboxEgress],
    });
  }

  async setSandbox(runId: string, patch: { enabled?: boolean; egressAdd?: string }): Promise<{ enabled: boolean; egress: string[] }> {
    const owner = this.children.parentOf(runId) ?? runId;
    const run = await this.runs.get(owner);
    if (!run) throw new Error(`run not found: ${runId}`);
    if (typeof patch.enabled === "boolean") run.sandboxEnabled = patch.enabled;
    if (patch.egressAdd?.trim()) {
      const host = patch.egressAdd.trim().toLowerCase();
      if (!run.sandboxEgress.includes(host)) run.sandboxEgress.push(host);
    }
    const state = { enabled: run.sandboxEnabled, egress: [...run.sandboxEgress] };
    this.rememberSandbox(run);
    run.append(
      "system",
      state.enabled
        ? `sandbox: on · net=${state.egress.length ? "allowlist" : "deny"}${state.egress.length ? ` · ${state.egress.join(",")}` : ""}`
        : "sandbox: off",
    );
    await this.runs.save(run);
    this.events.publish([event("run.sandbox", { runId: owner, enabled: state.enabled, egress: state.egress })]);
    return state;
  }

  async createRun(goal: string, agentId?: string, repoDir?: string): Promise<Run> {
    return this.sessionService.create(goal, agentId, repoDir);
  }

  async send(
    runId: string,
    message: string,
    opts?: { replaceFromId?: string; whenBusy?: "replace" | "reject" | "steer" | "followUp" },
  ): Promise<Run> {
    return this.sessionService.prompt(runId, message, opts);
  }

  async forkSession(runId: string, title?: string): Promise<Run> {
    const run = await this.sessionService.fork(runId, title);
    const agentId = run.agentId;
    const ledgerNote = await this.memories.get(selfLedgerKey(agentId));
    let ledger = ledgerNote ? parseSelfLedger(ledgerNote.body) : emptyLedger();
    ledger = upsertShadow(ledger, {
      kind: "rejected",
      claim: `Forked session branch: ${title?.trim() || "fork"} — prior path kept as alternative`,
      refs: [`run:${runId}`, "path:fork"],
      weight: 1,
      pathChanged: true,
    });
    await this.memories.save(new MemoryNote({
      key: selfLedgerKey(agentId),
      title: "Self ledger (Light/Shadow)",
      body: formatSelfLedger(ledger),
      tags: ["self", "individuation", "ledger"],
      sourceAgentId: agentId,
      sourceRunId: runId,
    }));
    return run;
  }

  async switchBranch(runId: string, branchId: string): Promise<Run> {
    return this.sessionService.switchBranch(runId, branchId);
  }

  async listBranches(runId: string) {
    return this.sessionService.branches(runId);
  }

  stepRunning(runId: string): boolean {
    return this.sessionService.isRunning(runId);
  }

  async resume(runId: string, mode: "continue" | "retry" = "continue"): Promise<Run> {
    return this.sessionService.resume(runId, mode);
  }

  async compact(runId: string): Promise<Run> {
    return this.sessionService.compact(runId);
  }

  abortStep(runId: string): { ok: boolean } {
    this.children.abortParent(runId);
    return this.sessionService.cancel(runId);
  }

  async rewind(runId: string): Promise<Run> {
    return this.sessionService.rewind(runId);
  }

  async formFromRun(runId: string, name?: string) {
    const result = await this.formAgent.execute({ runId, name });
    await this.memories.save(new MemoryNote({
      key: `agent/${result.agent.name}`,
      title: `Formation ${result.decision}: ${result.agent.name}`,
      body: result.agent.constitution.slice(0, 1200),
      tags: ["agent", result.decision],
      sourceRunId: runId,
      sourceAgentId: result.agent.id.value,
    }));
    return result;
  }

  async closeSession(runId: string): Promise<Run> {
    return this.sessionService.close(runId);
  }

  async listAgents(): Promise<Agent[]> {
    await this.boot();
    return this.agents.list();
  }

  async listRuns(): Promise<Run[]> {
    const runs = await this.runs.list();
    for (const run of runs) this.rememberSandbox(run);
    return runs;
  }

  async getRun(id: string): Promise<Run | null> {
    const run = await this.runs.get(id);
    if (run) this.rememberSandbox(run);
    return run;
  }

  async listMemory(query?: string, limit = 60) {
    await this.boot();
    const notes = query?.trim()
      ? await this.memories.search(query.trim(), limit)
      : await this.memories.recent(limit);
    return notes.map((note) => ({ ...note.view(), shelf: memoryShelf(note) }));
  }

  async experienceGraph(limit = 80) {
    await this.boot();
    return this.experience.snapshot(limit);
  }

  async getMemory(idOrKey: string) {
    await this.boot();
    const note = await this.memories.get(idOrKey);
    return note ? { ...note.view(), shelf: memoryShelf(note) } : null;
  }

  async writeMemory(input: { key?: string; title: string; body: string; tags?: string[]; sourceRunId?: string }) {
    await this.boot();
    const agent = await this.ensureAgent.execute();
    const key = input.key?.trim();
    if (key) {
      const existing = await this.memories.get(key);
      if (existing && memoryShelf(existing) !== "yours") {
        throw new Error("Lessons grow from work and cannot be edited by hand");
      }
    }
    const title = this.mask(input.title);
    const body = this.mask(input.body);
    const saved = await this.memories.save(new MemoryNote({
      key: key || slugKey(title),
      title,
      body,
      tags: ["operator"],
      sourceRunId: input.sourceRunId ?? "",
      sourceAgentId: agent.id.value,
    }));
    return { ...saved.view(), shelf: memoryShelf(saved) };
  }

  async removeMemory(idOrKey: string) {
    await this.boot();
    const note = await this.memories.get(idOrKey);
    if (!note) return false;
    if (memoryShelf(note) !== "yours") {
      throw new Error("Only your notes can be deleted here");
    }
    return this.memories.remove(note.id);
  }

  async psycheState(runId?: string) {
    const agent = await this.boot();
    const samostNote = await this.memories.get(samostKey(agent.id.value));
    const design = await this.memories.get(designKey(agent.id.value));
    const run = runId ? await this.runs.get(runId) : null;
    const existence = run
      ? parseExistence((await this.memories.get(existenceKey(run.id.value)))?.body ?? "")
      : [];
    const board = run
      ? parseBoard((await this.memories.get(boardKey(run.id.value)))?.body ?? "")
      : [];
    const episodes = await this.episodes.findRecent(8);
    return {
      agent: {
        id: agent.id.value,
        name: agent.name,
        version: agent.version,
        constitution: agent.constitution,
        taskClass: agent.taskClass,
      },
      samost: parseSamost(samostNote?.body ?? ""),
      designSealed: isDesignSealed(design?.body),
      existence,
      board,
      episodes: episodes.map((item) => ({
        id: item.id,
        runId: item.runId,
        goal: item.goal,
        outcome: item.outcome,
        failureMode: item.failureMode,
        nextHint: item.nextHint,
        createdAt: item.createdAt,
      })),
    };
  }

  /** Read-only evolution gauges for the psyche dashboard. */
  async psycheEvolution(runId?: string) {
    const agent = await this.boot();
    const samost = parseSamost((await this.memories.get(samostKey(agent.id.value)))?.body ?? "");
    const design = await this.memories.get(designKey(agent.id.value));
    const agenda = parseAgenda((await this.memories.get(agendaMemoryKey(agent.id.value)))?.body ?? "");
    const skillNotes = await this.memories.search("body/skill", 80);
    const skills = skillNotes
      .filter((note) => note.key.startsWith("body/skill/"))
      .map((note) => parseSkillBody(note.body, note.key.replace(/^body\/skill\//, "")));
    const dreamNotes = (await this.memories.search("dream", 20))
      .filter((note) => note.tags.includes("dream"))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const dream = dreamNotes[0];
    const episodes = await this.episodes.findRecent(4);
    let frustration: number | null = null;
    let frustrationSource: "episode" | "transcript" | "none" = "none";
    for (const episode of episodes) {
      const fromMarkers = parseFrustrationFromMarkers(episode.markers);
      if (fromMarkers != null) {
        frustration = fromMarkers;
        frustrationSource = "episode";
        break;
      }
    }
    if (frustration == null) {
      const run = runId
        ? await this.runs.get(runId)
        : (await this.runs.list())[0] ?? null;
      const transcript = run?.transcript ?? [];
      const fromTx = parseFrustrationFromTranscript(
        transcript.map((item) => ({ kind: item.kind, text: item.text })),
      );
      if (fromTx != null) {
        frustration = fromTx;
        frustrationSource = "transcript";
      }
    }
    const experiencePulse = (await this.memories.get(`metrics/experience/${agent.id.value}`))?.body ?? null;
    const ledgerNote = await this.memories.get(selfLedgerKey(agent.id.value));
    const ledger = ledgerNote ? parseSelfLedger(ledgerNote.body) : emptyLedger();
    const lightActive = ledger.light.filter((row) => row.status === "active");
    const shadowActive = ledger.shadow.filter((row) => row.status === "active");
    return buildPsycheEvolution({
      shadow: samost.shadow,
      light: samost.light,
      skills,
      agenda,
      designSealed: isDesignSealed(design?.body),
      frustration,
      frustrationSource,
      dreamBody: dream?.body,
      dreamUpdatedAt: dream?.updatedAt,
      experiencePulse,
      individuation: {
        lightActive: lightActive.length,
        shadowActive: shadowActive.length,
        blinds: shadowActive.filter((row) => row.kind === "blind").length,
      },
    });
  }

  async updatePsyche(input: {
    compass?: string;
    character?: string[];
    light?: string[];
    shadow?: string[];
    constitution?: string;
  }) {
    const agent = await this.boot();
    if (input.constitution !== undefined) {
      const next = this.mask(input.constitution).trim();
      if (!next) throw new Error("constitution is required");
      if (isPersonaConstitution(next)) throw new Error("constitution cannot start with You are");
      agent.constitution = next;
      await this.agents.save(agent);
    }
    const current = parseSamost((await this.memories.get(samostKey(agent.id.value)))?.body ?? "");
    const samost = {
      compass: input.compass !== undefined ? this.mask(input.compass).trim() || current.compass : current.compass,
      character: input.character ? input.character.map((line) => this.mask(line).trim()).filter(Boolean) : current.character,
      light: input.light ? input.light.map((line) => this.mask(line).trim()).filter(Boolean) : current.light,
      shadow: input.shadow ? input.shadow.map((line) => this.mask(line).trim()).filter(Boolean) : current.shadow,
    };
    await this.memories.save(new MemoryNote({
      key: samostKey(agent.id.value),
      title: "Self",
      body: formatSamost(samost),
      tags: ["samost", "psyche"],
      sourceAgentId: agent.id.value,
    }));
    try {
      await this.homeRepo.exportSamost(formatSamost(samost));
      await this.homeRepo.commit("become: samost");
    } catch {
      // home git is biography; a failed commit must not block the operator
    }
    return this.psycheState();
  }

  listFiles(worktreePath: string, rel = ""): Array<{ name: string; path: string; dir: boolean }> {
    try {
      const ws = new NodeWorkspace(worktreePath, (text, path) => this.mask(text, path));
      const abs = ws.resolveSafe(rel || ".");
      return readdirSync(abs)
        .filter((name) => name !== ".git" && name !== "node_modules")
        .map((name) => {
          const path = rel ? join(rel, name) : name;
          const dir = statSync(join(abs, name)).isDirectory();
          return { name, path, dir };
        });
    } catch {
      return [];
    }
  }

  readFile(worktreePath: string, rel: string): string {
    const ws = new NodeWorkspace(worktreePath, (text, path) => this.mask(text, path), (text) => text, {
      isAllowed: () => false,
      allowSecretFiles: true,
    });
    const full = ws.resolveSafe(rel);
    const raw = readFileSync(full, "utf8");
    return this.mask(raw, full);
  }

  readFileBytes(worktreePath: string, rel: string): { bytes: Uint8Array; type: string } {
    const ws = new NodeWorkspace(worktreePath, (text, path) => this.mask(text, path));
    const full = ws.resolveSafe(rel);
    const bytes = new Uint8Array(readFileSync(full));
    const lower = rel.toLowerCase();
    const type = lower.endsWith(".jpg") || lower.endsWith(".jpeg")
      ? "image/jpeg"
      : lower.endsWith(".png")
        ? "image/png"
        : lower.endsWith(".webp")
          ? "image/webp"
          : "application/octet-stream";
    return { bytes, type };
  }

  async providerState() {
    await this.boot();
    const [items, bindings] = await Promise.all([this.providers.list(), this.providers.bindings()]);
    return { providers: items.map((p) => p.view()), bindings, lanes: lanesFromBindings(bindings) };
  }

  async addOpenAiProvider(input: { name: string; host: string; apiKey?: string; dialect?: string }) {
    await this.boot();
    const name = input.name.trim();
    const existing = await this.providers.findByName(name);
    if (existing) {
      if (existing.kind === "stub") throw new Error("cannot overwrite stub — pick another name");
      return this.updateProvider(existing.id, {
        host: input.host,
        apiKey: input.apiKey,
        dialect: input.dialect,
      });
    }
    const provider = LlmProvider.create({
      name,
      kind: "openai-compat",
      host: input.host,
      apiKey: input.apiKey,
      dialect: input.dialect,
    });
    await this.providers.save(provider);
    return provider.view();
  }

  async resolveProvider(idOrName: string): Promise<LlmProvider> {
    await this.boot();
    const found = (await this.providers.get(idOrName)) ?? (await this.providers.findByName(idOrName));
    if (!found) throw new Error(`provider not found: ${idOrName}`);
    return found;
  }

  async refreshModels(idOrName: string): Promise<string[]> {
    const provider = await this.resolveProvider(idOrName);
    const models = await listRemoteModels(provider);
    if (models[0] && !provider.defaultModel) {
      provider.defaultModel = models[0];
      await this.providers.save(provider);
    }
    return models;
  }

  async useProvider(idOrName: string, model?: string) {
    const provider = await this.resolveProvider(idOrName);
    const chosen = model || provider.defaultModel || (await listRemoteModels(provider))[0];
    if (!chosen) throw new Error("no model — pass --model or refresh /v1/models");
    await this.providers.setDefault(provider.id, chosen);
    await seedUnifiedRoleBindings(this.providers);
    return { provider: provider.view(), model: chosen };
  }

  async useLanes(input: {
    large: { providerId: string; model?: string };
    small?: { providerId: string; model?: string };
  }) {
    await this.boot();
    const largeProv = await this.resolveProvider(input.large.providerId);
    const largeModel = input.large.model?.trim() || largeProv.defaultModel || (await listRemoteModels(largeProv))[0];
    if (!largeModel) throw new Error("no model — pick one or refresh /v1/models");
    void input.small;
    for (const role of ROLES) await this.providers.setBinding(role, largeProv.id, largeModel);
    largeProv.defaultModel = largeModel;
    await this.providers.save(largeProv);
    return this.providerState();
  }

  async updateProvider(idOrName: string, patch: { name?: string; host?: string; apiKey?: string | null; dialect?: string }) {
    const current = await this.resolveProvider(idOrName);
    const next = LlmProvider.create({
      id: current.id,
      name: patch.name ?? current.name,
      kind: current.kind,
      host: patch.host ?? current.baseUrl,
      apiKey: patch.apiKey === undefined ? current.apiKey : patch.apiKey,
      defaultModel: current.defaultModel,
      dialect: patch.dialect ?? (patch.host || patch.name ? undefined : current.dialect),
    });
    await this.providers.save(next);
    return next.view();
  }

  async removeProvider(idOrName: string) {
    const provider = await this.resolveProvider(idOrName);
    if (provider.name === "stub") throw new Error("cannot remove stub");
    await this.providers.remove(provider.id);
  }

  private async listTeam(): Promise<TeamAgentView[]> {
    const agents = await this.agents.list();
    return agents.map((agent) => ({
      id: agent.id.value,
      name: agent.name,
      version: agent.version,
      taskClass: agent.taskClass,
      skills: agent.skillsLock.list().map((skill) => `${skill.kind}:${skill.name}`),
    }));
  }

  private async spawnSpecialist(input: { name: string; task: string; skills?: string[] }): Promise<TeamAgentView> {
    const name = slugName(input.name);
    const skills = (input.skills ?? []).map((skill) => ({ kind: "skill" as const, name: skill, version: "1" }));
    const existing = await this.agents.findByName(name);
    if (existing) {
      existing.evolve({ constitutionNote: input.task, skills });
      await this.agents.save(existing);
      this.events.publish([event("agent.evolved", { agentId: existing.id.value, task: input.task })]);
      return teamView(existing);
    }
    const agent = Agent.create({
      name,
      taskClass: slugName(input.task).slice(0, 32) || "specialist",
      constitution: `Specialist ${name}, not a character.\n${input.task}\nWrite notes with memory_write. Reuse plugins. Do not spawn further agents.`,
      skills,
    });
    await this.agents.save(agent);
    this.events.publish([event("agent.formed", { agentId: agent.id.value, name, task: input.task })]);
    return teamView(agent);
  }

  private async delegateTask(input: { parentRunId: string; agent: string; task: string; signal?: AbortSignal }): Promise<string> {
    const parent = await this.runs.get(input.parentRunId);
    if (!parent) return "error: parent session missing";
    const agents = await this.agents.list();
    const agent = agents.find((item) => item.id.value === input.agent || item.name === input.agent || item.name === slugName(input.agent));
    if (!agent) return `error: agent not found: ${input.agent}. agent_list or agent_spawn first.`;
    const tokensLeft = Math.max(0, parent.budget.tokenLimit - parent.budget.tokensUsed);
    const usdLeft = Math.max(0, parent.budget.usdLimit - parent.budget.usdUsed);
    if (tokensLeft < 500 || usdLeft <= 0) {
      return "error: parent budget too low to delegate";
    }
    const child = await this.startRun.execute({
      goal: input.task,
      agentId: agent.id.value,
      worktreePath: parent.worktreePath,
    });
    const parentSandbox = this.sandboxFor(parent.id.value);
    child.sandboxEnabled = parentSandbox.enabled;
    child.sandboxEgress = [...parentSandbox.egress];
    child.append("system", `Delegated from ${parent.id.value} by ${parent.agentId}. Share the worktree. Write findings to memory_write.`);
    await this.runs.save(child);
    this.rememberSandbox(child);
    this.driveSolve.bindChildParent(child.id.value, parent.id.value);
    const childSignal = this.children.start({
      parentRunId: parent.id.value,
      childRunId: child.id.value,
      agent: agent.name,
      task: input.task,
      worktree: parent.worktreePath,
      parentTokensRemaining: tokensLeft,
      parentUsdRemaining: usdLeft,
    });
    this.events.publish([event("agent.delegated", { parentRunId: parent.id.value, childRunId: child.id.value, agent: agent.name })]);
    let finished = child;
    try {
      finished = await this.driveSolve.execute({
        runId: child.id.value,
        message: input.task,
        signal: mergeAbortSignals(input.signal, childSignal),
        depth: 1,
      });
      this.children.finish(child.id.value, finished.status === "failed" ? "failed" : "done", {
        tokensUsed: finished.budget.tokensUsed,
        usdUsed: finished.budget.usdUsed,
      });
    } catch (err) {
      const aborted = input.signal?.aborted || childSignal.aborted;
      this.children.finish(child.id.value, aborted ? "aborted" : "failed", {
        tokensUsed: child.budget.tokensUsed,
        usdUsed: child.budget.usdUsed,
      });
      this.driveSolve.unbindChildParent(child.id.value);
      throw err;
    }
    this.driveSolve.unbindChildParent(child.id.value);
    parent.budget.charge(finished.budget.tokensUsed, finished.budget.usdUsed);
    await this.runs.save(parent);
    const live = this.children.list(parent.id.value).find((row) => row.childRunId === child.id.value);
    const diffs = live?.diffs?.length ? `\ndiffs:\n${live.diffs.join("\n")}` : "";
    const answer = lastAssistant(finished) || "(no reply)";
    const note = await this.memories.save(new MemoryNote({
      key: `delegate/${child.id.value}`,
      title: `${agent.name}: ${input.task.slice(0, 80)}`,
      body: answer.slice(0, 4000),
      tags: ["delegate", agent.name],
      sourceRunId: child.id.value,
      sourceAgentId: agent.id.value,
    }));
    return `delegate ${agent.name} status=${finished.status} tokens=${finished.budget.tokensUsed} usd=${finished.budget.usdUsed.toFixed(4)} parent_tokens_left=${Math.max(0, parent.budget.tokenLimit - parent.budget.tokensUsed)}\nmemory: ${note.key}${diffs}\n${answer.slice(0, 1200)}`;
  }
}

function teamView(agent: Agent): TeamAgentView {
  return {
    id: agent.id.value,
    name: agent.name,
    version: agent.version,
    taskClass: agent.taskClass,
    skills: agent.skillsLock.list().map((skill) => `${skill.kind}:${skill.name}`),
  };
}

function lastAssistant(run: Run): string {
  return [...run.transcript].reverse().find((item) => item.kind === "assistant")?.text ?? "";
}

function slugName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "specialist";
}

let singleton: Kernel | undefined;

export function getKernel(): Kernel {
  singleton ??= new Kernel();
  return singleton;
}

# Barney Mesh (SMP)

**English** · [Русский](mesh.ru.md)

A **native protocol** for separate Barney homes to find each other, form a collective experience layer, elect one executor by domain weight, and run a fast arena channel that consolidates into one solution.

Status: **v1 shipped** (opt-in). Enable with `BARNEY_MESH_DIR` (shared folder) or `BARNEY_MESH=1` (bus under the local home). CLI: `barney mesh status`, `barney mesh trust <mesh_id>`.

Code:

| Piece | Path |
|---|---|
| Types / FSM / election / arena / Commons | `src/application/mesh/*` |
| Folder bus (ADR-001 A) | `src/infrastructure/mesh/FolderMeshBus.ts` |
| Runtime | `src/application/mesh/MeshRuntime.ts` |
| Kernel / DriveSolve | heartbeat + advisor park + ArenaDigest + graft pull |

Local substrate reused:

| Piece | Path |
|---|---|
| Capsule graft | `src/application/autonomy/capsuleGraft.ts`, `Kernel.importCapsule` |
| Domain weights | `src/application/autonomy/domainSubBodies.ts` |
| Experience write / body admit | `src/application/experience/*` |
| In-process mail / roles | `AgentMailbox.ts`, `AgentRoleSpec.ts`, team tools |
| Trust (operator ↔ tools) | `ApprovalLadder.ts`, outside grants |

Related: [Experience](experience.md) · [Autonomy](autonomy.md) · [Harness](harness.md) · [Individuation](individuation.md)

---

## Why a new protocol

Nested specialists inside one Kernel share memory and a worktree. That is **not** a mesh:

- no peer discovery across homes;
- no shared experience fabric with foreign admission;
- no election by published domain weight;
- no distributed fan-in channel that collapses to one executor commit.

Copying generic “multi-agent swarm” products would violate Barney’s laws (immutable core, quarantine graft, rare experience writes). SMP is Barney-native.

---

## Hard laws

1. **Core stays local and immutable** — only body/experience crosses the mesh, under quarantine.
2. **Foreign experience = graft** — always `quarantine → local proof / bodyAdmission`; never “trust the peer’s word”.
3. **One executor per quest** — others are advisors; no committee of executors.
4. **Role weight is measurable** — from published `DomainSubBody` / capability band, not LLM self-report.
5. **Arena ≠ memory** — the fast channel is ephemeral; Commons accepts only what passed admission.
6. **Samost stays personal** — the Self record is never a shared writable store; skills/lessons may federate.

---

## Three planes

| Plane | Job | Persistence |
|---|---|---|
| **Presence** | Find peers, join a circle | Heartbeat cards (TTL) |
| **Arena** | Fast quest stream → one commit | Append-only log per quest |
| **Commons** | Collective experience layer | Federated quarantine store |

```text
┌──────────── Presence (MeshCard heartbeat) ────────────┐
│  peer A ●────● peer B ●────● peer C                   │
└───────────────────────┬───────────────────────────────┘
                        │ QUEST_OPEN
                        ▼
┌──────────── Arena (fan-in to Executor) ───────────────┐
│  advisors: HINT / CAPSULE_OFFER / CHALLENGE           │
│  executor: PROBE / SOLUTION_DRAFT / COMMIT            │
└───────────────────────┬───────────────────────────────┘
                        │ admitGraft + bodyAdmission
                        ▼
┌──────────── Commons (optional publish) ───────────────┐
│  failure_rule / skill meta + source_mesh_id + hash    │
└───────────────────────────────────────────────────────┘
```

---

## Identity: MeshCard

Each node advertises a card (heartbeat every ~30–60s; expire after ~2–3 missed beats):

```text
mesh_id        stable network id (not only local agent_* uuid)
agent_id       local AgentId
endpoint       how to reach the arena/presence bus
task_class     operator/task class string
domains[]      { key, band, strength, skill_count, updated_at }
caps[]         graft_out | advise | execute
pubkey         optional attestation
home_epoch     body generation / home revision
```

`domains[]` is built with existing `buildDomainSubBodies` / `scoreDomainBand` — **published** scores, not prompt claims.

Joining a **MeshCircle** requires mutual accept plus an operator trust policy (e.g. trust peer in domain `shell|code|…`).

---

## Quest lifecycle

```text
OPEN → BIDDING → ELECTED → ARENA → COMMIT → (GRAFT_BACK?) → CLOSED
              ↘ SOLO / ABORT
```

| Phase | Who | What |
|---|---|---|
| `OPEN` | Herald (receiver or rotator) | `QUEST_OPEN{goal, domain_hint, budget}` |
| `BIDDING` | Every peer | `BID{domain_key, strength, band, evidence_refs, mode}` where `mode ∈ {execute, advise, abstain}` |
| `ELECTED` | Deterministic elect | Pick **Executor** + **Advisor set** |
| `ARENA` | Advisors + Executor | Fast typed messages; executor holds the act loop |
| `COMMIT` | Executor | Final solution + local review |
| `GRAFT_BACK` | Optional | Advisors may pull admitted capsules from Commons / executor offer |
| `CLOSED` | Protocol | Seal quest; drop arena cursor |

Hard timeouts (same spirit as idle watchdog): bidding seconds, arena from quest budget, commit deadline.

### Election (deterministic)

1. Consider bids with overlapping `domain_key` (from hint or goal tokens).
2. Prefer max published `strength`; then higher `band`; then more frozen skills in evidence; then lex `mesh_id`.
3. If all weak → `SOLO` (local only) or advise-only circle with no executor lease.
4. LLM must not vote on the role.

---

## Arena messages

Channel: `arena/{quest_id}` — append-only, causal/lamport clocks enough (no global total order required).

| Type | From | Meaning |
|---|---|---|
| `HINT` | advisor | Short fact, path, risk |
| `CAPSULE_OFFER` | advisor | Hash + meta (payload on pull) |
| `PROBE` | executor | Request experience on topic X |
| `EVIDENCE` | any | Pointer to test/log/path |
| `SOLUTION_DRAFT` | executor | Working draft |
| `CHALLENGE` / `NACK` | advisor | Regression / hole |
| `COMMIT` | executor | Seal act → local review |

**Consolidation for the executor:** context sees an `ArenaDigest` (top hints, accepted offers, open challenges) — not the raw flood into the LLM window.

Distributed stream = one log (file / SQLite / broker). “Became a solution” = only `COMMIT` plus the executor’s local review gates.

---

## Commons (collective experience)

Not a shared source of truth — a **federation of quarantine**:

```text
Advisor --CAPSULE_OFFER--> Executor
Executor --importCapsule / admitGraft--> local quarantine
local ZPD-3 / bodyAdmission
  ├─ admit  → optional COMMONS_PUBLISH (rule / skill meta)
  └─ reject → provenance only
```

Writable kinds (proposed default): **failure_rule** and **skill meta** after local admit, with `source_mesh_id` + content hash.

Readable as another recall shelf (`learned` + provenance `mesh:…`) feeding `bodyFastPath` / experience recall.

Episodes in Commons: optional later; Samost never.

---

## Trust

| Layer | Mechanism |
|---|---|
| Operator ↔ node | Existing ApprovalLadder / outside grants |
| Peer ↔ peer | Circle membership + domain-scoped trust policy |
| Capsule | Graft provenance + local re-proof (already encoded) |
| Reputation | Future: admit/reject ratios per `mesh_id` (not v1) |

No “execute on my behalf” without operator policy. No blind trust of peer strength claims without published domain cards + optional challenge.

---

## Transport (v1)

**Accepted:** shared folder bus (`BARNEY_MESH_DIR`). See [ADR-001](decisions/ADR-001-barney-mesh.md).

Gossip and brokers stay later migrations; message types do not change.

---

## What not to mix

| Anti-pattern | Why |
|---|---|
| Shared writable Samost | Breaks individuation |
| Multi-executor without election | Dilutes delivery |
| LLM elects the role | Violates measurable weight |
| Blind peer trust | Bypasses graft / body admit |
| Arena as durable memory | Context bloat, false “experience” |

---

## Implementation slices (v1 done)

1. SMP types + quest FSM — `src/application/mesh/questFsm.ts`
2. Presence + MeshCard — folder bus + 2s heartbeat when enabled
3. Election from published `DomainSubBody`
4. Arena log + `ArenaDigest` in DriveSolve; advisors park
5. `CAPSULE_OFFER` → `importCapsule` / `admitGraft` (quarantine)
6. Commons publish after local body admission (`failure_rule` / `skill_meta`)

---

## Relation to in-process team tools

`agent_spawn` / `agent_delegate` / mailbox remain the **single-home** path. SMP is for **multi-home** circles. A future bridge may map nested specialists onto Arena roles inside one home, still under one executor lease.

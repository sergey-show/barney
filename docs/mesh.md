# Barney Mesh protocol (SMP v1)

**English** · [Русский](mesh.ru.md)

Mesh connects instances with separate Barney home directories. Unlike `agent_spawn` and `agent_delegate`, the instances do not need to share a home or memory. They exchange files through a common directory.

```bash
export BARNEY_MESH_DIR=/path/to/shared
barney mesh status
```

Mesh is off by default. `BARNEY_MESH_DIR` takes precedence over `BARNEY_MESH=1`, which uses `<home>/mesh` for a local bus.

After a verified full solve, the elected executor publishes its masked final reply and closes the quest. A `SOLO` initiator closes its own quest without sharing the reply. Other nodes do not execute that quest.

Decision record: [ADR-001](decisions/ADR-001-barney-mesh.md).

## Transport and peer discovery

`FolderMeshBus` uses JSON files and an append-only JSONL log, not SQLite.

| Component | Purpose | Files |
|---|---|---|
| Presence | Discover peers | `presence/{meshId}.json`, `circle.json` |
| Arena | Track each quest, its messages and offered capsules | `quests/{questId}.json`, `arena/{questId}.jsonl`, `capsules/{hash}.json` |
| Commons | Share locally admitted lessons | `commons/{hash}.json` |

The kernel runs `tick()` every 2 seconds. `barney mesh status` also refreshes the local card. `peers()` excludes the local node and cards with invalid timestamps or heartbeats older than 90 seconds.

If `circle.json` is missing or `members` is empty, all remaining peers are visible. `barney mesh trust <meshId>` adds both the local and the specified ID to the shared list. Once the list is nonempty, `peers()` returns only listed peers. This filters discovery, not access to the folder or participation in an existing quest. Share the directory only with trusted instances.

## Enable a remote worker

By default a peer can offer advice but cannot start a job on another node. Run `barney mesh status` on the initiator to find its `meshId`. On the worker, replace `mesh_a` with that ID and leave the portal running:

```bash
BARNEY_MESH_DIR=/path/to/shared BARNEY_MESH_EXECUTE_FROM=mesh_a barney web
```

The worker reads the comma-separated list of initiators at startup. `mesh trust` does not grant permission to run jobs. The folder protocol does not authenticate IDs. Restrict write access to trusted participants and use a dedicated worker home. All readers of the folder can see goals, replies and shared capsules.

An idle worker claims an election once and runs the goal with its own model in a fresh worktree. Mesh does not copy the initiator's files or sync changes back. The worker can use basic file tools. Each shell command requires fresh approval on the worker and an OS sandbox with network mode `deny`. External research is disabled.

The initiator waits for `CLOSED` and shows the masked reply with the executor and quest IDs. It does not repeat the solve. Cancellation, timeout or an unverified remote turn aborts the quest in `ARENA`. A restarted worker does not replay a claimed turn.

## `MeshCard` fields

`buildMeshCard` derives `domains` from `buildDomainSubBodies`. The `MeshCard` type requires `protocol: "smp/1"`; `pubkey` is optional. Example:

```json
{
  "protocol": "smp/1",
  "meshId": "mesh_a",
  "agentId": "agent_a",
  "endpoint": "/path/to/shared",
  "taskClass": "python:pandas",
  "domains": [
    {
      "key": "python",
      "band": "strong",
      "strength": 0.85,
      "skillCount": 4,
      "frozenCount": 2,
      "updatedAt": "2026-12-22T10:00:00.000Z"
    }
  ],
  "caps": ["graft_out", "advise", "execute"],
  "homeEpoch": "0",
  "heartbeatAt": "2026-12-22T10:00:00.000Z"
}
```

## Quest lifecycle in the protocol

| Phase | Actor | Action |
|---|---|---|
| `OPEN` | Initiator (`herald`) | Set the goal, domain hint and time budget |
| `BIDDING` | Participants | Submit bids based on their published domain scores |
| `ELECTED` | Initiator | Select one executor and the advisors |
| `ARENA` | Advisors and executor | Exchange messages while the executor works |
| `COMMIT` | Executor | Record the final solution |
| `GRAFT_BACK` | Executor | Return eligible procedures to the initiator, if any |
| `CLOSED` | Protocol | Mark the quest complete |
| `ABORT` | Initiator or remote worker | End the quest without a verified result |

`DriveSolve` waits for the full top-level turn to be saved locally. It requires a successful final outcome, a passing review, no outstanding user request or failed SPI check, and a nonempty reply. A short-chat pass, correction, interruption or failed check does not commit or close the quest. Local sessions can stay open after a quest closes.

`MeshRuntime.finishVerified()` uses the original quest ID and goal. Only the elected executor can `commit()` in `ARENA` before the deadline. The quest stores the masked reply; the arena message carries up to 2,000 characters. The executor closes directly from `COMMIT` when it has no procedures to return. Otherwise it records `GRAFT_BACK` before `CLOSED`. The default deadline is 120 seconds after election.

Quest updates use short-lived lock directories under `quests/` and reread state before writing. The JSON quest record is authoritative. If the arena append or close fails after `COMMIT` was saved, the executor's next `tick()` restores a missing message and closes the quest. A failed Mesh write does not undo a saved local solve. A process killed while holding a lock can leave a `.lock` directory; remove it only after confirming no writer is active.

## Election and the solve path

`prepare()` joins an existing quest only for the exact same goal. Without one, it opens a quest only if peers are visible. Otherwise the solve stays local. The default bidding window is 8 seconds, but the initiator can elect earlier when the expected number of bids arrives. The model has no vote.

1. Consider bids whose `domainKey` overlaps the requested domain. Only `execute` bids compete for the role.
2. If there are none or all are weak (`band` is `weak`, `decay` or `unknown`, or `strength < 0.35`), the initiator works alone (`SOLO`).
3. Otherwise rank execution bids by descending `strength`, then `band` and `frozenCount`. Break ties by ascending `meshId`. Other matching bidders become advisors unless they chose `abstain`.

An automatic `execute` bid requires a live, visible initiator on the worker's local list. An advisor's `tick()` posts a hint and offers up to three `verified` or `frozen` skills with procedures. `DriveSolve` parks advisors and observers unless the initiator is waiting for a remote result. The executor checks available offers and receives an `ArenaDigest` with recent messages. An offer in the digest does not mean the capsule was accepted.

## Arena message types

| Type | Who can send it | Meaning |
|---|---|---|
| `HINT` | Advisor, initiator or executor | Short fact, path or risk |
| `CAPSULE_OFFER` | Advisor, initiator or executor | Capsule name, class and hash. The executor retrieves the contents separately by hash. |
| `PROBE` | Executor only | Request experience on a topic |
| `EVIDENCE` | Advisor, initiator or executor | Reference to a test, log or file |
| `SOLUTION_DRAFT` | Executor only | Working draft |
| `CHALLENGE` / `NACK` | Advisor, initiator or executor | Objection or regression report |
| `COMMIT` | Executor only | Final solution |

## Capsule import and Commons

`pullOffers()` reads capsules by hash and checks them with `admitGraft`. `importCapsule()` places accepted skills in local quarantine for further checks. Imports do not change the kernel or automatically publish to Commons.

For `GRAFT_BACK`, the executor returns up to three `verified` or `frozen` skills recorded as reused and named in the plan, reply or tool evidence. Each capsule contains the name, task class, source status and sanitized procedure. It excludes plugin files, environment and scores. After `CLOSED`, the initiator checks the author and content hashes, then applies its local admission rules. Accepted procedures go into quarantine without replacing local skills or entering `SkillsLock`. `receivedAt` means the initiator processed the batch, even if it rejected every capsule.

Separately, `DriveSolve` can publish a locally admitted failure rule (`failure_rule`) or skill metadata (`skill_meta`) when learning is enabled. Each entry includes `sourceMeshId` and a content `hash`. Commons excludes episodes and personal Self data.

## Code map

| Piece | Path |
|---|---|
| Types, FSM, election, arena, Commons | `src/application/mesh/*` |
| Folder bus | `src/infrastructure/mesh/FolderMeshBus.ts` |
| Runtime | `src/application/mesh/MeshRuntime.ts` |
| Capsule graft | `src/application/autonomy/capsuleGraft.ts` |
| Domain weights | `src/application/autonomy/domainSubBodies.ts` |

Related: [Experience](experience.md) · [Autonomy](autonomy.md) · [Harness](harness.md) · [Individuation](individuation.md)

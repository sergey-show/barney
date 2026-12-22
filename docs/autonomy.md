# Autonomy law

**English** · [Русский](autonomy.ru.md)

The agenda lets the agent practise recurring failures during idle time without an operator prompt. `Kernel.refreshAgenda` proposes local exercises. `Kernel.tick` decides whether to start one.

## Three layers

| Layer | Meaning | Source |
|---|---|---|
| Gap | At least two `fail` episodes of the same class with prediction error (`pe:1`), or a backlog entry with `count >= 2` | Latest 12 episodes and backlog entries in the latest 40 memory notes |
| Agenda item | Local ZPD-3 exercise with a reason and status `pending` | `proposeAgendaItem` |
| Autonomous run | `self_run` starts a separate session for the first pending item | `Kernel.tick` → `runAutonomyDrill` → `createRun` |

Code: `src/application/autonomy/agenda.ts`. Idle wiring: `idleTick.ts`, `Kernel.tick`.

## Scheduling conditions

Both sources exclude `general` and `aborted-unfinished`. `mergeAgenda` allows up to three pending items and only one pending or running item per class. After `done`, the same class cannot re-enter the agenda for 30 minutes.

The capability map informs the self-model. Neither a `blind` appraisal, a `self_run` recommendation nor an `inner_think` suggestion adds an item. A failure can count later if it meets the criteria above.

Idle work does not initiate a conversation with the operator. `Kernel.tick` skips idle work while the session service is busy. It withholds `self_run` if the most recently active open run is an operator task, excluding design sessions and autonomy exercises. Idle `study`, `self_run` and `inner_think` require a sealed design.

## What ZPD-3 checks

When the kernel creates an agenda item, `chooseZpdDepth` selects `full` or `soft`. The item stores this choice in `zpdDepth`. `runAutonomyDrill` marks the item `running` and runs it locally without handing it to Mesh. If the turn passes review and the ZPD-3 check, the kernel closes the session and marks the item `done`. Otherwise it marks the item `dropped`.

- **Full exercise.** Write `recovery-<class>.md` and `proof-<class>.py`. Run the script locally through the shell without network access. It must reproduce the failure, print `ZPD_PROOF fail=1`, apply the correction and print `ZPD_PROOF pass=1` on success.
- **Full check.** Run `python3 proof-<class>.py` as a standalone `shell` command in the worktree root. The kernel enables the sandbox with network access denied. If the OS sandbox is unavailable, the run cannot pass. `judgeZpd3Proof` checks the last direct invocation for exit code 0 and exact `stdout` lines in order: `fail` then `pass`. Both files must be nonempty and the script must match its contents at launch. The goal, model reply and `stderr` do not count. This confirms execution and output, not whether the script faithfully reproduces the failure.
- **Soft check.** The kernel reads `soft-zpd-<class>.json` and a nonempty recovery note from `recovery-<class>.md`. `judgeSoftZpd3` checks that the same [oracle](oracle.md) rejects the original result and accepts the correction under one matrix. No Python script is required.

Both modes require regular files of at most 200,000 bytes each. The kernel rejects symlinks and checks the proof before recording the learning outcome.

## Relation to experience

[Experience](experience.md) describes how recall, use and transfer are evaluated for skills in quarantine and recorded in SkillsLock. Agenda status is separate from skill evaluation.

During `dream`, the kernel may consolidate learned rules and sections below `# Learned`. The model cannot rewrite the base constitution above that heading.

## Idle order

`nextIdleWork` in `idleTick.ts` selects the first eligible action. Idle time starts at the most recent user message.

1. `seed_samost`
2. `board_to_existence`
3. `dream`
4. `plastic_sleep` after 20 minutes idle if maintenance is due, at least 45 minutes apart
5. `absorb_shadow`
6. `inner_think` while the open session has an armed wake, at least 5 minutes after the last `inner_think`
7. `self_run` for a pending item after 10 minutes idle and at least 10 minutes since the last start
8. `study` after 10 minutes idle and at least 15 minutes since the last idle study, if failure hints or Shadow supply a topic not already studied
9. `inner_think` after 5 minutes idle and at least 10 minutes since the last `inner_think`, if there are board entries, Shadow entries or failure hints
10. `adversarial_fuzz` after 12 minutes idle if a frozen skill is eligible

Index: [Docs](README.md).

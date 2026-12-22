# Individuation law

**English** · [Русский](individuation.ru.md)

Before acting, `appraiseSelf` compares the task with prior experience, Light and Shadow. It returns a verdict about the available experience and a recommended path. `DriveSolve` decides how to use that recommendation. The appraisal itself does not change the session state or schedule work.

## Definitions

- **Light** records skills, methods, tools and domains (`skill`, `method`, `tooling`, `domain`). Each entry needs references (`refs`). Saving a study note does not by itself add an entry.
- **Shadow** records failures, rejected or unused approaches, limits and gaps (`fail`, `rejected`, `unused`, `limit`, `blind`). `rejected` requires a change of approach. Shadow allows up to 12 active entries per kind. Light and Shadow together allow 40 active entries.
- **Samost** reflects this record. Skill records and the capability map remain the sources of performance data.

## Turn flow

On a full top-level turn with `recallExperience` enabled, `DriveSolve` records the deterministic appraisal as `self_appraisal`. Recognized greetings can skip this step or take the `competent` / `act` shortcut.

- `blind` indicates insufficient relevant experience. For example, the task is `fresh`, recall found nothing and there is no strong Light entry. `SolvePolicy.onBlind` recommends `study` by default, or `act` or `self_run`. A `self_run` recommendation neither starts an exercise nor adds an agenda item.
- `constrained` means limits dominate without strong Light. `onConstrained` selects `park` or `act`. `park` prompts the model to narrow the request or wait for permission. It does not pause the session automatically.
- `competent` and `partial` normally recommend `act`. With `conflictMethods` and at least two strong Light entries, `appraiseSelf` can recommend `fork` for `partial`, depending on `onConflict`. The current `DriveSolve` call does not supply that flag. A `fork` instruction in the prompt would not create a branch.

## When study runs

`DriveSolve` forces research before acting on a `study` recommendation only if `SolvePolicy.researchOn` includes `new_task_class`. It sets `short=false` and `needResearch=true`. Independently, `shouldForceTaskStudy` can set the same flags for `fresh` tasks with no recall hit under the same policy, even before appraisal. The greeting exception also applies to this check.

After forced research, `study_write` records a note and up to five provisional rules only if `learnBody` is enabled. A brief shorter than 40 characters after normalization is skipped. Idle `study` uses a separate schedule and chooses a topic from failure hints or Shadow.

## Code

- Types, store, appraisal: `src/application/psyche/individuation.ts`
- Turn handling and study: `DriveSolve`, `src/application/experience/taskStudy.ts`
- `Kernel` prunes the ledger during `plastic_sleep`
- Policy: `SolvePolicy.onBlind`, `onConstrained`, `onConflict`, `approvalMode`, `riskReviewStrict`
- Operator changes to command permissions can enter Light as `tooling` with `policy:` references. [Harness](harness.md)

## Relation

1. [Experience](experience.md): recording, recalling and transferring skills
2. [Autonomy](autonomy.md): only repeated failures with `pe:1` or backlog entries with `count >= 2` can supply agenda items
3. [Plasticity](plasticity.md): pruning and comparing skills
4. [Harness](harness.md): permission changes and risks to external state

Index: [Docs](README.md).

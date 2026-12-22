# Plasticity law

**English** · [Русский](plasticity.ru.md)

Plasticity updates skill weights and rules in the agent's body without modifying the kernel.

`reconsolidateSkill` increases the weight of a recalled skill when the agent uses it and the task succeeds. It does not require `recall_helped=1`. A successful task alone cannot establish whether recall changed the outcome.

The four-hand evaluation tests that question separately. It sets `recall_helped=1` when `kernel-test` uses recalled experience and passes while `kernel-fresh` fails. Without this comparison the marker can remain `?`.

## Mechanisms

| Mechanism | Behaviour |
|---|---|
| Hebbian utility | `strength + 0.15 × wins + 0.35 × transfers − 0.25 × fails − ageInDays / 30` |
| Reconsolidation | For a recalled, non-archived skill, `strength` changes by `+0.12` on use and success, `−0.18` on use and failure, or `−0.04` if unused. It stays between 0 and 1. |
| Metaplasticity | Frustration, gaps and repeated failures increase `plasticWritePressure`. |
| Pruning and archiving | Idle maintenance considers status, age and utility. Frozen skills are exempt from archiving. |
| Duel | Compare two skills of the same class and mode by utility. The loser becomes `deprecated`. |
| Environment binding | `filterSkillsForRecall` excludes skills incompatible with the host environment. |
| Unfreeze | A `frozen` skill can return to `verified` after at least three failures if failures outnumber wins. |

Code: `src/application/plasticity/plasticity.ts`.
`plastic_sleep` can run after 20 minutes idle, at least 45 minutes apart, when `needsPlasticSleep` reports work.

## Relation to other laws

[Experience](experience.md) describes recall and transfer to new tasks. [Autonomy](autonomy.md) describes how the kernel schedules maintenance alongside agenda work.

## Related checks

| Check | Implementation |
|---|---|
| Prediction error | `predictionError.ts` |
| Admission of external records | `bodyAdmission.ts` |
| Top-k by weight times similarity | `weightedRecall.ts` |
| Procedural skill | `LessonTrail.procedure` |
| Dream merge | `mergeFailureRules` |
| Effect of recall (`recall_helped`) | `fourHandRunner.ts` |
| Spaced retention | `spacedTransfer.ts` |
| Secret removal | `secretSanitize.ts` |

Index: [Docs](README.md).

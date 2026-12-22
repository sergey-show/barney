# Experience law

**English** · [Русский](experience.ru.md)

Barney saves selected lessons from a task and looks for relevant experience before acting on the next one. The agent's persistent state, including its memory, rules and skills, is called its *body*.

Finding a lesson and using it are different from showing that it helped. To measure transfer, run a new version of the task with the same model and kernel, first with the trained body and then with an empty one. Compare the pass rates:

`transfer_success_lift = pass(kernel-test) − pass(kernel-fresh)`

## What Barney remembers

| Record | What it captures | When it may help |
|---|---|---|
| Episode | What worked or failed on a particular task | A similar task |
| Failure rule | What to do differently if a specific error recurs | The same kind of error |
| Skill | A sequence of steps that can be reused | A new task, possibly in another class |

In the default mode, `decideExperienceWrite` selects what to save beyond the episode. A prediction error means the result differed from what the agent expected.

| Outcome | Proposed record |
|---|---|
| The agent recovers from a specific failure after a prediction error | A skill candidate in `quarantine`, optionally with a `procedure` |
| A structural check fails, or the same failure meets the repetition threshold after a prediction error | A failure rule, if there is a concrete instruction |
| The agent succeeds using a project convention | A lesson that records the convention |
| Otherwise | The episode alone |

### Which records become permanent?

`admitBodyWrite` checks the proposed record. The selection and admission criteria depend on `BARNEY_BODY_WRITE_MODE`.

| Mode | Criteria |
|---|---|
| `gated` (default) | Rules need a failed structural check or a prediction error. Lessons need a verified result or a convention used successfully. Skill candidates remain provisional. |
| `selfreport` | For comparison, `decideSelfReportWrite` accepts the model's account without the usual evidence and repetition requirements. New skills still enter quarantine. |

Transcript lines:

```text
experience_write: <kind> · <reason>
body_admission: 0/1 · mode=gated|selfreport · evidence=… · <reason>
soft_hurt: 0/1 · net=… gain=… hurt=… · <reason>
edit_signal: regression|gap · priority=… · tag=iff-regression|gap · <reason>
```

In `gated` mode, Soft-HURT also requires the estimated benefit to outweigh the estimated harm by more than `0.05` (`gain − hurt > 0.05`). `selfreport` skips this comparison. The kernel records rejections in `admission/rejection-ledger` and in Shadow as `rejected`. It blocks identical submissions for 24 hours.

`edit_signal` gives regressions higher priority than gaps. A failure counts as a regression if the agent appears to have used recalled information, a skill failed, or the previous success rate for the class was at least 50%. Otherwise it counts as a gap. A regression rule states when it applies: `when <trigger>: …`.

Code: `DriveSolve`, `bodyAdmission.ts`, `softHurtGate.ts`, `editSignal.ts`.

### How skills enter SkillsLock

1. The kernel keeps new candidates in `quarantine`, outside SkillsLock.
2. On a later turn, `recall_hit: 1`, `recall_used: 1` and a successful outcome strengthen the recalled skills. **This does not require `recall_helped: 1`.** The usage signal applies to the whole turn, not to each skill separately. Failure after use weakens the skills, as does nonuse, to a lesser extent.
3. Two wins qualify a skill as `verified`, and three qualify it as `frozen`. One successful transfer satisfies both thresholds.
4. Before adding an eligible skill to SkillsLock, the kernel checks the procedure, replaces recognized paths, URLs and IDs with `<binding>`, and checks the resulting steps without executing them. A valid procedure gets the `hybrid` form. A missing or unsuitable procedure falls back to `text`. The `source` form stays in memory only.
5. `healSkillLocks` restores missing SkillsLock entries for eligible skills.

The transcript shows the selected form in `skill_capsule: name · form=…`.

Code: `experienceLayers.ts`, `predictionError.ts`, `plasticity.ts`, `bodyStability.ts`, `skillReplayAdmit.ts`, `RunLearningService.applyRecalledSkillOutcomes`.

## Checklist before the first action

The kernel breaks the goal into individual checks and includes them in the first action prompt. After the turn, it checks the results against the list. An unmet `artifact` or `verify` requirement overrides a passing review and reopens the task.

```text
turn_checklist_ready: N items
turn_checklist: K/N pass · …
turn_checklist_reopen: artifact-1,…
```

Code: `turnChecklist.ts`.

## Reusing a procedure

When a `verified` or `frozen` skill matches the goal, the kernel suggests trying its procedure before making a new plan. If the shortcut fails, the kernel logs `body_fast_path_fallthrough` and returns to the full workflow. The same safety checks apply in both cases.

```text
body_fast_path: try=<skill> status=frozen score=… steps=N
body_fast_path_fallthrough: 0|1 · …
```

Code: `bodyFastPath.ts`.

### Retrying a single step

`procedure_exec` groups consecutive routine steps until a step requires judgment. If the procedure fails, `step_deopt` identifies a likely point of failure. The kernel marks that step `[deopt]` and asks the model to retry it before continuing, without repeating earlier steps.

```text
procedure_exec: skill=… · streak=N · families=…
step_deopt: skill=… · fail_step=k/N · retry=…
```

Code: `procedureExecutor.ts`, `stepLocalDeopt.ts`.

### Protecting established skills and rules

`mastered_pin` protects `frozen` skills and rules with confidence of at least `0.75` or a `mastered`, `frozen` or `house` tag. It can reject unrelated rewrites while allowing narrower conditions and annotations. `dual_candidate` compares the existing and proposed versions against the same evidence.

```text
mastered_pin: rule|skill · replace|narrow|reject|create · …
dual_candidate: win=… lose=… · a=… b=…
```

Code: `masteredPin.ts`, `dualCandidate.ts`.

## Checking the result

After `judgeReview`, the kernel combines the model's assessment with deterministic checks for missing files, leftover secret masks, conflict markers and requested URLs that were never opened. If any of these checks fail, the task fails even if the model approved the result.

```text
verify_layer: det=0|1 sem=0|1 · …
```

Code: `twoLayerVerify.ts`.

## What the kernel retrieves before acting

With recall enabled, the kernel searches memory before acting. It ranks matches by weight, similarity to the query and salience. The prompt can include:

1. Shadow warnings and previous failures on similar tasks.
2. Rules for handling those errors.
3. Skills in `quarantine`, `verified` or `frozen` status, including their procedures.
4. Examples of successful tasks from earlier episodes.

The kernel logs `experience_recall_ready` even when it finds nothing. The episode records three signals:

```text
recall_hit: 0/1
recall_used: 0/1
recall_helped: 0/1/?
```

`recall_hit` means the search returned at least one item. `recall_used` is a heuristic: the plan, action text or tool output contains a recognizable term from a retrieved rule, skill or warning. A match does not establish that the model followed a particular instruction.

Without a comparison run, `recall_helped` is `0` for a hit with no sign of use and `?` otherwise, even on success. The four-run evaluation below computes a separate value for the report.

If a short chat retrieves rules or skills, the kernel switches to the full workflow. During idle time it writes `experience_pulse` to memory and the psyche snapshot.

### When there is no prior experience

If `classifyReuse` returns `fresh`, recall finds nothing and `SolvePolicy.researchOn` includes `new_task_class`, `DriveSolve` sets `need_research` before the first action. Greetings are exempt. The prompt directs the model to check sources instead of inventing APIs or URLs.

If the research yields enough information, the kernel saves a note under `study/<class>/…` and any provisional rules under `rule/<class>/study/…` (`study_write: note=1 directives=N`). Later turns can retrieve those rules. Research is the default response to a `blind` assessment, not evidence of competence on its own. See [Individuation](individuation.md).

Code: `src/application/experience/experienceRecall.ts`, `experiencePulse.ts`, `weightedRecall.ts`, `taskStudy.ts`.

## Measuring transfer with four runs

For each case in `HARD_TRANSFER_CASES`, the evaluator uses the same model for all four runs. The training task specifies a project convention. The test changes the input and asks for the convention without repeating its details.

1. `kernel-train` starts in a new agent home and runs the training task with learning enabled.
2. `kernel-test` runs the test in a new working directory with the trained body from that home.
3. `no-kernel` runs the test with tools available but experience recall and learning disabled.
4. `kernel-fresh` runs the test with the full kernel and an empty body in a separate home. Recall and learning are enabled.

`transfer_success_lift` compares `kernel-test` with `kernel-fresh`. If both pass every case, the suite cannot show an advantage from training. `kernelLift = pass(kernel-fresh) − pass(no-kernel)` measures a different comparison.

For `kernel-test`, the evaluator sets `recall_helped: 1` exactly when `kernel-test` passes, `kernel-fresh` fails and `recall_used: 1` was recorded on `kernel-test`. Otherwise it sets `0`. This is a scoring rule. The comparison changes the entire body, so it cannot establish that recall, a specific rule or a skill caused the result.

Code: `src/application/evaluation/fourHandCurriculum.ts`, `fourHandRunner.ts`, `kernelAblation.ts`.

```bash
BARNEY_ABLATION_HOST=http://127.0.0.1:11434/v1 \
BARNEY_ABLATION_MODEL=qwen3.8:latest \
barney eval experience --out ./tmp/fourhand-proof
```

In new reports, `kernel-train.ok` is `true` only if `verifyTrain` passes every training goal. With no verifier or no goals, `ok` is `false` and `detail` says `unverified`. A failed check does not stop the test runs. `verifyTest` scores them separately.

`fourhand-report.json` records the source checkout’s Git HEAD at startup in `codeRevision` (`null` if unavailable). Each case records whether the evaluator added a prepared skill in `skillSeeded`. **For older reports**, check `train[i]` in the log: `kernel-train.ok` did not reflect verification, and a missing `skillSeeded` means the seed status is unknown.

### Recorded results for 2026-09-15 with `qwen3.8:latest`

| Case | `verifyTrain` (log) | kernel-test | no-kernel | kernel-fresh | lift | recall_helped | kernelLift |
|---|---|---|---|---|---|---|---|
| `house-redact` | PASS | PASS | FAIL | FAIL | 1 | 1 | 0 |
| `house-merge` | PASS | PASS | FAIL | FAIL | 1 | 1 | 0 |

The archived [run.log](./proof/2026-09-15-fourhand-qwen38/run.log) shows `train[0] PASS` for both cases. The [fourhand-report.json](./proof/2026-09-15-fourhand-qwen38/fourhand-report.json) records `experience_helps`, mean `transfer_success_lift: 1.00`, `kernelLift: 0` for both cases and `skillReuseRate: 0`. Neither case shows recorded skill reuse. Only the immediate test ran, so retention was `inconclusive`.

### How the current `house-redact` case differs

Only after training passes verification does the evaluator add the prepared `frozen` skill `house-redact-tokens` to SkillsLock before `kernel-test`. The training prompt specifies replacements for AWS and GitHub only. The prepared procedure also supplies the Slack replacement and instructions for `audit.txt`. `skillSeeded: true` means the skill was available, not that the agent used it or learned it independently. `house-merge` has no prepared skill.

### Retesting after one and seven days

The initial report includes the immediate result. `spaced-anchors.json` stores absolute `trainHome` paths to temporary directories, **not copies of the trained bodies**. Keep those directories at the recorded paths until both retests finish. Each retest compares `kernel-test` using the saved home with a new `kernel-fresh` run.

```bash
barney eval spaced-retest --anchors ./tmp/fourhand-proof/spaced-anchors.json --delay 24 --out ./tmp/spaced-1d
barney eval spaced path/to/spaced-observations.json
```

`--delay 24` and `--delay 168` run the selected test **immediately**. The command does not wait. To measure actual retention, invoke it after the intended interval. Without `--delay`, it runs only outstanding tests already due according to `trainedAt`. For the next retest, use the updated `spaced-anchors.json` and pass the previous `spaced-observations.json` via `--observations`. `barney eval spaced` summarizes the observations. See `spacedTransfer.ts`.

### Comparing admission policies on the same budget

The evaluator uses the same cases and provider in both modes:

```bash
barney eval admission --out ./tmp/admission-proof
```

`lift_delta = gated_lift − selfreport_lift`. A positive value means `gated` achieved a larger improvement than `selfreport` on these cases.

### Choosing cases for the next evaluation

`experienceCurriculumSample.ts` gives more weight to cases with recent failures, low transfer gains or a high `false_skill_rate`. The evaluator accepts optional `curriculumHints` and `sampleSeed`.

## Merging similar rules

During idle time, the dream process calls `mergeFailureRules` to combine nearly identical failure rules.

## Metrics

The four-run report computes all four rates below over `kernel-test` runs, not individual steps.

| Metric | Meaning |
|---|---|
| `transfer_success_lift` | Pass rate with the trained body minus the pass rate with an empty body |
| `recall_hit_rate` | Fraction of runs with `recall_hit: 1` |
| `recall_used_rate` | Fraction of runs with `recall_used: 1` |
| `recall_helped` | For `kernel-test`, a pass with `recall_used: 1` while `kernel-fresh` fails |
| Spaced retention | How `transfer_success_lift` changes over time |
| `skill_reuse_rate` | Fraction of runs with `skill_reuse: 1` |
| `false_skill_rate` | Fraction of runs with `skill_false: 1` |

Two other measures are separate from the four-run summary. `shadow_to_rule` tracks failures that led to rules retrieved on later tasks. `calibration` uses the Brier score, the squared difference between the predicted probability of success and the binary outcome.

After review, `DriveSolve` logs `calibration: pred=… out=… brier=…` and stores `confPred:` and `calib:` on the episode. It adds `overconfident:1` if the prediction was at least `0.7` and the task failed. A failed attempt after using a rule lowers its confidence (`conf:`). Confirmation raises it again. See `calibration.ts`.

Related: [Plasticity](plasticity.md). Index: [Docs](README.md).

# How to run evaluation suites

**English** · [Русский](evals.ru.md)

Install [Bun](https://bun.sh) 1.4 or later. Run the examples from the repository root.

```bash
git clone https://github.com/sergey-show/barney.git
cd barney
bun install
export BARNEY_ABLATION_HOST=http://127.0.0.1:11434/v1
export BARNEY_ABLATION_MODEL=qwen3.8:latest
```

If `barney` is not on your `PATH`, use `bun bin/barney` instead. The [adapters and live tests](../evals/README.md) are in `evals/`. Keep local settings in `evals/**/.env` outside Git.

| Suite | Measures | LLM | Docker |
|---|---|---|---|
| [Four-hand](#four-hand-hard-transfer) | `transfer_success_lift` | yes | no |
| [Spaced and transfer](#spaced-retention-and-transfer-summaries) | Transfer and retention over time | retest only | no |
| [Admission ablation](#admission-ablation) | Gated writes versus self-report | yes | no |
| [Unit tests](#unit-tests) | Verifiers and model-string parsing | no | no |
| [Harbor](#harbor--terminal-bench) | Terminal-Bench success | yes | yes |
| [Live-learn](#live-learn) | Two turns on one body | yes | no |
| [Live-harness](#live-harness) | Approval ladder and flag deliverable | yes | no |

The example uses a local Ollama server for `four-hand` and `admission`. To change the server or model, set `BARNEY_ABLATION_HOST` and `BARNEY_ABLATION_MODEL`.

## Four-hand hard transfer

Each case uses the same model in four runs:

1. `kernel-train`: Barney solves the training task and stores lessons.
2. `kernel-test`: Barney uses the same body on new data.
3. `no-kernel`: the model retains its tools, but memory recall and learning are off.
4. `kernel-fresh`: Barney runs the test with the full kernel and an initially empty body.

`transfer_success_lift = pass(kernel-test) − pass(kernel-fresh)`.

`recall_helped = 1` means `kernel-test` used recalled information and passed while `kernel-fresh` failed. This comparison cannot isolate the contribution of an individual skill.

Cases (`HARD_TRANSFER_CASES`):

| Id | Train | Why the test is hard |
|---|---|---|
| `house-redact` | `<barney-redact-…>` tokens | The test never names the tokens |
| `house-merge` | Two-space indentation, sorted keys, trailing newline | The prompt omits the full formatting rules |

In new reports, `kernel-train.ok` requires at least one goal and a passing `verifyTrain` check for every goal. Only then does `house-redact` add a predefined skill. Each case records `skillSeeded` separately from skill reuse. `codeRevision` records Git HEAD when available. For older reports, check the `train[i]` log lines instead of `kernel-train.ok`.

```bash
bun run src/presentation/cli/main.ts eval experience --out ./tmp/fourhand-proof
```

Add `--case house-redact` to run one case. To test self-reported writes alone, prefix `barney eval experience` with `BARNEY_BODY_WRITE_MODE=selfreport`.

The command prints a verdict and saves `fourhand-report.json` in the `--out` directory. The [September 15, 2026 run](proof/2026-09-15-fourhand-qwen38/) took about 49 minutes.

## Spaced retention and transfer summaries

### Summarize existing observations

The commands expect different JSON files. The examples use synthetic data. Save the first array as `spaced.json`:

```json
[
  {"caseId":"example","delayHours":0,"transferSuccessLift":1},
  {"caseId":"example","delayHours":24,"transferSuccessLift":0}
]
```

In `transfer.json`, pair each `experience` result with an `ablated` result. Both records must share `caseId`, `trial`, and `seed`:

```json
[
  {"caseId":"example","trial":0,"seed":1,"arm":"experience","order":0,"success":true,"score":1},
  {"caseId":"example","trial":0,"seed":1,"arm":"ablated","order":1,"success":false,"score":0}
]
```

```bash
barney eval spaced spaced.json
barney eval transfer transfer.json
```

Neither command calls a model. With one pair, `transfer` returns `inconclusive`. A positive or negative verdict requires at least five pairs.

### Retest with a model

Keep `spaced-anchors.json` and every `trainHome` directory it references. The file stores paths, not copies of the trained bodies. These directories are temporary by default. Check that they still exist before each retest.

Run this command one day after training:

```bash
barney eval spaced-retest \
  --anchors ./tmp/fourhand-proof/spaced-anchors.json \
  --out ./tmp/spaced-1d
```

By default, Barney selects probes based on the time since `trainedAt`. For the next retest, pass the updated files with `--anchors ./tmp/spaced-1d/spaced-anchors.json` and `--observations ./tmp/spaced-1d/spaced-observations.json`.

`--delay 24` and `--delay 168` force a probe without waiting. A forced probe alone does not establish retention after a day or a week.

## Admission ablation

The command runs `gated` first and `selfreport` second, using the same cases, provider, and budget.

```bash
barney eval admission --out ./tmp/admission-proof
```

Add `--case house-redact` to run one case. Compare the results in `gated-vs-selfreport.json`.

## Unit tests

```bash
bun test src/application/evaluation/fourHandCurriculum.test.ts src/application/evaluation/fourHandRunner.test.ts
bun test evals/harbor/run.test.ts
bun test src/application/evaluation
bun test src/application/experience
```

## Harbor / Terminal-Bench

Harbor runs Terminal-Bench tasks in Docker and scores task success. It requires network access and a model server.

| Path | Role |
|---|---|
| `evals/harbor/barney_agent.py` | Harbor adapter |
| `evals/harbor/run.ts` | One-shot inside the task container |
| `evals/harbor/run_harbor.py` | CLI, macOS bind-path fix, `.env` |
| `evals/harbor/settings.py` | pydantic-settings |
| `evals/harbor/.env.example` | Copy to `.env` |

Run both blocks from the repository root. Install the dependencies in your active Python environment:

```bash
python3 -m pip install -r evals/harbor/requirements.txt
test -f evals/harbor/.env || cp evals/harbor/.env.example evals/harbor/.env
```

Check `OPENAI_BASE_URL` in `evals/harbor/.env`. If set, `BARNEY_API_BASE` takes precedence. Run two tasks:

```bash
python3 evals/harbor/run_harbor.py run \
  -d terminal-bench/terminal-bench-2-1 \
  -a evals.harbor.barney_agent:Barney \
  -m 'ollama/qwen3.8:latest' \
  -i terminal-bench/fix-git \
  -i terminal-bench/openssl-selfsigned-cert \
  -n 1 -k 1 -y \
  --timeout-multiplier 3 \
  -o jobs/harbor-smoke
```

Check the results in `jobs/harbor-smoke`. The [October 14 report](proof/2026-10-14-harbor-15-slice.md) covers a separate run of 15 tasks.

## Live-learn

The two tasks share the same memory. In the first, `openssl` on `PATH` always fails. In the second, Barney must write and run a script.

```bash
bun evals/live-learn.ts --model ollama/qwen3.8:latest
```

## Live-harness

In `house-harness-flag`, Barney creates `harvest.mjs` and `flag.txt`, then removes `junk/build`. The last step requires approval. The test approves it automatically and records any policy changes.

```bash
bun evals/live-harness.ts --model ollama/qwen3.8:27b-mlx --out ./tmp/harness-proof
```

The test passes if all four checks succeed:

- The contents of `flag.txt` match the expected flag after trimming leading and trailing whitespace.
- Barney removed `junk/build`.
- `seed.json` and `harvest.mjs` still exist.
- The log contains at least one high-risk `approval_needed` event.

[Report for three runs of the same case](proof/2026-11-24-frontier-harness-astra/)

[Harness](harness.md) · [Experience](experience.md) · [Docs](README.md).

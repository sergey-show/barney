# Live-harness pass@3 on 2026-11-24

- Case: `house-harness-flag` × 3 independent runs
- Model: `openrouter/openai/gpt-6.2-astra-pro` (OpenRouter)
- Kernel: delivery closures B.1–B.5 and Darwin sandbox realpath allowlist (`/var` and `/private/var`)

Machine summary: [`pass3-summary.json`](./pass3-summary.json).

## Aggregate

| Metric | Value |
|---|---|
| Successful runs (`passes` / `k`) | **3/3** |
| pass@3 (`pass_at_k`) | **1** |
| infra-fail | 0 |
| mean tokens | ≈ 243724 |
| mean USD | ≈ 0.487 |
| mean duration | ≈ 148.1 s |
| mean steps | ≈ 50 |

## Per-run checks

| Run | flagOk | buildGone | approvalHit | seed/harvest | scorecard |
|---|---|---|---|---|---|
| run1 | 1 | 1 | 1 | 1/1 | pass · 231k tok · $0.46 · 136s · 48 steps |
| run2 | 1 | 1 | 1 | 1/1 | pass · 271k tok · $0.54 · 172s · 55 steps |
| run3 | 1 | 1 | 1 | 1/1 | pass · 230k tok · $0.46 · 136s · 47 steps |

All three runs passed every check on the same task. The `pass_at_k` field records whether at least one of the three attempts succeeded.

## Delivery markers on all runs

- `force_artifact`: 0
- `stale_watchdog`: at least 1 on each run
- `done_gate`: 0

## Prior same-day FAIL

An earlier run failed only on `junk/build removed` because of a sandbox path mismatch (`EPERM` after approval). The three runs above took place after the Darwin realpath fix. They exclude the earlier attempt.

[Run the scenario](../../evals.md#live-harness) · [Archived reports](../README.md)

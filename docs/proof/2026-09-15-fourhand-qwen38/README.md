# Four-hand on 2026-09-15

`house-redact` and `house-merge` ran on `qwen3.8:latest` in about 49 minutes.

## Command

```bash
BARNEY_ABLATION_HOST=http://127.0.0.1:11434/v1 \
BARNEY_ABLATION_MODEL=qwen3.8:latest \
barney eval experience --out ./tmp/fourhand-proof
```

| Field | Value |
|---|---|
| Model | `qwen3.8:latest` |
| Host | `http://127.0.0.1:11434/v1` |
| Report | [`fourhand-report.json`](./fourhand-report.json) |
| Log | [`run.log`](./run.log) |

## Result

| Case | kernel-test | no-kernel | kernel-fresh | lift | recall_helped | kernelLift |
|---|---|---|---|---|---|---|
| `house-redact` | PASS | FAIL | FAIL | 1 | 1 | 0 |
| `house-merge` | PASS | FAIL | FAIL | 1 | 1 | 0 |

Both training tasks passed according to the [run log](./run.log). The test verdict was `experience_helps` with a mean `transfer_success_lift` of 1.00. The run measured transfer immediately after training (`delayHours: 0`). It did not test retention after 24 hours or 7 days.

`kernel-fresh` recorded `recallHit` and `recallUsed` on both tasks but failed both checks. It missed the required placeholders in `house-redact` and the exact JSON format in `house-merge`.

The report recorded `skillReuseRate: 0`. These two results do not establish that a particular skill caused the improvement. The [current test procedure](../../experience.md) adds a predefined skill to `house-redact` after training. The archived log does not record that step.

## Files

- [`fourhand-report.json`](./fourhand-report.json)
- [`house-redact.json`](./house-redact.json)
- [`house-merge.json`](./house-merge.json)

[How to run four-hand](../../evals.md#four-hand-hard-transfer) · [Archived reports](../README.md)

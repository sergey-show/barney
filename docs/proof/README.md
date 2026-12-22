# Saved measurement reports

**English** · [Русский](README.ru.md)

Each report describes a specific run. The suites measure different outcomes, so their scores are not directly comparable.

| Run | Date | Model | Result |
|---|---|---|---|
| [Four-hand](./2026-09-15-fourhand-qwen38/) | 2026-09-15 | `qwen3.8:latest` | `experience_helps`, mean lift 1.00 on two tasks immediately after training |
| [Harbor 15-task slice](./2026-10-14-harbor-15-slice.md) | 2026-10-14 | `qwen3.8` | 7 passes, 6 failures, 2 unscored due to setup errors |
| [Live-harness pass@3](./2026-11-24-frontier-harness-astra/) | 2026-11-24 | `openrouter/openai/gpt-6.2-astra-pro` | 3/3 successful runs of one task, `pass_at_k = 1` |

[Run the tests](../evals.md) · [Interpret the transfer metrics](../experience.md)

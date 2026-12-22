# Evaluation adapters

[Run the evaluation suites](../docs/evals.md) · [Инструкция на русском](../docs/evals.ru.md)

Run the commands from the repository root after `bun install`. The [evaluation code](../src/application/evaluation/) uses the adapters and live tests in this directory.

| Command or path | Purpose |
|---|---|
| `barney eval experience` | Compare trained and fresh bodies on two transfer tasks |
| `harbor/` | [Run Terminal-Bench tasks in Docker](../docs/evals.md#harbor--terminal-bench) |
| `live-learn.ts` | Two turns on one body |
| `live-harness.ts` | Approval ladder and flag (`house-harness-flag`) |
| `harbor/run.test.ts` | Model-string unit tests |

The examples require a running model server. Neither command needs a Harbor `.env` file.

```bash
BARNEY_ABLATION_HOST=http://127.0.0.1:11434/v1 \
BARNEY_ABLATION_MODEL=qwen3.8:latest \
bun run src/presentation/cli/main.ts eval experience --out ./tmp/fourhand-proof

bun evals/live-harness.ts --model ollama/qwen3.8:27b-mlx --out ./tmp/harness-proof
```

`evals/**/.env` and `jobs/` stay local.

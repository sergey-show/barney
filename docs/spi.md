# SPI body providers

**English** · [Русский](spi.ru.md)

SPI lets providers run checks through two kernel ports, `verify` and `diagnose`, without changing `src/`. If the task does not need a port, write a skill or plugin.

Adding a port requires a kernel release. Agents cannot register new port IDs.

## Port contracts

| Port | Purpose | How it runs |
|---|---|---|
| `verify` | Check the worktree | After a passing review or through `provider_verify` |
| `diagnose` | Report project diagnostics | The `diagnose` tool runs providers and requests local `tsc` diagnostics |

Both ports support `invoke.kind: "shell"` in v1. The adapter runs `/bin/sh` in the worktree with network access denied. If the OS sandbox is unavailable, the script cannot run, regardless of the session sandbox setting. Exit code `0` means success. The default timeout is 30 seconds; `timeoutSec` is clamped to 5 to 120 seconds.

## Provider directory

```text
~/.barney/providers/<name>/
  provider.json
  verify.sh
```

`provider.json`:

```json
{
  "name": "house-token-check",
  "version": "1",
  "port": "verify",
  "apiVersion": 1,
  "status": "quarantine",
  "description": "Check for required redaction tokens",
  "invoke": { "kind": "shell", "command": "./verify.sh", "timeoutSec": 30 },
  "wins": 0,
  "transfers": 0,
  "fails": 0
}
```

## Creating and updating a provider

Before `provider_write`, call `provider_list` to inspect existing providers. The check requires `listedBody`, which `plugin_list`, `skill_list` or `mcp_list` also sets. Research is not required for SPI writes.

For a new provider, the manifest parser accepts a recognized `status` and supplied counters. A missing or unknown status defaults to `quarantine`, and missing counters default to zero. If `provider_write` cannot parse `provider.json`, it falls back to a `verify` provider using `./verify.sh` with a 30-second timeout. Check the saved manifest with `provider_read`.

For an existing provider, `provider_write` applies different rules to the manifest and other files:

- It allows rewriting `provider.json` only if `status` is `quarantine`, `wins === 0` and `transfers === 0`. The value of `fails` does not matter. Even one win blocks the entire manifest rewrite, as do `verified`, `frozen`, `deprecated` and `archived`.
- An allowed rewrite preserves `status`, `wins`, `transfers`, `fails` and `frozenAt`. Exams can still update the stored results without changing `port` or `invoke`.
- Only `frozen` blocks writes to other files, including `verify.sh`.

## Exams and activation

`provider_exam` runs a named provider even in quarantine. Each success increments `wins` and, with `transfer=true`, `transfers`. A failure increments `fails` without changing the status. Normal runs do not update exam counters.

After a success, `graduateProviderStatus` checks both transitions in order:

1. `quarantine` to `verified` if `wins >= 2` or `transfers >= 1`.
2. `verified` to `frozen` if `wins >= 3` or `transfers >= 1`.

One successful transfer can therefore take a provider directly from `quarantine` to `frozen` in a single exam.

Normal runs require `apiVersion === 1` and status `verified` or `frozen` on the requested port. After a passing review, `DriveSolve` logs `spi_verify:` results. A failed check can change the review to `fail` and trigger another attempt even without `BARNEY_SPI_AFFECTS_OUTCOME=1`. That flag additionally sets `outcomeOk` to `false` if the final SPI result is a failure.

## Script environment

- `BARNEY_SPI_PROVIDER`
- `BARNEY_SPI_PORT`
- `BARNEY_SPI_GOAL`
- `BARNEY_SPI_WORKTREE`

## Tools

| Tool | Role |
|---|---|
| `provider_list` | Catalog |
| `provider_read` | Read files |
| `provider_write` | Create or update a provider file subject to the rules above |
| `provider_exam` | Run one provider and record the result |
| `provider_verify` | Run active `verify` providers |
| `diagnose` | Run active `diagnose` providers and local type checks |

The kernel does not import agent-authored JavaScript. New [MCP recipes](mcp.md) have a separate research requirement.

Index: [Docs](README.md) · [Plugins](plugins.md) · [MCP](mcp.md) · [Constrain](constrain.md).

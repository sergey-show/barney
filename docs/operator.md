# Operator guide

**English** · [Русский](operator.ru.md)

## Check session status

| Interface | What you see |
|---|---|
| Web **Self** pane | Compass, Light and Shadow, task board, existence, episodes and the next suggested action |
| Chat indicators | Latest `oracle:` and `prediction_error:` entries from the transcript |
| CLI `/status` | Task status and the latest oracle and prediction error (PE) entries |
| CLI `/self` | Task board, existence, compass and the hint from the latest episode |

DevOps tasks use recorded results such as file writes and exit codes, plus structural checks during Review. For tasks such as writing a customer reply, an exit code cannot establish success. Specify the criteria in a fenced `expectation` block containing JSON. A `soft_*` token alone does not define any criteria. When these checks apply, `outcomeOk` requires a passing `OraclePort` verdict. A failed check can trigger another attempt in the same turn. See [Oracle](oracle.md).

## Answer a tool approval request

When `run.approval_needed` arrives, check the tool and signature before you respond.

- **HTTP server:** While the step is waiting, send a separate `POST /api/sessions/:id/messages` request to the same server with `{"whenBusy":"steer","text":"allow"}` or `{"whenBusy":"steer","text":"deny"}`. The reply goes to the oldest open request in that session. A normal web chat message uses `replace` and cancels the current step.
- **Interactive CLI:** While the step is paused, enter `/approve <signature>` or `/deny <signature>` using the exact signature shown. The decision also applies to matching calls in this session. No `/retry` is needed. Ordinary messages wait until the step finishes.

Without an answer, the tool call is blocked after 120 seconds by default (`BARNEY_ELICITATION_MS=120000`). See [approval rules](harness.md).

## Rewind a turn

Wait for the step to finish. Use **Rewind turn** in the portal, `/rewind` in the CLI or `POST /api/sessions/:id/rewind`. The snapshot records the transcript length, notes from this run and a limited set of worktree files at the start of a top-level turn.

**Save important changes elsewhere first.** Rewind overwrites captured files and can delete files missing from the snapshot, including new files you created yourself. It is not a backup. See [snapshot limits and other restore options](tools.md#restore-options).

## What can stop a step

| Check | Effect |
|---|---|
| `selfGate` | Blocks actions forbidden by the agent's constitution |
| `observeTool` | Repeated failures can force the agent to switch tool families |
| Loop detection | Stops repeated calls with the same tool signature |
| `SessionLock` | Allows one active step per run. `replace` cancels it; `reject` returns `BusyError` |

## Chat controls

| Control | Behaviour |
|---|---|
| Streaming reply | `run.text_delta` delivers text as it arrives. `run.transcript_item` records the message |
| Stop | Click **Stop** twice within one second. Text already received stays in the transcript as `assistant` with `meta.partial` |
| Edit and resend | `POST …/messages` with `replaceFromId` removes the selected message and everything after it before resubmission |
| Tool cards | `run.tool_*` events supply `title`, `argsPreview`, `preview` and `durationMs` |
| Compact context | `POST …/compact` or `/compact` creates a summary with `meta.summary`. Compaction also runs automatically when context is nearly full |
| Sandbox | Off by default. Toggle for this session with <kbd>Shift</kbd>+<kbd>S</kbd> in the portal or `/sandbox` in the CLI. Check [network restrictions](constrain.md) before using `/sandbox-allow <host>` |
| WebSocket subscription | `{"type":"subscribe","runId":"…"}` limits events to one run |
| Context budget | At about 70% and 90% usage, `packSession` reduces context to avoid exceeding the limit |
| Tool JSON Schema | Optional parameters use `type: [t,"null"]` |

## Session behaviour

| Feature | Behaviour |
|---|---|
| Context overflow | Compact the context and retry once |
| Long tool output | Store stdout in `.barney/tool-out/` and return its location in `full_output_path` |
| Message queue | During an active step, `whenBusy: "steer"` supplies input or answers a pending question. `whenBusy: "followUp"` queues a message for after the step |
| Compaction | Save structured state for the next step: goal, progress, decisions and lists of files read or modified |
| Risk review | After SPI checks, reopen the task if the result may expose a secret, cause damage or lack verification |
| Parallel tools | Run independent, read-only calls together |
| Truncated calls | On `finish_reason=length`, mark the calls as failed and ask the model to issue them again |
| `AGENTS.md` | Include worktree instructions in the system prompt for the action step |
| MCP visibility | `direct`, `deferred` or `hidden`. Use `tool_search` to discover deferred tools |
| Codemode | Run short JavaScript snippets with access to approved read tools by default |
| Session tree | Create a branch with `POST …/fork`, list branches and switch between them |

Details: [Harness](harness.md).

## Related runtime flags

| Flag | Effect |
|---|---|
| `BARNEY_FAST_MODEL` | Optional cheaper model for planner, reviewer, embedder |
| `BARNEY_LSP=1` | Append lightweight `tsc --noEmit` diagnostics as `lsp_diagnostics:` |
| `BARNEY_HARBOR_TIMEOUT_MS` | Harbor timeout in milliseconds. Default `600000` |
| `BARNEY_HARBOR_MAX_ATTEMPTS` | Maximum number of Harbor attempts. Default `24` |
| `BARNEY_SPI_AFFECTS_OUTCOME=1` | A failed SPI `verify` check can set `outcomeOk` to false |

Prefer SPI `verify` providers for project-specific checks. LSP is not part of the kernel.

## Related guides

[Oracle](oracle.md) · [SPI](spi.md) · [Constrain](constrain.md) · [Docs](README.md)

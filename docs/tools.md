# Kernel tool protocol

**English** · [Русский](tools.ru.md)

The kernel offers the model a set of tools, dispatches calls and records the results before the next step. The model cannot register a new tool by inventing a name. Plugins and MCP extend the built-in set.

## Tool families on a full turn

| Family | Tools | Use |
|---|---|---|
| Files | `fs_list`, `fs_stat`, `fs_read`, `fs_write`, `fs_edit`, `fs_append`, `fs_mkdir`, `fs_search`, `grep`, `glob`, `code_map`, `patch`, `fs_remove`, `fs_restore` | Worktree files. Prefer these over `shell` for edits. `code_map` queries the identifier index. |
| Shell | `shell` | One command in the worktree, up to 120 s. |
| Process | `process_spawn`, `process_list`, `process_logs`, `process_kill` | Long builds and servers. |
| Wake | `wake_when_process`, `wake_at`, `wake_list`, `wake_cancel` | Resume later on process exit, log match, or clock. [Wake](wake.md). |
| Search | `web_search` | Public web. Then open sources in the browser. |
| Browser | `browser_open`, `browser_read`, `browser_screenshot`, `browser_show`, `browser_click`, `browser_fill`, `browser_press`, `browser_scroll` | Headless page. Call `browser_show` only when the operator asked to see the page. |
| Plugins | `plugin_list`, `plugin_read`, `plugin_write`, `plugin_open` | Skills and user interfaces. [Plugins](plugins.md). |
| MCP | `mcp_list`, `mcp_write`, `mcp_start`, `mcp_call`, `mcp_stop`, `tool_search` | Local MCP servers. `tool_search` reveals deferred MCP tools. [MCP](mcp.md). |
| SPI | `provider_list`, `provider_read`, `provider_write`, `provider_exam`, `provider_verify`, `diagnose` | Extension providers and type checks. [SPI](spi.md). |
| Memory | `memory_search`, `memory_write`, `memory_read`, `board_read`, `board_write` | Shared notes and the session board. |
| Team | `plan_set`, `agent_list`, `agent_spawn`, `agent_delegate` | Plan work and delegate tasks to specialists. Child agents cannot start other agents. |
| Self | `self_status`, `self_log`, `self_commit`, `self_rollback` | Manage the Git repository in `~/.barney`, not the kernel. |
| Codemode | `codemode` | Run short JavaScript snippets. The default profile allows only selected read tools. |

Aliases `skill_*` still map to the plugin tools.

A delegated specialist gets the same set except `agent_spawn`, `agent_delegate`, `plan_set`, and `self_rollback`.

## Browser requirements

The `browser_*` tools load Playwright on demand and launch headless Chromium. When running from source, run `bun install` in the repository root, then `bunx playwright install chromium`.

The standalone binary does not bundle Playwright or Chromium. `scripts/build-bin.ts` marks `playwright`, `playwright-core` and `chromium-bidi` as external. Installing Chromium alone is not enough: the running program must also be able to load Playwright. If you see `browser unavailable`, use the source setup above.

## Worktree boundary and outside grants

The session worktree is the operator's project or a directory under `~/.barney/worktrees`. File tools resolve paths relative to it. `shell` starts there, but the working directory does not isolate a process. The [OS sandbox](constrain.md) is off by default.

File tools require a path prefix grant for access outside the worktree:

- Web: **Allow**
- CLI: `/allow /path/prefix`
- Evals: `BARNEY_AUTO_APPROVE_OUTSIDE=1`

`selfGate` blocks writes to protected kernel paths under `src/` and checks shell commands for attempts to modify them.

## Secret files and masking

Secret files stay denied until the operator grants the path. Examples:

- `.env`
- `*.pem`
- `id_rsa`
- `credentials.json`

Grant access with `/allow-secret <path>` in the CLI or `POST /api/sessions/:id/secrets` with `{"path":".env"}`. The grant does not disable masking. Tool output replaces detected secrets with `DETECTED_SECRET_<KIND>_<HASH>`. Use the full token in `fs_edit` or `sed`. Searching for `DETECTED_SECRET` alone will not match the actual values on disk.

Shadow recall redacts keys and `DETECTED_SECRET_*` before adding text to the prompt. It excludes notes tagged `secret` when retrieving information from other tasks.

## Restore options

**Save important changes separately before using `/rewind`.** It can overwrite your edits and delete new files, even if the agent did not create them. The snapshot is not a backup.

At the start of each top-level turn, Barney tries to replace `.barney/rewind/<runId>/snapshot.json`. The snapshot contains the run ID, capture time, transcript length, notes for this run and selected file contents. It does not store a copy of the full transcript.

- **File limits:** Up to 2,500 readable files of at most 200,000 bytes each. The scan skips `.git`, `node_modules`, `dist`, `.barney` and files containing a NUL byte. It decodes the rest as UTF-8. The scan does not exclude `.env` by name, so protect the snapshot as you would the original files.
- **Turn rewind:** When the session is idle, `/rewind` or **Rewind turn** in the portal applies the latest available snapshot. Barney rescans the worktree with the same limits and tries to delete every file found in this scan but missing from the snapshot. It then rewrites the saved files, restores this run's notes and truncates the transcript to the saved length.
- **One file:** `fs_restore` uses an in-memory checkpoint for that path in the current run. It prefers the last recorded successful write and falls back to the recorded pre-edit contents. A successful write does not mean the file passed validation.
- **Barney's own files:** `self_rollback` resets the Git repository in `~/.barney` to a selected commit. It discards uncommitted changes to tracked files there. It does not rewind the project, kernel or session database.

## Repeated calls and completion

The system blocks exact repeats of failed calls. After two failures in a tool family, the agent must switch families.

`plan_set` locks the checklist. Marking the task `done` requires evidence for each item. Use `/thaw-plan` in the CLI to allow changes.

## Short turns and the full loop

Greetings and questions such as “Who are you?” can skip tools. Tasks that need files, shell commands, a browser, plugins or external facts use the full loop: plan, call a tool, inspect the result and review it.

Index: [Docs](README.md).

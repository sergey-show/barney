# Local MCP servers in the body

**English** · [Русский](mcp.ru.md)

Connect a server:

1. Choose a kebab-case name (`github-docs`, `context7`).
2. Create `~/.barney/plugins/<name>/` with `plugin.json` and `mcp.json`, or ask Barney to configure the server.
3. In a session, use `mcp_start` to start the server and `mcp_call` to invoke a tool.

Barney communicates with local servers over `stdio` using MCP `2024-11-05`: `initialize`, `tools/list`, `tools/call`. Servers do not start automatically. Use `mcp_stop` to stop a server. Starting the same name again replaces the previous process. If a skill or panel is enough, use a [plugin](plugins.md).

## Recipe files

Saved as a plugin:

```text
~/.barney/plugins/<name>/
  plugin.json
  mcp.json
```

`mcp.json`:

```json
{
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-github"],
  "env": {
    "GITHUB_TOKEN": "..."
  }
}
```

Barney runs `command` with `args` in the session worktree. The server inherits only `PATH`, `HOME`, `USER`, `LOGNAME`, `LANG`, `LC_ALL`, `TMPDIR`, `TEMP` and `TMP`, plus values set in `env`. It does not automatically inherit Barney's cloud credentials.

The catalog finds:

- `.mcp.json` / `mcpServers` inside a plugin bundle
- legacy `~/.barney/mcp/<name>/mcp.json`

Such plugins carry an **MCP** badge in the web list. There is no separate add-server form.

## MCP tools

| Tool | Action |
|---|---|
| `mcp_list` | Recipes on disk and which servers are running |
| `mcp_write` | Save `~/.barney/plugins/<name>/mcp.json` |
| `mcp_start` | Start the process, initialize the connection and list tools |
| `mcp_call` | Call a tool on a running server |
| `mcp_stop` | Stop the process without deleting the recipe |
| `tool_search` | Reveal deferred MCP tools by name or description |

## What `mcp_write` checks

`DriveSolve.dispatchTool` rebuilds two flags from the current run's transcript. `gateCapabilityWrite` in `capabilityDiscover.ts` checks them before the agent writes a recipe:

- `listedBody` is required for both creation and updates. Any of `mcp_list`, `plugin_list`, `skill_list` or `provider_list` counts.
- `researched` is also required for a new recipe. If `mcp.get(name)` already finds a server configuration, `listedBody` alone is sufficient. A plugin with the same name but no MCP configuration does not count as an existing recipe.

`web_search`, `browser_open`, `browser_navigate` or `mcp_call` to `context7`, `doc`, `docs` or `documentation` (case-insensitive) count as research. The transcript parser also recognizes `research` entries and markers such as `DeepResearch`, `research brief` and `Opened dump`.

Missing flags produce `BLOCKED by Self`. The check does not enforce the order of listing and research, verify that a source is official or validate the package against the results.

## Recommended workflow

1. Call `mcp_list` or `plugin_list` and reuse an existing recipe if possible.
2. Before writing, check the package name, command and arguments against the official documentation.
3. Use `mcp_write` to save the recipe. The tool splits the `args` string on whitespace. To specify `env` or arguments containing spaces, edit `mcp.json` directly.
4. Call `mcp_start` and read the tool list from the server.
5. Call `mcp_call` with `server`, `tool`, and JSON `arguments`.
6. Call `mcp_stop` when done.

After `mcp_write`, Barney records the server on the instance (`kind: mcp`) and uses `become: mcp <name>` as the Git commit message.

## Limits

- Timeout per MCP request: 20 s.
- Nested specialists can start servers and call their tools.

Index: [Docs](README.md) · [Plugins](plugins.md) · [Tools](tools.md).

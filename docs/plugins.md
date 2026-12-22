# Body plugins and skills

**English** · [Русский](plugins.ru.md)

Add a plugin:

1. Create `~/.barney/plugins/<name>/`.
2. Add `plugin.json` and `SKILL.md`. Add `ui.html` if you want a portal panel.
3. Refresh **Settings → Plugins** or call `plugin_list`. No restart is required.
4. Record the change in the Git repository under `~/.barney` with `self_commit`, or wait for an idle `become:` commit.

Plugins add skills and panels without changing the kernel. The kernel does not load agent-authored JavaScript. Use [MCP](mcp.md) when you need an external process that communicates over `stdio`.

## Plugin directory layout

```text
~/.barney/plugins/<name>/
  plugin.json      # name, version, description, optional ui
  SKILL.md         # or PLUGIN.md
  ui.html          # optional portal UI
  mcp.json         # optional MCP recipe
```

The catalog also scans these directories. If names collide, the plugin in `~/.barney/plugins/` takes precedence:

- `~/.barney/skills/`
- `~/.barney/mcp/`
- host skill folders, if present:
  - `~/.claude/skills`
  - `~/.config/opencode/skills`
  - `~/.opencode/skills`
  - `~/.agents/skills`
  - `~/.openclaw/skills`
  - `~/.claw/skills`
  - `~/.codex/skills`

There is no separate installation form. Add the files yourself or ask Barney to write them.

## Manifest fields

`plugin.json`:

```json
{
  "name": "file-viewer",
  "version": "1",
  "description": "Show a worktree file in the portal",
  "ui": "ui.html"
}
```

Use a kebab-case name (`file-viewer`). `SKILL.md` may use AgentSkills frontmatter (`name`, `description`). Barney replaces `{baseDir}` in the skill text with the plugin directory.

## Quarantine and access

A skill learned after a successful recovery (`learned-<failure-class>`) starts in `quarantine`. The same applies when `plugin_write` creates a new skill record. Listing a plugin does not grant permission to use it.

- **Settings → Plugins**, `GET /api/plugins`, `GET /api/skills` and `plugin_list` show the full catalog, including quarantined entries.
- `DriveSolve` omits quarantined entries from the skill catalog in the model prompt. A memory hint may still mention them. Only `verified` and `frozen` skills are eligible for `SkillsLock`.
- While a named skill is in `quarantine`, `DriveSolve` blocks `plugin_read` and `plugin_open` and their `skill_read` and `skill_open` aliases. This check does not block `plugin_write` or `skill_write`. Writes require a prior catalog listing and preserve the existing status.

## Agent plugin tools

| Tool | Action |
|---|---|
| `plugin_list` | List all discovered plugins |
| `plugin_read` | Read the skill text or a file inside the plugin |
| `plugin_write` | Create or update a file under `~/.barney/plugins/<name>/` |
| `plugin_open` | Open the panel in the portal, or show the Markdown file if there is no panel |

To reuse or extend a plugin:

1. Call `plugin_list` to check for an existing plugin.
2. If a suitable plugin is available for use, read its instructions with `plugin_read`.
3. If nothing fits and a recovery worked, save the procedure with `plugin_write`.
4. Once the plugin is out of quarantine, use `plugin_open` to show its panel to the operator.

`plugin_write` writes only inside the plugin directory. It cannot patch `src/`.

Index: [Docs](README.md) · [Tools](tools.md).

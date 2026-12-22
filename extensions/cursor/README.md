# Barney ACP for Cursor

Install [Barney](../README.md) and an ACP client in Cursor. Make sure `barney-agent` is on the editor's `PATH`.

## Register Barney

From `extensions/cursor/`, check the launcher and print the configuration:

```bash
bash install.sh
```

The script does not change any settings. Open **Preferences: Open User Settings (JSON)** in the Command Palette. Merge the printed [JSON snippet](settings.snippet.json) with the existing settings, keeping any other agents in `acp.agents`.

Select `barney` in the ACP client and send a message. If the agent is missing, check the settings and the client's support for `acp.agents`.

## Check the launcher separately

```bash
barney-agent
```

The process waits for ACP messages on stdio. Stop it with <kbd>Ctrl</kbd>+<kbd>C</kbd>.

To start the same server from source, run `bun run acp` at the repository root.

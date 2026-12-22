# IDE extensions for ACP

Install [Bun](https://bun.sh) 1.4 or later and an ACP client in your editor. Install Barney and check that your shell can find the launcher:

```bash
npm i -g @encsch/barney
which barney-agent
```

To use the source checkout instead, run `bun install && bun link` from the repository root. The editor must be able to find `barney-agent` on its `PATH`.

Barney uses ACP v1 over stdio (`barney acp` or `barney-agent`). Run the setup commands below from the repository root.

| Path | Editor | Role |
|---|---|---|
| [`vscode/`](vscode/) | VS Code. Cursor can load the VSIX | Registers Barney in `acp.agents` and checks `barney-agent` on `PATH` |
| [`cursor/`](cursor/) | Cursor | Check the launcher and print the settings snippet |

## Cursor

```bash
bash extensions/cursor/install.sh
```

The script checks `PATH` and prints the [settings snippet](cursor/settings.snippet.json). It does not edit Cursor settings. Open **Preferences: Open User Settings (JSON)** and merge the snippet into the existing settings. Preserve any other agents in `acp.agents`. Select `barney` in your ACP client and start a chat.

## VS Code

```bash
cd extensions/vscode
npm install
npm run package
code --install-extension barney-acp-*.vsix
```

Then open the Command Palette, run **Barney: Verify ACP agent**, and start a chat with agent id `barney`.

Protocol: [root README](../README.md).

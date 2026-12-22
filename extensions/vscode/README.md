# Barney ACP for VS Code

Registers Barney as an ACP stdio agent (`barney-agent`) for VS Code ACP clients
([ACP Client](https://marketplace.visualstudio.com/items?itemName=formulahendry.acp-client)).

## Install

1. Install the kernel: `npm i -g @encsch/barney`, or build and link from this repo.
2. From this folder:

```bash
npm install
npm run package
code --install-extension barney-acp-*.vsix
```

3. Open the Command Palette and run **Barney: Verify ACP agent**.
4. In the ACP client, select agent **barney**.

## Settings

- `barney.acp.command`: default `barney-agent`
- `acp.agents.barney`: `{ command, args, env }` for ACP Client compatible extensions

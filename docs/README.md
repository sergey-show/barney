# Documentation index

**English** · [Русский](README.ru.md)

To get started, [install Barney](../README.md#install) and [select a model](../README.md#first-run). For the architecture, start with [the kernel and the body](../README.md#kernel-and-body).

## Using Barney

| Document | Task |
|---|---|
| [Operator guide](operator.md) | Manage a session in the portal and CLI |
| [Sandbox](constrain.md) | Limit file and network access |
| [IDE setup](../extensions/README.md) | Configure ACP in VS Code or Cursor |
| [Evals](evals.md) | Test experience transfer or run Terminal-Bench tasks |
| [Archived reports](proof/README.md) | Compare results with logs and JSON data |

## Tools and extensions

| Document | Task |
|---|---|
| [Tools](tools.md) | Choose a tool and check which files can be restored |
| [Plugins](plugins.md) | Add a skill or a portal panel |
| [MCP](mcp.md) | Connect an external process over stdio |
| [SPI](spi.md) | Implement project checks through the `verify` or `diagnose` port |

## Session architecture and agent coordination

| Document | Topics |
|---|---|
| [Session harness](harness.md) | Approvals, rewind, child runs, and plan freeze |
| [Mesh](mesh.md) | Peer discovery, executor selection, and experience sharing |
| [ADR-001](decisions/ADR-001-barney-mesh.md) | Mesh transport and publication rules for Commons |

## Memory and autonomous work

| Document | Topics |
|---|---|
| [Experience](experience.md) | Recording lessons, recalling them, and measuring transfer |
| [Autonomy](autonomy.md) | Idle task selection and ZPD-3 checks |
| [Wake](wake.md) | Conditions for resuming a session after a timer or process event |
| [Plasticity](plasticity.md) | Skill weights and archiving |
| [Individuation](individuation.md) | How Light and Shadow inform the next action |
| [Oracle](oracle.md) | Checking text against explicit requirements without a second model |

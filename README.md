<p align="center">
  <img src="assets/images/barney.jpg" alt="Barney" width="100%">
</p>

# Barney Agent

**English** · [Русский](README.ru.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/sergey-show/barney?style=flat&logo=github)](https://github.com/sergey-show/barney/stargazers)
[![DOI](https://zenodo.org/badge/1338620027.svg)](https://doi.org/10.5281/zenodo.24495701)

I designed Barney as an experimental self-developing agent, drawing on Carl Jung's concept of the [Self](https://en.wikipedia.org/wiki/Self_in_Jungian_psychology).

Barney remembers which approaches worked and where it went wrong. Before starting a new task, it looks for similar cases in memory. [Install Barney](#install) to use it in a terminal or through the web portal.

![Jung's Self in Barney: the Persona speaks to the user, the Ego handles the current turn, and the Shadow records failures](assets/images/image.jpg)

I named **Barney** in memory of my dog.

## Why the kernel stays fixed

![Barney's turn cycle around the fixed kernel: plan, call a tool, observe, and review](assets/images/visual_agent.jpg)

People don't give themselves a lobotomy when they make a mistake. Why should an agent rewrite its own code every time it fails?

Existence precedes essence: first an action, then a record of it in the Self. The kernel defines the turn cycle, which the agent cannot rewrite during a task. Experience changes the **body**, my term for the agent's memory and skills in `~/.barney`.

If no existing skill fits, Barney can create a tool of its own. At review time, it needs evidence that it produced the requested result. For example, saying “Done” doesn't prove that a file exists.

Four layers of the harness govern each turn:

| Layer | How it works |
|---|---|
| **Constrain** | Enforces the budget and blocks exact repeats of failed calls. Applies sandbox restrictions when the session sandbox is on. |
| **Inform** | Gives the model the turn rules and session facts, along with relevant lessons and the current state of the Self. |
| **Verify** | Checks the result against the request. Evidence can include file contents, exit codes, a check for exposed secrets, or a working URL. |
| **Correct** | Switches tool families after repeated failures and records a lesson when the evidence supports one. |

## Kernel and body

![The kernel in src/ controls the turn cycle while the body in ~/.barney stores skills and task history](assets/images/architecture.jpg)

| Kernel (`src/`) | Body (`~/.barney`) |
|---|---|
| Turn cycle, review, budgets, sandbox | Skills, plugins, MCP configuration |
| Immutable part of the constitution | Self: compass, character, Light, and Shadow |
| Tool protocol | Notes, episodes, Git history |

## How Barney uses experience

Before acting, Barney compares the task with earlier attempts. Light and Shadow help it choose an approach.

| Concept | Meaning at runtime |
|---|---|
| **Self** | The agent's actions shape its character. The agent cannot replace the Self wholesale. |
| **Ego** | The Ego spans one turn, from planning through review. |
| **Persona** | The user sees the Persona in the agent's reply. |
| **Light** | Light records skills and methods that have worked. |
| **Shadow** | Shadow records failures and the agent's limits. |
| **Motive, action, operation** | The motive sets the session goal, the action describes the current step, and the operation specifies the tool call. |
| **Wanting vs. liking** | The agent can persist by trying a different approach even when the current result is unsatisfactory. |
| **Dream** | While idle, Barney turns similar failures from Shadow into rules of thumb. |
| **Frustration** | After several approaches fail, Barney stops, identifies the recurring problem, and asks for a different approach. |
| **Shadow recall** | Barney looks for similar past failures before acting. |
| **Verified skill** | A new skill enters quarantine after a successful recovery. Barney must use it successfully on a later task to verify it. |
| **Analysis and planning** | By default, one model plans, acts, and reviews the result. You can [select a different model](docs/operator.md) for planning and review. |

## Testing experience transfer

On 2026-09-15, Barney passed two internal transfer tests with `qwen3.8:latest`. Each test asked the agent to apply a previously learned convention to new data:

- `house-redact`: replace secrets in `.env` using a specific placeholder format and write a report to `audit.txt`.
- `house-merge`: merge two JSON files and save the result in a specific format.

The `four-hand` protocol compares four runs of the same model:

1. `train`: Barney learns the convention while solving a training task.
2. `kernel-test`: Barney uses the same body on a new task. The prompt omits details of the convention.
3. `no-kernel`: the model retains its tools. Barney disables memory recall, learning, and some kernel checks.
4. `kernel-fresh`: the model uses the full kernel and starts with an empty body.

The `lift` column measures the difference between the trained and fresh bodies:

`transfer_success_lift = pass(kernel-test) − pass(kernel-fresh)`

| Case | train | kernel-test | no-kernel | kernel-fresh | lift | recall_helped |
|---|---|---|---|---|---|---|
| `house-redact` | PASS | PASS | FAIL | FAIL | **1** | **1** |
| `house-merge` | PASS | PASS | FAIL | FAIL | **1** | **1** |

The kernel alone showed no improvement over `no-kernel` in either case (`kernelLift = 0`). The protocol records `recall_helped = 1` when `kernel-test` uses recalled information and passes while `kernel-fresh` fails.

The September run measured transfer immediately after training. The one-day and seven-day retests did not run. The report recorded no skill reuse (`skillReuseRate: 0`). The current `house-redact` test adds a predefined skill before testing.

- [Four-hand report for September 15, 2026](docs/proof/2026-09-15-fourhand-qwen38/)
- [Harbor and live-harness pass@3 results](docs/proof/README.md)
- [How to rerun the tests](docs/evals.md)
- [How Barney stores experience and measures transfer](docs/experience.md)

## Install

Choose one installation method, then [configure a model](#first-run). All three store the agent's body in `~/.barney`.

### npm package

Install [Bun](https://bun.sh) 1.4 or later, then install the package:

```bash
bun add -g @encsch/barney
```

If you install with `npm install -g @encsch/barney`, keep `bun` on your `PATH`. The launcher requires it.

### GitHub release

Download the file for your platform from the [latest release](https://github.com/sergey-show/barney/releases/latest):

| File | Platform |
|---|---|
| `barney-darwin-arm64` | macOS Apple Silicon |
| `barney-darwin-x64` | macOS Intel |
| `barney-linux-x64` | Linux x64 |
| `barney-linux-arm64` | Linux ARM64 |
| `barney-windows-x64.exe` | Windows x64 |

For example, on macOS with Apple Silicon:

```bash
curl -L -o barney https://github.com/sergey-show/barney/releases/latest/download/barney-darwin-arm64
chmod +x barney
```

For [browser tools](docs/tools.md), install Playwright and Chromium separately. The executable does not bundle Playwright.

### From source

Install [Bun](https://bun.sh) 1.4 or later. Clone the repository and build the web portal:

```bash
git clone https://github.com/sergey-show/barney.git
cd barney
bun install
bun run build:web
```

Run `bun run build:bin` to build the executable at `./dist/barney`.

## First run

Choose a local or cloud model before starting the portal. The examples assume `barney` is on your `PATH`. For the downloaded executable, use `./barney` instead. From the repository root, use `bun bin/barney`.

### Local model

For a local model, specify the URL of an OpenAI-compatible server. Replace `MODEL_ID` with an ID from its `/v1/models` response:

```bash
barney providers add --name local --host http://127.0.0.1:11434/v1
barney providers use local --model MODEL_ID
```

### Cloud model

Set the API key in your environment before starting Barney for the first time. Then select the matching provider:

| Environment variable | Command |
|---|---|
| `ANTHROPIC_API_KEY` | `barney providers use anthropic` |
| `OPENAI_API_KEY` | `barney providers use openai` |
| `GROQ_API_KEY` | `barney providers use groq` |

### Verify the provider and start a session

Run `barney providers ls`. The `●` marks the active provider. If you first started Barney without a key, it may still point to `stub`. Adding a key does not change an existing selection. Run the matching `barney providers use` command above and check the list again.

Run `barney web` and open `http://127.0.0.1:7331`, or start a terminal session with `barney cli`. From source, use `bun run web` or `bun run cli`. At the first prompt, answer the questions about the agent's character or type `canon` for the defaults.

## Commands

Run `barney` commands in your terminal. Use commands that start with `/` inside an interactive session.

| Command | Action |
|---|---|
| `barney web` | Start the web portal (`--port 7331`, `--host 127.0.0.1`) |
| `barney acp` | Start an ACP v1 agent over stdio |
| `barney cli` | Open an interactive session |
| `barney run "<goal>"` | Run a single task non-interactively |
| `barney providers ls` | List model providers |
| `barney providers add --name … --host …` | Add an OpenAI-compatible server |
| `barney providers use <id> --model …` | Select the model for planning, action, and review |
| `barney agents ls` | List agent instances |
| `barney mesh status` | Check Mesh status and list available peers |
| `barney mesh trust <mesh_id>` | Add a peer to the group of trusted Mesh participants (`circle`) |

[Mesh](docs/mesh.md) is off by default. Set `BARNEY_MESH_DIR` to use a shared directory or `BARNEY_MESH=1` to run locally.

### CLI session controls

Type `/help` for the full command list. Press <kbd>Ctrl</kbd>+<kbd>C</kbd> to interrupt the current step without closing the session.

- `/new` starts a session. Find a previous session with `/sessions [query]` and reopen it with `/open <id>`.
- `/memory [query]` searches notes and lessons. Use `/note <key>` to read a note in full.
- `/work` shows or hides activity. `/status` reports the session state.
- `/continue` resumes interrupted work, while `/retry` repeats the last request.

The [session sandbox](docs/constrain.md) is off by default. Press <kbd>Shift</kbd>+<kbd>S</kbd> in the portal or type `/sandbox` in the CLI to turn it on. Environment variables cannot change this setting.

## Connect an IDE over ACP

Configure your ACP client to launch `barney-agent` or run `barney acp`. The client and Barney exchange JSON-RPC 2.0 messages over stdio. The ACP v1 connection needs no hosted service or listening port.

The first prompt starts a Barney session in the client's working directory (`cwd`). Later prompts reuse that session. Cancellation works the same way as in the portal and CLI.

[Set up VS Code or Cursor](extensions/README.md)

## Where Barney stores experience

Barney stores the agent's body in `~/.barney`. Git tracks changes to its files.

```text
~/.barney/
  barney.sqlite      # agents, runs, memory
  self/              # Self
  skills/ plugins/ mcp/
  worktrees/         # per-run checkouts
```

## Docs

The [documentation index](docs/README.md) lists the guides and architecture notes.

| Page | Task |
|---|---|
| [Operator guide](docs/operator.md) | Manage sessions in the portal and CLI |
| [Evals](docs/evals.md) | Run four-hand, Harbor, and other tests |
| [Experience](docs/experience.md) | Measure transfer to a new task |
| [Tools](docs/tools.md) | Choose a tool and check access permissions |
| [Plugins](docs/plugins.md) | Add a skill or a portal panel |
| [MCP](docs/mcp.md) | Connect a local server over stdio |
| [Sandbox](docs/constrain.md) | Restrict file and network access in a session |
| [Mesh](docs/mesh.md) | Connect Barney instances with separate memory stores |

[Русский](docs/README.ru.md)

## Preprint and code version

The November 24, 2026 preprint is available in [English](print/202611_en.pdf) and [Russian](print/202611_ru.pdf). The [version DOI](https://doi.org/10.5281/zenodo.24495702) corresponds to Git tag `v0.4.0` (commit `3820547`). At that commit, `package.json` lists `@encsch/barney` as version `0.3.0`. Use the Git tag to locate the code and [CITATION.cff](CITATION.cff) to cite the work.

## License

MIT. Copyright (c) 2026 Sergey Chugay.

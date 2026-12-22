# Wake law

**English** · [Русский](wake.ru.md)

The agent schedules a wake to continue a session after a process event or at a specified time. The kernel checks the condition without asking the model to poll. If the session service is busy, the wake stays queued.

## Kinds

| Kind | Tool | Fires when |
|---|---|---|
| Process exit | `wake_when_process on=exit` | Process status is no longer `running`, including `missing` |
| Process log | `wake_when_process on=log` | The log matches `match`, a substring or a regular expression such as `/ready/i` |
| One-time | `wake_at afterMs` or `at` | The delay has elapsed or the specified time has arrived |
| Interval | `wake_at everyMs` | The interval has elapsed since scheduling or the last firing |

The kernel stores wakes as JSON under `wake/<agentId>` in body memory. Each agent can have up to eight wakes in the `armed` state.

## Tools

- `wake_when_process` watches a `processId` from `process_spawn` in the same session.
- `wake_at` accepts `afterMs` (15 seconds to 24 hours), `at` (ISO timestamp at least 5 seconds ahead) or `everyMs` (5 minutes to 24 hours).
- `wake_list` lists wakes. `wake_cancel` takes an `id` and changes only `armed` wakes to `cancelled`.

## Delivery

`Kernel.tick`, `ProcessTable.onSettled` and the HTTP server's 15-second timer call `Kernel.deliverWakes`. Each call can process several due wakes but **resume at most one session**.

1. For each due wake, the kernel looks up its run. If the run is missing, `done`, `parked` or `failed`, the kernel cancels all armed wakes for that run without publishing `wake.fired`.
2. If the service is free, the kernel selects the first due wake for a `ready` session. Other wakes stay `armed` for the next check. The kernel remembers a log match even if the matching line later disappears from the log.
3. `SessionService.prompt` reserves the session for the new turn. Only then does the kernel mark the wake, append a system note and publish `wake.fired`. A one-time wake becomes `fired`. An interval wake stays `armed` with a new `fireAt` measured from this firing.

`wake.fired` confirms that the service accepted the turn, not that the turn succeeded. The kernel does not automatically replay an interrupted turn after acceptance. Autonomous exercises use a separate agenda.

## Inner think

With a sealed design, `Kernel.tick` may schedule a short private `inner_think` turn. It can update the board, memory and `existence` without replying to the operator. It does not resume a session.

While the open session has an armed wake, at least 5 minutes must pass between private turns. Otherwise `inner_think` requires 5 minutes idle, material to consider and at least 10 minutes since the last private turn. Code: `innerThink.ts`, `idleTick.ts`, `Kernel.tick`.

Index: [Docs](README.md).

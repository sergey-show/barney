# Session controls and safeguards

**English** · [Русский](harness.ru.md)

## Tool approval

By default (`unless_trusted`), an untrusted high-risk call needs approval. `on_failure` uses the same risk threshold. `on_request` also asks about medium-risk calls. `never` skips the question. A session denial takes precedence over a session grant, and approval cannot override a hard command restriction.

When a call needs approval, `run.approval_needed` identifies the tool, signature and risk. For a delegated task, respond in the parent session.

- **Server:** Send `POST /api/sessions/:id/messages` to the same server while the step is active. Use `{"whenBusy":"steer","text":"allow"}` or `{"whenBusy":"steer","text":"deny"}`. During a pause, `steer` answers the oldest open question. Otherwise it queues input for the active step. The default `replace` mode cancels the step.
- **CLI:** While a tool is waiting, enter `/approve <signature>` or `/deny <signature>` with the exact signature shown. The decision applies to matching calls in this session only. You can also set a rule while idle. Ordinary messages wait until the current step finishes. Closing input blocks an unanswered call.
- **Timeout:** If no answer arrives within `BARNEY_ELICITATION_MS` (default `120000` ms), the call is blocked. A value of `0` disables the timer, so the CLI can wait indefinitely.

To request a lasting rule for an eligible command, reply `allow remember` via the server’s `steer` mode. Check the prefix first: a rule can cover more than one command.

## Checks and implementation

| Check | Behaviour | Code |
|---|---|---|
| Approval policy | Evaluate risk, trust and session rules. | `src/domain/guard/ApprovalLadder.ts` |
| Command policy | Store eligible approvals as trusted command prefixes. | `src/domain/guard/ExecPolicyAmendment.ts` |
| Pending questions | Track open requests, answers, cancellations and timeouts. | `src/application/services/ElicitationGate.ts` |
| Context compaction | Save structured state so the next step can resume the task. | `src/application/context/worldState.ts` |
| Memory consolidation | Separate preferences from task summaries and redact secrets within a roughly 10 KB budget. | `src/application/experience/memoryConsolidator.ts` |
| Risk review | Reopen a task marked `done` if checks detect secrets, destructive actions or missing verification. | `src/application/context/riskReviewPass.ts` |
| Roles and mailbox | Define `explorer`, `implementer` and `reviewer` roles and exchange messages between agents. | `src/application/session/AgentRoleSpec.ts`, `AgentMailbox.ts` |
| Workspace changes | Poll file modification times and send changes as a tagged `steer` message. | `src/application/services/WorkspaceDeltaSteer.ts` |
| Session sandbox | Off by default. When enabled, block outbound IP by default and refuse to run commands without the OS sandbox. SPI `verify` scripts use a separate policy. | `src/infrastructure/sandbox/OsSandbox.ts` |
| Codemode profile | Limit tools to the `read` (default) or `mutate` set. | `src/application/tools/codemode.ts` |
| Message queue | Reject empty or oversized queued messages. `steer` requires an active run. | `MessageQueue.ts`, `SessionService.ts` |
| Session rewind | `/rewind` truncates the transcript and restores this run's notes and a limited set of files. It can delete new files. See [snapshot limits](tools.md#restore-options). | `sessionRewind.ts`, `SessionService.ts` |
| Child runs | Track file changes, token and dollar budgets, cancellation and approvals in the parent session. | `ChildRunRegistry.ts` |
| Plan freeze | The first `plan_set` locks the checklist. Completion requires evidence for each item. | `planFreeze.ts`, `doneGate.ts` |
| Worktree index | Provide `code_map` and suggest relevant files based on shared identifiers. | `worktreeIndex.ts` |
| Secret files | Deny access to `.env` and key files by default. | `secretPath.ts` |
| SPI diagnostics | Combine `diagnose` providers with optional local type checking. | `CompositeDiagnosePort.ts` |

## Commands and settings

| Command or setting | Effect |
|---|---|
| `/approve <signature>` | Allow matching calls in the session |
| `/deny <signature>` | Deny matching calls in the session |
| `BARNEY_APPROVAL_MODE` | Set the approval mode unless the agent policy specifies one |
| `BARNEY_AUTO_APPROVE_TOOLS=1` | Automatically approve calls that would prompt in CI or evaluations |
| `BARNEY_ELICITATION_MS` | Set the answer timeout in milliseconds |
| <kbd>Shift</kbd>+<kbd>S</kbd> in the portal or `/sandbox` in the CLI | Toggle the OS sandbox for this session only |
| `/sandbox-allow <host>` | Add a host or IP. On macOS this allows resolved IPv4 addresses; on Linux any non-empty list opens the host network |
| `BARNEY_ALLOW_SECRETS=1` | Disable the secret-file restriction for evaluations |
| `/rewind` | Apply the latest available turn snapshot while the session is idle |
| `/allow-secret <path>` | Grant a secret file for this session |
| `/thaw-plan` | Unlock a frozen checklist |
| `BARNEY_CODEMODE_PROFILE` | `read` or `mutate` |

## Light and Shadow

A trusted prefix can appear in Light as a `tooling` entry with `policy:` and `cmd:` references. Automatic approval without supporting evidence remains a Shadow risk. Save a prefix only after reviewing the command. Risk review and appraisal also use risks recorded during compaction.

## Related guides

- [Constrain](constrain.md): OS sandbox
- [Operator](operator.md): `steer` and `SessionLock`
- [Individuation](individuation.md): Light and Shadow
- [Experience](experience.md): memory law

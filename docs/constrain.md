# Session OS sandbox

**English** · [Русский](constrain.ru.md)

**The sandbox is off by default.** Without it, `shell` and `process_spawn` run commands directly on the host. Enabling it limits the damage from accidental writes or deletions, but does not fully isolate the session.

The setting and network allowlist belong to one session. Child runs inherit the parent's policy. Environment variables cannot enable or configure the session sandbox.

| Interface | Action |
|---|---|
| Portal | Click the sandbox button next to the message field or press <kbd>Shift</kbd>+<kbd>S</kbd> when the focus is outside text fields |
| CLI | Toggle with `/sandbox` or set the state with `/sandbox on` and `/sandbox off` |
| HTTP | Send `POST /api/sessions/:id/sandbox` with `{"enabled":true}`. Check the policy with `GET /api/sessions/:id/sandbox` |

## Network access

With the sandbox enabled and the allowlist empty, outbound IP connections are blocked by default. **On Linux, adding even one entry gives commands access to the host network, not just that host.**

- **Linux:** `bwrap` uses `--unshare-net` only when the list is empty. It cannot filter individual destinations.
- **macOS:** `sandbox-exec` allows connections to the listed IPv4 addresses and the IPv4 addresses resolved from hostnames, on any port. If no addresses resolve, outbound IP remains blocked. Unix sockets stay available.

To add a host or IP to the session allowlist:

- CLI: `/sandbox-allow <host>`
- Portal: with the sandbox enabled, enter the host and click **Allow host**
- HTTP: `POST /api/sessions/:id/sandbox` with `{"egressAdd":"example.com"}`

Adding an entry does not enable the sandbox. Turning it off does not clear the list.

## File and process restrictions

| Platform | Tool | Policy |
|---|---|---|
| macOS | `sandbox-exec` | Deny by default. Allow file reads, `exec` and `fork`. Limit file writes to the working directory (`cwd`) and its descendants. |
| Linux | `bwrap` | Mount `/` read-only and `cwd` writable. Provide a fresh `/tmp`, isolate PID, IPC and UTS namespaces, drop capabilities with `--cap-drop ALL` and start in `cwd` with `--chdir`. |

If the sandbox is enabled and the required OS tool is missing, the command does not run. Install the tool before retrying. Disabling the session sandbox would run commands directly on the host.

Implementation: `src/infrastructure/sandbox/OsSandbox.ts`.

## SPI verification

SPI `verify` shell scripts use a separate policy, even when the session sandbox is off. `ShellVerifyAdapter` requires the OS sandbox, allows writes in the worktree and denies outbound IP regardless of the session allowlist. Without the required tool, the script does not run.

## Optional Docker profile

Extra container boundary in CI: [`deploy/docker/sandbox/`](../deploy/docker/sandbox/README.md).

## Related grants

- [Tools](tools.md): file access outside the worktree.
- [Harness](harness.md): tool approvals and trusted command prefixes.
- [Experience](experience.md): how Shadow recall masks secrets before adding text to a prompt.

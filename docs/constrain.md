# Constrain (sandbox)

**English** · [Русский](constrain.ru.md)

Shell tools stay on the host until this session turns the OS sandbox on.
When it is on, the sandbox limits blast radius of hallucinated `rm` / writes.
It is **not** a formal security boundary and not marketed as absolute isolation.

## Session control

The sandbox is **off by default**. Turn it on only inside the session:

| Surface | How |
|---|---|
| Web | **Shift+S**, or the sandbox chip on the composer |
| CLI | `/sandbox` toggles; `/sandbox on` / `/sandbox off` |
| HTTP | `POST /api/sessions/:id/sandbox` `{ "enabled": true }` |

Allowlist hosts live on the same session (`/sandbox-allow host`, web **Allow host**, `POST` `{ "egressAdd": "example.com" }`). Process env does not enable or configure the sandbox.

Child runs inherit the parent session policy.

SPI verify scripts stay under the OS wrapper even when the session sandbox is off.

## When the sandbox is on

| Platform | Tool | Policy |
|---|---|---|
| macOS | `sandbox-exec` | Deny default; allow exec/fork; file write only under session `cwd`; outbound IP denied unless the session allowlist pins hosts; unix sockets stay open |
| Linux | `bwrap` | `--ro-bind / /`, writable bind of `cwd`, `--tmpfs /tmp`, `--unshare-pid/ipc/uts`, `--unshare-net` unless the session allowlist is non-empty, `--cap-drop ALL`, `--chdir cwd` |
| Other / missing tool | fail-closed | Command does not run. Turn the session sandbox off (Shift+S / `/sandbox off`) or install `sandbox-exec` / `bwrap` |

Implementation: `src/infrastructure/sandbox/OsSandbox.ts`.

## Network

Default while the sandbox is on: **deny** outbound IP. A non-empty session allowlist pins resolved IPs on macOS. Linux allowlist cannot filter hosts inside bubblewrap, so a non-empty allowlist there opens host net.

## Optional Docker profile

For stronger containment in CI, see [`deploy/docker/sandbox/`](../deploy/docker/sandbox/README.md).

## Related

- Outside worktree paths still need operator grant ([Tools](tools.md))
- Approval ladder + exec amendments ([Harness](harness.md))
- Shadow recall redacts live secrets before prompt injection ([Experience](experience.md))

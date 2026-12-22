# Optional Docker sandbox profile

```bash
docker build -t barney-sandbox -f deploy/docker/sandbox/Dockerfile .
docker run --rm -v "$PWD:/work:rw" -w /work barney-sandbox sh -c 'id && pwd'
```

Shell tools stay on the host until the session turns the OS sandbox on. Session controls: [Constrain](../../../docs/constrain.md).

This Docker profile adds a container boundary, not absolute isolation: kernel exploits, privileged mounts, and Docker misconfiguration can still escape.

| Platform | OS wrapper when the session sandbox is on |
|---|---|
| macOS | `sandbox-exec`. Writable only under the session worktree |
| Linux | `bwrap`. Read-only root, unshared pid, ipc, uts, `--cap-drop ALL` |

Evals can wrap shell invocations with this image. The kernel still uses the host OS wrapper when `sandbox-exec` or `bwrap` is present.

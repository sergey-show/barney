# Harbor 15-task slice on 2026-10-14

Model: `qwen3.8`. Adapter: Barney Harbor.

Jobs:

- A, rerun after the cp/ls pin fix: `jobs/harbor-5tasks-rerun/2026-10-14__12-05-14`
- B: `jobs/harbor-batch-b/2026-10-14__13-37-58`
- C: `jobs/harbor-batch-c/2026-10-14__14-47-42`

Machine summary: [`2026-10-14-harbor-15-summary.json`](./2026-10-14-harbor-15-summary.json).
`jobs/` is local and gitignored. The numbers below come from this 2026-10-14 run.

## Scoreboard

| Batch | Pass (reward 1.0) | Fail (0.0) | Infra / no verifier |
|---|---|---|---|
| A | 3/5 | 2 | 0 |
| B | 4/5 | 1 | 0 |
| C | 0/5 | 3 | 2 |
| **Sum** | **7/15 (47%)** | **6** | **2** |

`pypi-server` in batch B scored reward 1.0. The agent later hung and exited 137, but the work was already on disk.

Excluding the two apt-setup failures (`qemu-alpine-ssh`, `pytorch-model-recovery`): **7/13 ≈ 54%**.

### Per task

| Task | Reward | Class |
|---|---|---|
| fix-git | 1.0 | construct / git |
| openssl-selfsigned-cert | 1.0 | construct |
| nginx-request-logging | 1.0 | construct (pin fix validated) |
| sanitize-git-repo | 0.0 | over-edit |
| write-compressor | 0.0 | hard RE, no deliverable |
| kv-store-grpc | 1.0 | construct + background process |
| log-summary-date-ranges | 1.0 | construct |
| pypi-server | 1.0 | construct + server (agent hung after) |
| merge-diff-arc-agi-task | 1.0 | git merge + small algo |
| regex-log | 0.0 | almost-right regex |
| schemelike-metacircular-eval | 0.0 | analysis without ship |
| path-tracing | 0.0 | RE without ship |
| caffe-cifar-10 | 0.0 | env disk/apt, never built |
| qemu-alpine-ssh | n/a | apt 404 in agent install |
| pytorch-model-recovery | n/a | apt GPG error in agent install |

## Observations from the full logs

### Medium construct tasks

Barney with `qwen3.8` finished multi-step build and config tasks when the deliverable was concrete files plus a checkable command. Examples from this slice:

- grpc KV server
- nginx logging
- openssl cert pack
- CSV log summary
- git merge plus ARC
- vectorops plus pypiserver

Review often failed once, then passed, on openssl, nginx, log-summary, and merge-diff. The second pass used richer console evidence.

### Hard or open-ended tasks

On reverse-engineering and invent-the-program tasks the model reasoned and shipped no artifact:

- `write-compressor`: `python3` was missing and `data.comp` was never written. Review pin “Not yet written” matched the disk.
- `path-tracing`: objdump loop. `image.c` was never written.
- `schemelike`: design monologue. `eval.scm` was missing or unproven.

### Near-miss tasks

- `regex-log`: wrote `/app/regex.txt`. Review flagged `.*?` versus last-date, and the agent kept rewriting the file with `fs_edit` without a local gold test. The verifier still failed two dates.
- `sanitize-git-repo`: secrets were replaced and 2/3 tests passed. An extra path was touched, so `test_no_other_files_changed` failed.

### Agent hang

`pypi-server`: after a thinking turn the status stayed `acting` for about 25 minutes. Sqlite and transcript stopped updating, and no live Ollama call remained. Package and server were already correct, so the verifier still scored 1.0 after kill −9 produced exit 137.

### Infra outside Barney

- `qemu-alpine-ssh` and `pytorch-model-recovery` failed in `apt-get install` during agent setup (404 / invalid GPG via `198.18.0.161`). The agent never started.
- `caffe-cifar-10`: the agent ran, but apt archives had no free space and a Caffe build never started.

## What this slice showed

1. On medium construct Terminal-Bench tasks in this 15-slice, 7 of 15 scored reward 1.0. Batches A and B scored 7 of 10.
2. Hard fails in this slice were mostly a missing artifact, which review pins caught.
3. `sanitize-git-repo` failed because an extra path changed.
4. `regex-log` failed after a written file that still missed verifier dates.
5. `pypi-server` showed a hang after a correct deliverable.
6. Batch C mixed apt, GPG, and disk errors with agent score. Infra errors are listed separately above.

How to re-run Harbor: [Evals](../evals.md). Index: [Proof](README.md).

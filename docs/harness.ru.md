# Автономия harness

**Русский** · [English](harness.md)

Физические ворота безопасной автономии: лестница разрешений, пауза elicitation,
world-state после compact, консолидация памяти, risk review, роли/mailbox,
workspace-delta steer, профили sandbox и протокол start vs steer.

> В коде и документации — только нейтральные имена.  
> Автономия без границ — не цель.

## Слои

| Слой | Суть | Код |
|---|---|---|
| **P0 ApprovalLadder** | `unless_trusted` / `on_request` / `on_failure` / `never`; high-risk спрашивает | `ApprovalLadder.ts` |
| **P0 ExecPolicyAmendment** | Запоминает allow как prefix; hard deny всегда сильнее | `ExecPolicyAmendment.ts` |
| **P0 ElicitationGate** | Пауза mid-tool до `/approve`, `/deny` или steer | `ElicitationGate.ts` |
| **P0 WorldState** | Compact → машинное состояние продолжения | `worldState.ts` |
| **P1 MemoryConsolidator** | Preference vs task, redact, бюджет ~10KB | `memoryConsolidator.ts` |
| **P1 RiskReviewPass** | Reopen done при secret/destructive/unverified | `riskReviewPass.ts` |
| **P1 Roles + Mailbox** | Контракты ролей + почта между агентами | `AgentRoleSpec.ts`, `AgentMailbox.ts` |
| **P1 WorkspaceDeltaSteer** | Опрос mtime → tagged steer | `WorkspaceDeltaSteer.ts` |
| **P2 Session sandbox / Codemode / Steer** | Песочница сессии (по умолчанию выкл) и протокол очередей | `OsSandbox.ts`, `codemode.ts`, `MessageQueue.ts` |
| **P0 Rewind** | Откат worktree + транскрипт + заметки хода | `sessionRewind.ts`, `/rewind` |
| **P0 Child runs** | Диффы, бюджет, abort, HITL на родительской сессии | `ChildRunRegistry.ts` |
| **P1 Plan freeze** | Первый `plan_set` фиксирует чеклист; done-gate сверяет evidence | `planFreeze.ts` |
| **P1 Индекс worktree** | `code_map` по идентификаторам | `worktreeIndex.ts` |
| **P1 Секретные файлы** | `.env` / ключи закрыты до `/allow-secret` | `secretPath.ts` |

## Управление

| Команда / env | Эффект |
|---|---|
| `/approve <signature>` | Session allow + amendment → Light tooling |
| `/deny <signature>` | Session deny |
| Steer на паузе | Ответ на elicitation |
| `BARNEY_APPROVAL_MODE` | Режим лестницы |
| `BARNEY_AUTO_APPROVE_TOOLS=1` | Без интерактива (CI) |
| Shift+S / `/sandbox` | Песочница сессии (по умолчанию выкл) |
| `/sandbox-allow <host>` | Allowlist исходящих хостов этой сессии |
| `BARNEY_CODEMODE_PROFILE` | Профиль codemode |

## Связано

- [Constrain](constrain.ru.md) · [Operator](operator.ru.md) · [Individuation](individuation.ru.md)

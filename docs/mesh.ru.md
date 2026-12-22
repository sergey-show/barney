# Barney Mesh (SMP)

**Русский** · [English](mesh.md)

**Собственный протокол**: отдельные дома Barney находят друг друга, собирают общий слой опыта, выбирают одного исполнителя по весу домена и ведут быстрый канал арены, который схлопывается в одно решение.

Статус: **v1 в коде** (opt-in). Включение: `BARNEY_MESH_DIR` (общий каталог) или `BARNEY_MESH=1` (шина в локальном home). CLI: `barney mesh status`, `barney mesh trust <mesh_id>`.

Код:

| Кусок | Путь |
|---|---|
| Типы / FSM / election / арена / Commons | `src/application/mesh/*` |
| Folder bus (ADR-001 A) | `src/infrastructure/mesh/FolderMeshBus.ts` |
| Runtime | `src/application/mesh/MeshRuntime.ts` |
| Kernel / DriveSolve | heartbeat + park advisor + ArenaDigest + graft pull |

Локальный субстрат:

| Кусок | Путь |
|---|---|
| Graft капсул | `src/application/autonomy/capsuleGraft.ts`, `Kernel.importCapsule` |
| Веса доменов | `src/application/autonomy/domainSubBodies.ts` |
| Закон опыта / допуск тела | `src/application/experience/*` |
| Почта / роли в процессе | `AgentMailbox.ts`, `AgentRoleSpec.ts`, team tools |
| Доверие (оператор ↔ инструменты) | `ApprovalLadder.ts`, outside grants |

Связано: [Опыт](experience.ru.md) · [Автономия](autonomy.ru.md) · [Harness](harness.ru.md) · [Индивидуация](individuation.ru.md)

---

## Зачем новый протокол

Вложенные специалисты в одном Kernel делят память и worktree. Это **не** mesh:

- нет discovery между домами;
- нет общего слоя опыта с чужим допуском;
- нет election по опубликованному весу домена;
- нет распределённого fan-in, который схлопывается в один commit исполнителя.

Копировать чужие «swarm»-продукты — ломать законы Barney (неизменяемое ядро, карантинный graft, редкая запись опыта). SMP — родной протокол.

---

## Жёсткие законы

1. **Ядро локально и неизменно** — в mesh уходит только тело/опыт под карантином.
2. **Чужой опыт = graft** — всегда `quarantine → локальное proof / bodyAdmission`; никогда «поверили на слово».
3. **Один executor на quest** — остальные advisors; нет комитета исполнителей.
4. **Вес роли измерим** — из опубликованных `DomainSubBody` / capability band, не из самоотчёта LLM.
5. **Арена ≠ память** — быстрый канал эфемерен; в Commons только прошедшее admission.
6. **Samost личный** — запись Самости не общая на запись; навыки/уроки могут федеративно расходиться.

---

## Три плоскости

| Плоскость | Задача | Живучесть |
|---|---|---|
| **Presence** | Найти пиров, войти в круг | Heartbeat-карточки (TTL) |
| **Arena** | Быстрый поток quest → один commit | Append-only лог на quest |
| **Commons** | Общий слой опыта | Федерация карантина |

```text
┌──────────── Presence (MeshCard heartbeat) ────────────┐
│  peer A ●────● peer B ●────● peer C                   │
└───────────────────────┬───────────────────────────────┘
                        │ QUEST_OPEN
                        ▼
┌──────────── Arena (fan-in к Executor) ────────────────┐
│  advisors: HINT / CAPSULE_OFFER / CHALLENGE           │
│  executor: PROBE / SOLUTION_DRAFT / COMMIT            │
└───────────────────────┬───────────────────────────────┘
                        │ admitGraft + bodyAdmission
                        ▼
┌──────────── Commons (опциональный publish) ───────────┐
│  failure_rule / skill meta + source_mesh_id + hash    │
└───────────────────────────────────────────────────────┘
```

---

## Идентичность: MeshCard

Узел публикует карточку (heartbeat ~30–60 с; истечение после ~2–3 пропусков):

```text
mesh_id        стабильный сетевой id (не только локальный agent_*)
agent_id       локальный AgentId
endpoint       как достучаться до presence/arena
task_class     класс задачи
domains[]      { key, band, strength, skill_count, updated_at }
caps[]         graft_out | advise | execute
pubkey         опциональная аттестация
home_epoch     поколение тела / ревизия дома
```

`domains[]` строится через уже существующие `buildDomainSubBodies` / `scoreDomainBand` — **опубликованные** числа, не заявления в промпте.

Вступление в **MeshCircle**: взаимный accept + политика доверия оператора (например trust peer в домене `shell|code|…`).

---

## Жизненный цикл quest

```text
OPEN → BIDDING → ELECTED → ARENA → COMMIT → (GRAFT_BACK?) → CLOSED
              ↘ SOLO / ABORT
```

| Фаза | Кто | Что |
|---|---|---|
| `OPEN` | Herald (получатель или ротатор) | `QUEST_OPEN{goal, domain_hint, budget}` |
| `BIDDING` | Каждый peer | `BID{domain_key, strength, band, evidence_refs, mode}` где `mode ∈ {execute, advise, abstain}` |
| `ELECTED` | Детерминированный elect | **Executor** + набор **Advisor** |
| `ARENA` | Advisors + Executor | Типизированные сообщения; акт у executor |
| `COMMIT` | Executor | Финальное решение + локальный review |
| `GRAFT_BACK` | Опционально | Advisors могут забрать допущенные капсулы |
| `CLOSED` | Протокол | Закрыть quest; сбросить курсор арены |

Жёсткие таймауты (дух idle watchdog): секунды на bidding, arena из бюджета quest, дедлайн commit.

### Election (детерминированный)

1. Учитывать bids с пересечением `domain_key` (из hint или токенов цели).
2. Max опубликованный `strength`; затем выше `band`; затем больше frozen в evidence; затем lex `mesh_id`.
3. Если все слабые → `SOLO` (только локально) или advise-only без lease исполнителя.
4. LLM не голосует за роль.

---

## Сообщения арены

Канал: `arena/{quest_id}` — append-only; достаточно causal/lamport (глобальный total order не обязателен).

| Тип | От кого | Смысл |
|---|---|---|
| `HINT` | advisor | Короткий факт, путь, риск |
| `CAPSULE_OFFER` | advisor | Хэш + meta (тело — по pull) |
| `PROBE` | executor | Запрос опыта по теме X |
| `EVIDENCE` | любой | Указатель на тест/лог/путь |
| `SOLUTION_DRAFT` | executor | Черновик |
| `CHALLENGE` / `NACK` | advisor | Регрессия / дыра |
| `COMMIT` | executor | Закрепить акт → локальный review |

**Сводка для исполнителя:** в контекст идёт `ArenaDigest` (топ hints, принятые offer, открытые challenge) — не сырой flood в окно LLM.

Распределённый поток = один лог (файл / SQLite / брокер). «Собралось в решение» = только `COMMIT` + локальные review-ворота executor’а.

---

## Commons (общий слой опыта)

Не общая «база правды», а **федерация карантина**:

```text
Advisor --CAPSULE_OFFER--> Executor
Executor --importCapsule / admitGraft--> локальный quarantine
локальный ZPD-3 / bodyAdmission
  ├─ admit  → опционально COMMONS_PUBLISH (правило / skill meta)
  └─ reject → только provenance
```

Писать (предложение по умолчанию): **failure_rule** и **skill meta** после локального admit, с `source_mesh_id` + content hash.

Читать как ещё одну полку recall (`learned` + provenance `mesh:…`) для `bodyFastPath` / опыта.

Эпизоды в Commons — позже по желанию; Samost — никогда.

---

## Доверие

| Слой | Механизм |
|---|---|
| Оператор ↔ узел | Уже есть ApprovalLadder / outside grants |
| Peer ↔ peer | Членство в круге + доверие по домену |
| Капсула | Provenance graft + локальный re-proof |
| Репутация | Позже: admit/reject по `mesh_id` (не v1) |

Нет «исполни от моего имени» без политики оператора. Нет слепого доверия к заявленной силе без карточек домена.

---

## Транспорт (v1)

**Принято:** общая папка (`BARNEY_MESH_DIR`). См. [ADR-001](decisions/ADR-001-barney-mesh.md).

Gossip и брокер — позже; типы сообщений не меняются.

---

## Чего не смешивать

| Анти-паттерн | Почему |
|---|---|
| Общий writable Samost | Ломает индивидуацию |
| Несколько executor без election | Размывает доставку |
| LLM выбирает роль | Нарушает измеримый вес |
| Слепое доверие peer’у | Обход graft / body admit |
| Арена как вечная память | Раздувание контекста, ложный «опыт» |

---

## Срезы реализации (v1 сделано)

1. Типы SMP + FSM quest — `src/application/mesh/questFsm.ts`
2. Presence + MeshCard — folder bus + heartbeat 2 с, когда mesh включён
3. Election из опубликованных `DomainSubBody`
4. Лог арены + `ArenaDigest` в DriveSolve; advisor паркуется
5. `CAPSULE_OFFER` → `importCapsule` / `admitGraft` (карантин)
6. Publish в Commons после локального body admission (`failure_rule` / `skill_meta`)

---

## Связь с team tools в одном процессе

`agent_spawn` / `agent_delegate` / mailbox остаются путём **одного дома**. SMP — для кругов **между домами**. Позже можно спроецировать вложенных специалистов на роли арены внутри дома, всё ещё под одним lease исполнителя.

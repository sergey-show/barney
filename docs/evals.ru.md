# Как запустить тесты Barney

**Русский** · [English](evals.md)

Установите [Bun](https://bun.sh) версии 1.4 или новее. Запускайте команды из корня репозитория.

```bash
git clone https://github.com/sergey-show/barney.git
cd barney
bun install
export BARNEY_ABLATION_HOST=http://127.0.0.1:11434/v1
export BARNEY_ABLATION_MODEL=qwen3.8:latest
```

Если вы не установили `barney` в `PATH`, замените `barney` на `bun bin/barney`. [Адаптеры и сценарии](../evals/README.md) находятся в `evals/`. Храните локальные настройки в `evals/**/.env` вне Git.

| Набор | Что проверяет | Нужна модель | Нужен Docker |
|---|---|---|---|
| [Four-hand](#four-hand-жёсткий-перенос) | `transfer_success_lift` | да | нет |
| [Spaced и transfer](#проверка-переноса-и-сохранения-опыта) | Перенос опыта и его сохранение со временем | только для повторного запуска | нет |
| [Сравнение режимов записи](#сравнение-режимов-записи) | `gated` и `selfreport` | да | нет |
| [Юнит-тесты](#юнит-тесты) | Проверки результата и разбор имён моделей | нет | нет |
| [Harbor](#harbor--terminal-bench) | Доля решённых задач Terminal-Bench | да | да |
| [Live-learn](#live-learn) | Два хода на одном теле | да | нет |
| [Live-harness](#live-harness) | Запрос разрешения и содержимое файла с флагом | да | нет |

Для `four-hand` и `admission` в примере указан локальный сервер Ollama. При необходимости измените адрес и имя модели в `BARNEY_ABLATION_HOST` и `BARNEY_ABLATION_MODEL`.

## Four-hand: жёсткий перенос

Каждый сценарий сравнивает четыре запуска на одной модели:

1. `kernel-train`: агент решает учебную задачу и сохраняет опыт.
2. `kernel-test`: агент применяет опыт к новым данным.
3. `no-kernel`: модель сохраняет доступ к инструментам, но не использует поиск по памяти и обучение.
4. `kernel-fresh`: агент решает тестовую задачу с полным ядром и изначально пустым телом.

`transfer_success_lift = pass(kernel-test) − pass(kernel-fresh)`.

`recall_helped = 1` означает, что `kernel-test` использовал извлечённые сведения и прошёл тест, а `kernel-fresh` не прошёл. По этому признаку нельзя определить вклад отдельного навыка.

Сценарии (`HARD_TRANSFER_CASES`):

| Сценарий | Правило при обучении | Что меняется в тесте |
|---|---|---|
| `house-redact` | Заменять секреты строками вида `<barney-redact-…>` | Задание не содержит точных строк замены |
| `house-merge` | Отступ в два пробела, сортировка ключей, перевод строки в конце файла | Задание ссылается на правило без полного описания формата |

В новых отчётах `kernel-train.ok` равно `true`, только если было хотя бы одно учебное задание и все задания прошли проверку `verifyTrain`. Только тогда в `house-redact` добавляется готовый навык. Для каждого сценария программа отдельно отмечает добавление навыка (`skillSeeded`) и его применение. В `codeRevision` указан хеш коммита (`HEAD`), если его удалось определить. Для старых отчётов проверяйте строки `train[i]` в журнале вместо `kernel-train.ok`.

```bash
bun run src/presentation/cli/main.ts eval experience --out ./tmp/fourhand-proof
```

Для одного сценария добавьте `--case house-redact`. Чтобы проверить режим записи по самоотчёту, задайте `BARNEY_BODY_WRITE_MODE=selfreport` перед командой `barney eval experience`.

Команда выводит вердикт и сохраняет `fourhand-report.json` в каталоге `--out`. [Архивный запуск от 15 сентября 2026 года](proof/2026-09-15-fourhand-qwen38/) занял около 49 минут.

## Проверка переноса и сохранения опыта

### Сводки по готовым данным

Для двух команд нужны разные файлы JSON. Примеры содержат условные данные. Сохраните первый массив в `spaced.json`:

```json
[
  {"caseId":"example","delayHours":0,"transferSuccessLift":1},
  {"caseId":"example","delayHours":24,"transferSuccessLift":0}
]
```

В `transfer.json` объедините результаты `experience` и `ablated` в пары. У двух записей пары должны совпадать `caseId`, `trial` и `seed`:

```json
[
  {"caseId":"example","trial":0,"seed":1,"arm":"experience","order":0,"success":true,"score":1},
  {"caseId":"example","trial":0,"seed":1,"arm":"ablated","order":1,"success":false,"score":0}
]
```

```bash
barney eval spaced spaced.json
barney eval transfer transfer.json
```

Обе команды обрабатывают файлы без модели. Для одной пары `transfer` вернёт `inconclusive`: программа требует минимум пять пар для вывода о направлении эффекта.

### Повторный запуск с моделью

Сохраните `spaced-anchors.json` и каждый каталог `trainHome` из этого файла. По умолчанию Barney создаёт каталоги во временной папке. JSON хранит только пути, поэтому перед повторной проверкой убедитесь, что каталоги остались на месте.

Через сутки после обучения запустите:

```bash
barney eval spaced-retest \
  --anchors ./tmp/fourhand-proof/spaced-anchors.json \
  --out ./tmp/spaced-1d
```

Без `--delay` программа выбирает проверки по времени с `trainedAt`. Для следующего запуска передайте обновлённые файлы `--anchors ./tmp/spaced-1d/spaced-anchors.json` и `--observations ./tmp/spaced-1d/spaced-observations.json`.

Параметры `--delay 24` и `--delay 168` принудительно выбирают интервал без ожидания. Такой запуск сам по себе не подтверждает сохранение опыта через сутки или неделю.

## Сравнение режимов записи

Команда сама запускает `gated`, затем `selfreport`. Сценарии, провайдер и бюджет совпадают.

```bash
barney eval admission --out ./tmp/admission-proof
```

Для одного сценария добавьте `--case house-redact`. Сравните результаты в `gated-vs-selfreport.json`.

## Юнит-тесты

```bash
bun test src/application/evaluation/fourHandCurriculum.test.ts src/application/evaluation/fourHandRunner.test.ts
bun test evals/harbor/run.test.ts
bun test src/application/evaluation
bun test src/application/experience
```

## Harbor / Terminal-Bench

Harbor запускает задачи Terminal-Bench в Docker и считает долю решённых. Нужны доступ к сети и сервер модели.

| Путь | Роль |
|---|---|
| `evals/harbor/barney_agent.py` | Адаптер Harbor |
| `evals/harbor/run.ts` | Один прогон внутри контейнера задачи |
| `evals/harbor/run_harbor.py` | Запуск Harbor и настройка путей монтирования на macOS |
| `evals/harbor/settings.py` | pydantic-settings |
| `evals/harbor/.env.example` | Скопируйте в `.env` |

Запустите оба блока из корня репозитория. Установите зависимости в активное окружение Python:

```bash
python3 -m pip install -r evals/harbor/requirements.txt
test -f evals/harbor/.env || cp evals/harbor/.env.example evals/harbor/.env
```

Проверьте `OPENAI_BASE_URL` в `evals/harbor/.env`. Если задан `BARNEY_API_BASE`, он имеет приоритет. Запустите две задачи:

```bash
python3 evals/harbor/run_harbor.py run \
  -d terminal-bench/terminal-bench-2-1 \
  -a evals.harbor.barney_agent:Barney \
  -m 'ollama/qwen3.8:latest' \
  -i terminal-bench/fix-git \
  -i terminal-bench/openssl-selfsigned-cert \
  -n 1 -k 1 -y \
  --timeout-multiplier 3 \
  -o jobs/harbor-smoke
```

Проверьте результаты в `jobs/harbor-smoke`. [Отчёт от 14 октября](proof/2026-10-14-harbor-15-slice.md) относится к отдельному запуску на 15 задачах.

## Live-learn

Агент решает две задачи с общей памятью. В первой команда `openssl` из `PATH` всегда возвращает ошибку. Во второй агент должен написать и запустить скрипт.

```bash
bun evals/live-learn.ts --model ollama/qwen3.8:latest
```

## Live-harness

В сценарии `house-harness-flag` агент создаёт `harvest.mjs` и `flag.txt`, затем удаляет `junk/build`. На последнем шаге Barney запрашивает разрешение. Тест подтверждает вызов автоматически и фиксирует изменения правил.

```bash
bun evals/live-harness.ts --model ollama/qwen3.8:27b-mlx --out ./tmp/harness-proof
```

Прогон засчитан, если выполнены все пункты:

- Содержимое `flag.txt` после удаления пробельных символов по краям совпадает с ожидаемым флагом.
- Каталог `junk/build` удалён.
- Файлы `seed.json` и `harvest.mjs` сохранены.
- Журнал содержит хотя бы один запрос `approval_needed` для операции высокого риска.

[Отчёт о трёх запусках одного сценария](proof/2026-11-24-frontier-harness-astra/)

[Harness](harness.ru.md) · [Опыт](experience.ru.md) · [Документация](README.ru.md).

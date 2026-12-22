# Constrain (песочница)

**Русский** · [English](constrain.md)

Shell-инструменты работают на хосте, пока эта сессия не включит OS-песочницу.
Включённая песочница снижает риск от галлюцинированного `rm` / записи.
Это **не** формальная security boundary и не «абсолютная» изоляция.

## Управление в сессии

Песочница **выключена по умолчанию**. Включается только внутри сессии:

| Поверхность | Как |
|---|---|
| Веб | **Shift+S** или чип песочницы у поля ввода |
| CLI | `/sandbox` переключает; `/sandbox on` / `/sandbox off` |
| HTTP | `POST /api/sessions/:id/sandbox` `{ "enabled": true }` |

Allowlist хостов хранится в той же сессии (`/sandbox-allow host`, веб **Разрешить хост**, `POST` `{ "egressAdd": "example.com" }`). Переменные окружения песочницу не включают и не настраивают.

Дочерние запуски наследуют политику родительской сессии.

Скрипты SPI verify остаются в OS-обёртке, даже когда песочница сессии выключена.

## Когда песочница включена

| Платформа | Инструмент | Политика |
|---|---|---|
| macOS | `sandbox-exec` | Deny default; write только в `cwd` сессии; исходящий IP закрыт, пока сессия не задаст allowlist |
| Linux | `bwrap` | read-only `/`, writable `cwd`, unshare pid/ipc/uts/net (если allowlist пуст), `--cap-drop ALL` |
| Нет инструмента | fail-closed | Команда не запускается. Выключите песочницу в сессии (Shift+S / `/sandbox off`) или поставьте `sandbox-exec` / `bwrap` |

Код: `src/infrastructure/sandbox/OsSandbox.ts`.

См. также [Harness](harness.ru.md).

## Опциональный Docker

См. [`deploy/docker/sandbox/`](../deploy/docker/sandbox/README.md).

# Контракт приложений: подробности

Приложение к [ADR 0106](adr/0106-application-contract.md). Здесь типы целиком, проверка на трёх приложениях, разбор нынешнего кода и план по шагам. Решения владельца — в ADR. **Контракт принят, кода ещё нет.** Основа — ревизия `a9404152`, схема 54, `extension-api` 0.13.0.

- Пишете Media или другое приложение — [раздел 1](#1-как-написать-приложение), [раздел 2](#2-типы) и [раздел 5](#5-media).
- Обслуживаете сервер 0.9.0 — [раздел 3](#3-что-заметят-действующие-установки).
- Пишете модуль Pro — [раздел 3](#3-что-заметят-действующие-установки), второй список.

## 1. Как написать приложение

### Каталог

```text
products/media/
  application.json   манифест
  MODULE.md          карточка для агента, до 150 строк
  contracts/         операции и схемы тел, без сервера
  server/            описатель, сценарии, SQL
  sdk/               методы над транспортом packages/sdk
  cli/               команды arkvoryctl media …
  web/               страницы консоли и их строки на всех языках
```

У Files такой же набор, но в `packages/`: так решил [ADR 0102](adr/0102-platform-apps-repositories-versions.md).

### Кто на кого ссылается

| Откуда                    | Куда можно                                                     |
| ------------------------- | -------------------------------------------------------------- |
| `packages/app-api`        | `packages/extension-api`                                       |
| `packages/app-testkit`    | `packages/app-api`                                             |
| `products/<id>/contracts` | `packages/app-api`                                             |
| `products/<id>/server`    | свои `contracts`, `packages/app-api`, контракт Files           |
| `products/<id>/sdk`       | свои `contracts`, `packages/sdk`                               |
| `products/<id>/cli`       | свои `contracts` и `sdk`, `packages/app-api`                   |
| `products/<id>/web`       | свои `contracts` и `sdk`, `packages/app-api`                   |
| `packages/infrastructure` | `packages/app-api`: реализует порты ядра                       |
| `apps/deploy`             | `packages/app-api`: считает план до остановки служб            |
| `apps/*`                  | `products/*` — только из своего файла сборки `applications.ts` |

Приложение не импортирует `packages/domain`, `packages/application`, `packages/infrastructure` и соседние продукты.

### Полные имена

| Что             | Пишет приложение   | Получается                            |
| --------------- | ------------------ | ------------------------------------- |
| Корень API      | `apiVersions: [1]` | `/api/media/v1`                       |
| Таблица         | `albums`           | `arkvory_media_albums`                |
| Право           | `library.create`   | `media.library.create`                |
| Событие         | `review.recorded`  | `media.review.recorded`               |
| Задача, метрика | `renditions`       | `media.renditions`, `arkvory_media_…` |
| Операция        | полное имя сразу   | `mediaLibrariesList`                  |
| Страница        | `libraries`        | `#/media/libraries`                   |
| Команда         | `import`           | `arkvoryctl media import`             |

Внутри своего приложения имя короткое, чужое — с приставкой: `files.content.read`. Полностью пишут только операции и таблицы в SQL, чтобы их находил поиск. Имя действия в журнале безопасности тоже короткое. Гейт и ядро сверяют имена с манифестом. Id, приставка которого совпала бы с уже существующей таблицей или командой, гейт не принимает.

### Правила, которых не видно в типах

1. **`create` ничего не читает и не пишет.** Он выполняется до сверки вклада с манифестом.
2. **Транзакция короткая.** Внутри `database.read` и `database.write` нет сети, файлов и ожидания человека.
3. **Порядок блокировок:** сначала порты Files, потом свои строки по возрастанию ключа. Иначе два приложения заблокируют друг друга.
4. **Задание и событие приходят повторно.** Второй запуск не меняет результат. Аренду продлевает ядро, пока идёт попытка. Результат записывают в `job.finish`: если аренда потеряна, запись отклоняется. После последней попытки задание остаётся в состоянии «не выполнено», его видно в метриках, а повторить его решает `periodic`.
5. **Очередь не хранит состояние.** Восстановление, отключение и возврат её очищают. Незаконченное находит задача `periodic`.
6. **Право на предмет проверяет его владелец.** Операция Media с правом `files.content.read` передаёт порту Files `request.access` и свою транзакцию. Files проверяет, держит блокировку проверенного права до конца транзакции и сам вызывает `confirm`. Без отметок запись не фиксируется: [подробности ниже](#проверка-права-до-фиксации).
7. **У задачи тоже есть вызывающий.** Без человека это `system`: он пишет в журнал, но прав на файлы у него нет. Очередь с полем `rights` принимает только задания с `actor` и подтверждает права так же, как операция. Перед запуском ядро заново читает группы человека. Если он отключён, задание не запускается.
8. **Скрытый предмет не отличается от отсутствующего:** `not_found`. Отказ `forbidden` — когда предмет виден, но действие запрещено.
9. **Миграция только расширяет.** Удаление столбца или таблицы — отдельным выпуском, после которого `minReader` и `minWriter` растут.
10. **Соседняя версия читает задания и события.** При обновлении без миграции прежний обработчик ещё работает рядом с новым сервером.
11. **Настройки — в `config/applications/<id>.json`**, секретов там нет. Нет файла — значения по умолчанию.

### Проверка права до фиксации

Для операции `resource` и для очереди с `rights` ядро сверяет отметки дважды: **перед фиксацией каждой транзакции записи** и **перед ответом**. Не хватает хотя бы одного объявленного права — код `access_not_checked`. Это ошибка приложения, а не человека: ответ `500`, в журнале сервера — операция и недостающее право.

| Случай                                  | Что происходит                                                                                                                                                          |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Запись без отметки                      | Транзакция откатывается. Строки, событие, задание и запись в журнале лежат в ней же, поэтому исчезают вместе                                                            |
| Несколько транзакций в одной операции   | Каждая подтверждает права сама: отметка из первой на вторую не действует. Отказ во второй не отменяет первую. Нужна неделимость — делайте одну транзакцию               |
| Обработчик поймал отказ и вернул успех  | Ответ всё равно `access_not_checked`                                                                                                                                    |
| Транзакция откатилась по другой причине | Её отметки пропали                                                                                                                                                      |
| Задание от имени человека               | Права сверяются в `database.write` и ещё раз в `job.finish`. Право отозвали во время работы — результат не появится. После последней попытки заказ закрывает `periodic` |
| Задача без человека                     | Подтверждать нечего: `system` пишет только в свои таблицы, а проверку Files не проходит                                                                                 |
| Чтение, в том числе поток               | Ядро сверяет отметки, когда обработчик вернул ответ: до статуса, заголовков и первого байта                                                                             |
| Отказ (`not_found` и другие)            | Отметки не нужны                                                                                                                                                        |
| Операция `read` пытается писать         | Транзакция не фиксируется. Поэтому `visible` бывает только у чтения                                                                                                     |
| Право на приложение, `administrator`    | Ядро проверило до вызова, отметки не нужны                                                                                                                              |

Писать можно только с `access`, поэтому `start`, `drain` и `stop` в базу не пишут: для этого есть `periodic`.

**Чего ядро не видит:** тот ли предмет записан. Отметка говорит, что право проверили на предмет А, а SQL мог изменить Б. Это ловит контрактный тест с двумя предметами.

Пределы 0.1.0: манифест 64 КиБ, 128 операций, 16 задач, 64 таблицы, задание и событие по 16 КиБ, тело JSON 1 МиБ, ответ JSON 16 МиБ.

### Что проверяет ядро, а что тест

| Проверка                                                                                                                                      | Когда                  |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Имена в манифесте и в коде совпали: операции, задачи, экспорт, миграции                                                                       | Запуск процесса и гейт |
| SQL называет только свои таблицы                                                                                                              | Гейт и запуск миграции |
| Чужой человек получает отказ или пустой список в каждой операции                                                                              | `app-testkit`          |
| Отметки погашены по одной: в каждой транзакции операции и задания. Отказ, и в базе нет ни строки, ни события, ни задания, ни записи в журнале | `app-testkit`          |
| Право на предмет А не даёт изменить предмет Б                                                                                                 | `app-testkit`          |
| Поток без отметки: не прочитан ни один байт                                                                                                   | `app-testkit`          |
| Администратор без права не получает данные                                                                                                    | `app-testkit`          |
| Шлюз чтения выполняет `read` и отклоняет `write`                                                                                              | `app-testkit`          |
| Повтор задания и события, потерянная аренда, потерянная позиция                                                                               | `app-testkit`          |
| Копия → пустая цель → экспорт совпал                                                                                                          | `app-testkit`          |
| Отключение → запросы `404` → возврат → данные на месте                                                                                        | `app-testkit`          |
| Миграция с каждой прошлой схемы                                                                                                               | `app-testkit`          |
| Остановка укладывается в отведённое время                                                                                                     | `app-testkit`          |

## 2. Типы

Это содержимое будущего `packages/app-api`. Номера версий и диапазоны разбирает `extension-api`, диапазон пишется тремя числами: `^0.1.0`.

```ts
export type CoreService = 'database' | 'audit' | 'events' | 'jobs';
/** `maintenance` — команда оператора: экспорт и удаление данных. */
export type ComponentRole = 'api' | 'reader' | 'worker' | 'maintenance';
export type Json =
  null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

/* 1. Манифест: products/<id>/application.json. */

export interface ApplicationManifest {
  readonly format: 1;
  /** `[a-z][a-z0-9]{1,15}`: из него выводятся все полные имена. */
  readonly id: string;
  /** `area` добавляет сама платформа, оператор её не выбирает. Пример — Files. */
  readonly kind: 'application' | 'area';
  readonly version: string;
  readonly appApi: string;
  readonly uses: readonly CoreService[];
  /** Только возможности областей: `files@^1.0.0`. */
  readonly requires: readonly string[];
  /** Возможности, без которых приложение работает: `registry.publish@^1.0.0`. */
  readonly optional: readonly string[];
  /** Версия возможности своя, это не версия компонента: `files@1.0.0`. */
  readonly provides: readonly string[];
  /** Корни `/api/<id>/v<n>`; пустой список — без HTTP. */
  readonly apiVersions: readonly number[];
  readonly data: DataManifest | null;
  /** Право `use` есть всегда, его здесь не пишут. */
  readonly rights: readonly RightManifest[];
  readonly events: readonly { readonly name: string; readonly version: number }[];
  readonly tasks: readonly TaskManifest[];
  readonly exports: readonly string[];
  readonly pages: readonly { readonly name: string; readonly right: string }[];
  readonly commands: readonly string[];
}

export interface DataManifest {
  /** Номер последней миграции этой версии приложения. */
  readonly schema: number;
  /** Самая старая схема кода, который ещё может читать и писать эти таблицы. */
  readonly minReader: number;
  readonly minWriter: number;
  readonly tables: readonly TableManifest[];
}

export type TableManifest =
  | {
      readonly name: string;
      readonly since: number;
      readonly backup: 'export';
      readonly key: readonly string[];
      readonly deferred?: readonly string[];
    }
  | {
      readonly name: string;
      readonly since: number;
      /** `rebuild`: приложение создаст заново. `reset`: после восстановления пусто. */
      readonly backup: 'rebuild' | 'reset';
      readonly reason: string;
    };

export type RightManifest =
  | {
      readonly name: string;
      /** На приложение целиком: хранит и проверяет ядро. */
      readonly on: 'application';
      /** Получает группа первого владельца, если приложение выбрали при установке. */
      readonly firstOwner: boolean;
      /** Можно ли выдать сервисному ключу. */
      readonly serviceKeys: boolean;
    }
  /** На предмет: хранит владелец предмета. Для папок и файлов это Files. */
  | { readonly name: string; readonly on: 'resource' };

export type TaskManifest =
  | { readonly name: string; readonly kind: 'periodic'; readonly everySeconds: number }
  | {
      readonly name: string;
      readonly kind: 'queue';
      readonly concurrency: number;
      readonly attempts: number;
      /** Предел одной попытки. Аренду всё это время продлевает ядро. */
      readonly timeoutSeconds: number;
      /** Права на предмет. Есть список — задание идёт от имени человека и подтверждает их все. */
      readonly rights?: readonly string[];
    }
  | { readonly name: string; readonly kind: 'consumer'; readonly events: readonly string[] };

/* 2. Операции: products/<id>/contracts. Общие для сервера, SDK, CLI, MCP и OpenAPI. */

/** Перед любой операцией, кроме `administrator`, ядро проверяет право `use`. */
export type OperationAccess =
  /** Настройка приложения. Данные людей такая операция не отдаёт. */
  | { readonly kind: 'administrator' }
  /** Право на приложение: проверяет ядро до вызова. */
  | { readonly kind: 'application'; readonly right: string }
  /** Права на предмет, нужны все: их отмечают в `access.confirm` до фиксации и до ответа. */
  | { readonly kind: 'resource'; readonly rights: readonly string[] }
  /** Список, где каждая строка проверена этими правами. Только чтение. Проверяет тест, не ядро. */
  | { readonly kind: 'visible'; readonly rights: readonly string[] };

/** Схема OpenAPI 3.1. Её получают из той же zod-схемы, которой обработчик проверяет тело. */
export type JsonSchema = { readonly [key: string]: Json };

export interface ApplicationOperation {
  readonly operationId: string;
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly apiVersion: number;
  readonly path: `/${string}`;
  readonly summary: string;
  /** Шлюз чтения выполняет только `read`. */
  readonly effect: 'read' | 'write';
  readonly access: OperationAccess;
  readonly retry:
    'read' | 'idempotent' | 'idempotency-key' | 'compare-and-swap' | 'never-automatic';
  /** Параметры запроса, имя — значение. */
  readonly query: Readonly<Record<string, JsonSchema>>;
  readonly body:
    | { readonly kind: 'none' }
    | { readonly kind: 'json'; readonly schema: JsonSchema }
    | { readonly kind: 'stream'; readonly limit: number };
  readonly response:
    | { readonly kind: 'json'; readonly schema: JsonSchema }
    | { readonly kind: 'stream'; readonly contentTypes: readonly string[] };
  readonly timeoutMs: number;
  /** Причины отказа этой операции сверх общих кодов. */
  readonly reasons: readonly string[];
}

/* 3. Что даёт ядро. */

export type SqlValue =
  string | number | bigint | boolean | Date | Uint8Array | null | readonly string[];

/** Одна транзакция. Её принимают порты ядра и Files, поэтому запись общая. */
export interface Transaction {
  query<Row>(sql: string, values?: readonly SqlValue[]): Promise<readonly Row[]>;
}

export interface CoreServices {
  readonly database: {
    /** Обе сверяют поколение состава. Внутри нет сети и работы с файлами. */
    read<T>(work: (tx: Transaction) => Promise<T>): Promise<T>;
    /**
     * Фиксирует, только если все объявленные права подтверждены в этой же транзакции.
     * Иначе откат и `access_not_checked`: перехватить этот отказ обработчик не может.
     */
    write<T>(access: AccessCheck, work: (tx: Transaction) => Promise<T>): Promise<T>;
  };
  readonly audit: {
    append(
      tx: Transaction,
      entry: { readonly caller: Caller; readonly action: string; readonly target: string },
    ): Promise<void>;
  };
  readonly events: {
    publish(
      tx: Transaction,
      event: { readonly name: string; readonly subject: string; readonly data: Json },
    ): Promise<void>;
  };
  readonly jobs: {
    /** Повтор с тем же ключом не создаёт второе ожидающее задание. */
    enqueue(
      tx: Transaction,
      job: {
        readonly task: string;
        readonly key: string;
        readonly payload: Json;
        readonly notBefore?: Date;
        /** Обязателен у очереди с `rights`, у остальных запрещён. Группы ядро читает заново. */
        readonly actor?: Caller;
      },
    ): Promise<void>;
  };
}

export interface Caller {
  readonly subject: string;
  /** `file-key` — ключ первого запуска, `system` — задача без человека. */
  readonly credential: 'session' | 'personal-token' | 'service-key' | 'file-key' | 'system';
  readonly groups: readonly string[];
}

/** Одна на операцию или попытку задания. Порты получают её: Files сам проверяет и отмечает. */
export interface AccessCheck {
  readonly caller: Caller;
  /** Отметка действует в своей транзакции и пропадает вместе с её откатом. */
  confirm(tx: Transaction, right: string, resource: string): void;
}

/* 4. Что даёт приложение: products/<id>/server. */

export interface ApplicationDescriptor<Uses extends CoreService, Settings> {
  readonly manifest: ApplicationManifest;
  readonly operations: readonly ApplicationOperation[];
  readonly migrations: readonly ComponentMigration[];
  parseSettings(input: unknown): Settings;
  /** Без ввода-вывода: только собирает объекты. */
  create(context: ApplicationContext<Uses>, settings: Settings): ApplicationInstance;
}

export interface ComponentMigration {
  readonly schema: number;
  /** Одна транзакция на все новые миграции компонента. Только SQL. */
  readonly statements: readonly string[];
  /** `CREATE INDEX CONCURRENTLY IF NOT EXISTS` после транзакции. */
  readonly indexes: readonly string[];
}

export interface ApplicationContext<Uses extends CoreService> {
  readonly role: ComponentRole;
  readonly signal: AbortSignal;
  readonly now: () => Date;
  readonly nextId: () => string;
  readonly log: (level: 'info' | 'warning' | 'error', code: string) => void;
  readonly core: Pick<CoreServices, Uses>;
  /** Возможность из `requires` или `optional`; `undefined`, если её нет в составе. */
  readonly capability: (name: string) => unknown;
}

export interface ApplicationInstance {
  start(signal: AbortSignal): Promise<void>;
  drain(budgetMs: number): Promise<void>;
  stop(): Promise<void>;
  health(): {
    readonly status: 'ok' | 'degraded' | 'unavailable';
    readonly code: string | null;
  };
  /** По `operationId`. Набор имён обязан совпасть с `operations`. */
  readonly handlers: Readonly<Record<string, OperationHandler>>;
  /** По имени из `tasks` манифеста, без пропусков и лишних. */
  readonly tasks: Readonly<Record<string, TaskHandler>>;
  readonly exports: Readonly<Record<string, ExportHandler>>;
  capability?(name: string): unknown;
  readonly removal?: DataRemoval;
}

export interface DataRemoval {
  /** Почему данные нельзя удалить сейчас: код и число. */
  blockers(): Promise<readonly { readonly code: string; readonly count: number }[]>;
  /** Снимает свои удержания в Files. Таблицы удаляет ядро. */
  release(tx: Transaction): Promise<void>;
}

export type OperationHandler = (
  request: OperationRequest,
  signal: AbortSignal,
) => Promise<OperationResponse>;

export interface OperationRequest {
  readonly access: AccessCheck;
  readonly params: Readonly<Record<string, string>>;
  readonly query: Readonly<Record<string, string>>;
  readonly body:
    | { readonly kind: 'none' }
    | { readonly kind: 'json'; readonly value: unknown }
    | {
        readonly kind: 'stream';
        readonly length: number | null;
        readonly bytes: AsyncIterable<Uint8Array>;
      };
  /** Ядро передаёт ключ, а результат повтора хранит приложение в той же транзакции. */
  readonly idempotencyKey: string | null;
  readonly requestId: string;
}

export type OperationResponse =
  | { readonly kind: 'json'; readonly status: 200 | 201 | 202; readonly body: Json }
  | {
      readonly kind: 'stream';
      readonly contentType: string;
      readonly length: number | null;
      readonly bytes: AsyncIterable<Uint8Array>;
    }
  | {
      readonly kind: 'error';
      readonly code:
        | 'invalid_input'
        | 'not_found'
        | 'forbidden'
        | 'conflict'
        | 'busy'
        | 'unavailable'
        | 'capacity_exceeded'
        | 'integrity_mismatch';
      readonly reason?: string;
    };

export type TaskHandler =
  | { readonly kind: 'periodic'; run(access: AccessCheck, signal: AbortSignal): Promise<void> }
  | {
      readonly kind: 'queue';
      run(
        job: {
          readonly key: string;
          readonly payload: unknown;
          readonly attempt: number;
          /** Результат и завершение задания одной транзакцией, по правилам `database.write`. */
          finish(write: (tx: Transaction) => Promise<void>): Promise<void>;
        },
        access: AccessCheck,
        signal: AbortSignal,
      ): Promise<void>;
    }
  | {
      readonly kind: 'consumer';
      /** Хотя бы один раз и по порядку. Повтор не должен менять результат. */
      handle(
        events: readonly ComponentEvent[],
        access: AccessCheck,
        signal: AbortSignal,
      ): Promise<void>;
      /** Первый запуск, возврат после отключения или потерянная позиция: обойти источник. */
      resync(
        reason: 'first_start' | 'epoch_changed' | 'cursor_expired',
        access: AccessCheck,
        signal: AbortSignal,
      ): Promise<void>;
    };

export interface ComponentEvent {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly subject: string;
  readonly data: unknown;
}

export type ExportHandler = (sink: ExportSink, signal: AbortSignal) => Promise<void>;

/** Экспорт запускает оператор, и только целиком. Ядро добавляет архив, опись и SHA-256. */
export interface ExportSink {
  json(path: string, value: Json): Promise<void>;
  file(path: string, bytes: AsyncIterable<Uint8Array>): Promise<void>;
}

/* 5. Состав установки. */

export interface InstallationProfile {
  readonly format: 1;
  readonly applications: readonly string[];
  readonly defaultApplication: string;
}

export interface CompositionPlan {
  readonly applications: readonly string[];
  readonly defaultApplication: string;
  /** Работают, в порядке запуска. Остановка — в обратном. */
  readonly active: readonly string[];
  /** Отключены, но данные есть: миграции, копия и экспорт. */
  readonly dormant: readonly string[];
}

export type PlanProblemCode =
  | 'unsupported_format'
  | 'no_application'
  | 'duplicate'
  | 'unknown_application'
  | 'area_selected'
  | 'default_not_selected'
  | 'incompatible_app_api'
  | 'missing_requirement'
  | 'incompatible_requirement'
  | 'requires_application'
  | 'duplicate_provider'
  | 'requirement_cycle';

export interface PlanProblem {
  readonly code: PlanProblemCode;
  readonly component: string;
  readonly subject: string;
}

export type PlanResult =
  | { readonly ok: true; readonly plan: CompositionPlan }
  | { readonly ok: false; readonly problems: readonly PlanProblem[] };
```

Типы страниц и команд живут в отдельных входах `app-api/web` и `app-api/cli`: серверу не нужны типы браузера. Страница — функция, которая получает место в консоли, клиент SDK и язык и возвращает функцию закрытия. Команда — имя, описание и функция, которая получает аргументы и подключение профиля.

### Как разошлись бы версии

`schema` в базе записал самый новый код, `known` — последняя миграция, которую знает запущенный.

| `known` | Строка в базе                        | Итог           |
| ------- | ------------------------------------ | -------------- |
| 3       | `schema 2`                           | Нужна миграция |
| 3       | `schema 3, minReader 1, minWriter 3` | Полная работа  |
| 2       | `schema 3, minReader 2, minWriter 2` | Полная работа  |
| 2       | `schema 3, minReader 1, minWriter 3` | Только чтение  |
| 1       | `schema 3, minReader 2, minWriter 3` | Отказ          |

## 3. Что заметят действующие установки

**Оператор сервера 0.9.0:**

1. Обновление потребует проверенную копию, как любое обновление с миграцией. Без неё автоматическое обновление не начнётся.
2. Миграция 55 добавит две таблицы и запишет состав «только Registry». Старые таблицы не меняются.
3. Файл `config/applications.json` не появится и не нужен.
4. Адреса, ключи, токены, права, команды, страницы, копии и экспорт прежние. В `GET /api/v1/capabilities` добавится поле `applications`, прежние клиенты лишние поля пропускают.
5. Точки копии остаются версии 1. Старые точки восстанавливаются.
6. Отказ обновления обрабатывается как сейчас. Миграция не прошла — база не изменилась, и 0.9.0 запускается сама. Миграция прошла, но сервер не поднялся — обновление останавливается и ждёт вас: исправить причину и выполнить `arkvory recover` или восстановить проверенную копию.
7. Новое приложение появится, только если его выбрать: `arkvory applications set registry,media`. До этого у него нет ни таблиц, ни маршрутов.
8. У отдельных шлюзов чтения при таком выборе нужен тот же файл состава. Команда напомнит об этом.
9. Пока выбран только Registry, файл состава не нужен, и его потеря ничего не меняет. Если выбрана и Media, сервер без файла не запустится, а `arkvory applications repair` восстановит файл по записи в базе.
10. Отключить Media можно той же командой: `arkvory applications set registry`. Данные Media останутся в базе и в копиях.

**Автор модуля Pro:**

1. `extension-api` остаётся 0.13.0, снимок контракта не меняется.
2. Отпечаток плана модулей у установок с Registry прежний: состав записан отдельно. Сейчас снимка отпечатка нет, он появится на шаге V2.1, до любых изменений.
3. На сервере без Registry ядро не предоставляет `catalog-read`, `content-read`, `upload-read` и `change-feed`. Модуль, который их требует, получает обычный отказ `service_unavailable` и не запускается, остальные работают.
4. Хранилище, каталог данных, состояние модуля, производный кеш, учёт файлов, лицензия и вычисления от состава не зависят. Маршруты `/api/ext/…` работают, кроме тех, что называют репозиторий через `repositoryParam` или отдают его файл: без Registry репозиториев нет.
5. Данных новых приложений модуль не видит. Возможность для платных модулей Drive и Media — отдельная будущая версия `extension-api`.

## 4. Пробное приложение

`products/probe` хранит короткие записи и их число. Оно проверяет контракт в CI и в комплект для заказчиков не входит.

```json
{
  "format": 1,
  "id": "probe",
  "kind": "application",
  "version": "0.1.0",
  "appApi": "^0.1.0",
  "uses": ["database", "audit", "events", "jobs"],
  "requires": [],
  "optional": [],
  "provides": [],
  "apiVersions": [1],
  "data": {
    "schema": 1,
    "minReader": 1,
    "minWriter": 1,
    "tables": [
      { "name": "entries", "since": 1, "backup": "export", "key": ["id"] },
      { "name": "totals", "since": 1, "backup": "rebuild", "reason": "counted from entries" }
    ]
  },
  "rights": [
    { "name": "entry.write", "on": "application", "firstOwner": true, "serviceKeys": false }
  ],
  "events": [{ "name": "entry.created", "version": 1 }],
  "tasks": [
    { "name": "recount", "kind": "periodic", "everySeconds": 60 },
    { "name": "total", "kind": "queue", "concurrency": 1, "attempts": 5, "timeoutSeconds": 60 }
  ],
  "exports": ["entries"],
  "pages": [{ "name": "entries", "right": "use" }],
  "commands": ["list", "add"]
}
```

Сервер занимает около 120 строк. Главное место — одна транзакция на запись, журнал, событие и задание:

```ts
await core.database.write(request.access, async (tx) => {
  await tx.query('INSERT INTO arkvory_probe_entries(id, text, created_at) VALUES ($1, $2, $3)', [
    id,
    text,
    now(),
  ]);
  await core.audit.append(tx, {
    caller: request.access.caller,
    action: 'entry.create',
    target: id,
  });
  await core.events.publish(tx, { name: 'entry.created', subject: id, data: {} });
  await core.jobs.enqueue(tx, { task: 'total', key: 'all', payload: {} });
});
```

**Чего не хватило: ничего.** По дороге контракт изменился:

- Хотели общий отпечаток состава, но он не объясняет расхождение. Остались списки имён.
- Список, отфильтрованный по правам, не укладывался в «право на предмет»: при пустом списке отмечать нечего. Появился доступ `visible`.
- Кто пересчитает `totals` после восстановления? Не отдельный обработчик, а та же `periodic`. Правило записано в разделе 1.
- Право на приложение и право на предмет хранят разные владельцы, поэтому в манифесте они различаются полем `on`.
- Порт списка групп убран из 0.1.0: пробному приложению хватает групп вызывающего, а настоящий потребитель — Files.

## 5. Media

По [архитектуре Drive и Media](DRIVE_MEDIA_ARCHITECTURE.md). Таблицы и имена — набросок для проверки контракта, а не схема Media.

```json
{
  "format": 1,
  "id": "media",
  "kind": "application",
  "version": "0.1.0",
  "appApi": "^0.1.0",
  "uses": ["database", "audit", "events", "jobs"],
  "requires": ["files@^1.0.0"],
  "optional": ["registry.publish@^1.0.0"],
  "provides": [],
  "apiVersions": [1],
  "data": {
    "schema": 1,
    "minReader": 1,
    "minWriter": 1,
    "tables": [
      { "name": "libraries", "since": 1, "backup": "export", "key": ["id"] },
      { "name": "albums", "since": 1, "backup": "export", "key": ["id"] },
      { "name": "album_items", "since": 1, "backup": "export", "key": ["album_id", "position"] },
      { "name": "records", "since": 1, "backup": "export", "key": ["library_id", "node_id"] },
      { "name": "reviews", "since": 1, "backup": "export", "key": ["id"] },
      {
        "name": "items",
        "since": 1,
        "backup": "rebuild",
        "reason": "index made by a walk of Files"
      },
      { "name": "renditions", "since": 1, "backup": "rebuild", "reason": "made from originals" }
    ]
  },
  "rights": [
    { "name": "library.create", "on": "application", "firstOwner": true, "serviceKeys": false },
    { "name": "review.record", "on": "resource" }
  ],
  "events": [{ "name": "review.recorded", "version": 1 }],
  "tasks": [
    {
      "name": "index",
      "kind": "consumer",
      "events": ["files.version.published", "files.node.moved", "files.node.trashed"]
    },
    {
      "name": "renditions_now",
      "kind": "queue",
      "concurrency": 2,
      "attempts": 3,
      "timeoutSeconds": 300
    },
    {
      "name": "renditions",
      "kind": "queue",
      "concurrency": 1,
      "attempts": 3,
      "timeoutSeconds": 300
    },
    {
      "name": "archives",
      "kind": "queue",
      "concurrency": 1,
      "attempts": 3,
      "timeoutSeconds": 3600,
      "rights": ["files.content.read"]
    },
    { "name": "reconcile", "kind": "periodic", "everySeconds": 600 }
  ],
  "exports": ["library"],
  "pages": [
    { "name": "libraries", "right": "use" },
    { "name": "albums", "right": "use" }
  ],
  "commands": ["libraries", "import", "export", "albums"]
}
```

**Права.** Роли библиотеки Media записывает через порт Files как правила на корень библиотеки. Своей таблицы прав нет. Операции объявляют `files.preview.read`, `files.content.read` и другие права Files.

**Решение куратора** проверено на типах. Операция требует два права: `files.content.read` и `media.review.record`, одного чтения мало. В одной транзакции Files проверяет оба и ставит удержание, а Media пишет решение, журнал и событие. Забыли проверку — не останется ничего из этого.

**Архив библиотеки для человека** — задание `archives` с `actor` и `rights`: права проверяются во время сборки и ещё раз перед выдачей результата, а не только при заказе. Экспорт `library` — другое: его запускает оператор, целиком, для переноса.

| Чего не хватило                                                      | Где решается                                                                                      | Мешает V2 |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------- |
| Выдача оригинала и превью с Range, ETag, HEAD и очередью скачиваний  | Ответ вида `content` со ссылкой на объект Files. MINOR вместе с P0.3                              | Нет       |
| Загрузка с продолжением под адресом Media                            | Порт Files. Тело `stream` в контракте уже есть                                                    | Нет       |
| Запуск программы миниатюр ([ADR 0104](adr/0104-media-thumbnails.md)) | Порт запуска закрытой программы: описатель файла на вход, ограниченный ответ. MINOR вместе с P1.2 | Нет       |
| Хранение превью с пределом и вытеснением                             | Порт кеша. Сейчас `derived-cache` открыт только подписанным модулям. MINOR вместе с P1.2          | Нет       |
| Список папок, доступных человеку, и права Media на корень библиотеки | Порт Files: `media.review.record` хранит Files. Вместе с P0.3                                     | Нет       |
| Байты Files в копии, проверке и очистке                              | Раздел `content` манифеста: таблица объектов, размер, SHA-256, хранилище. MINOR вместе с P0.4     | Нет       |
| Срочное превью раньше фонового                                       | Две очереди, как в манифесте выше                                                                 | Нет       |
| Платный модуль для Media                                             | Будущая версия `extension-api`                                                                    | Нет       |
| Публикация в Registry                                                | `optional`. Registry сначала должен дать порт `registry.publish`                                  | Нет       |

## 6. Registry

```json
{
  "format": 1,
  "id": "registry",
  "kind": "application",
  "version": "1.0.0",
  "appApi": "^0.1.0",
  "uses": [],
  "requires": [],
  "optional": [],
  "provides": [],
  "apiVersions": [],
  "data": null,
  "rights": [],
  "events": [],
  "tasks": [],
  "exports": [],
  "pages": [],
  "commands": []
}
```

Манифест почти пуст: он даёт Registry место в составе, порядок запуска и отключение. Остальное подключается одним входом на процесс прежним кодом. **Исключения:**

| №   | Исключение                                                                                                    | Почему остаётся                                     | Можно ли убрать потом                         |
| --- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------- |
| 1   | Корни `/api/v1`, `/v2`, `/npm`, `/lfs`. `/api/v1` общий с ядром                                               | Действующие клиенты и чужие протоколы               | Нет                                           |
| 2   | Цепочка миграций общая с ядром                                                                                | Выпущенные миграции не меняются                     | Только отделением данных, ADR 0102 не требует |
| 3   | Таблицы без приставки `arkvory_registry_`, данные нельзя удалить командой                                     | Таблицы не переименовываются                        | Нет                                           |
| 4   | Общая таблица `arkvory_uploads`                                                                               | Одна строка — и файл в хранилище, и сборка          | Не планируется                                |
| 5   | Права на репозиторий в таблицах ядра, 24 действия ключей                                                      | Их знают клиенты и консоль                          | Нет                                           |
| 6   | Своя очередь `arkvory_jobs` для завершения загрузок                                                           | Надёжность уже проверена                            | Да, без срочности                             |
| 7   | Очистка, политики хранения и сроки загрузок работают в процессе API                                           | Им нужна защёлка владения хранилищем этого процесса | Да, отдельной работой                         |
| 8   | События из журнала каталога, область `repository`                                                             | Лента и вебхуки — публичный контракт                | Нет                                           |
| 9   | Свои ошибки и вход: Basic для LFS, npm и образов                                                              | Требуют протоколы                                   | Нет                                           |
| 10  | Команды `arkvoryctl upload` и другие без имени приложения, фасад `ArkvoryClient`, службы каталога модулям Pro | Скрипты заказчиков и модули                         | Нет                                           |

Список исключений — константа в `packages/app-api`, привязанная к id `registry`. Контрактный тест проверяет, что другому id они не достаются.

**Отключить Registry можно**, если выбрано другое приложение. Его данные остаются, место освобождается обычным удалением сборок до отключения.

## 7. Состав: порядок действий

### Запуск процесса

| Шаг | Что происходит                                                                                                    | Код отказа                                           |
| --- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 1   | Прочитать файл состава. Нет файла — считать, что выбран только Registry                                           | `unsupported_format` и коды плана                    |
| 2   | Построить план состава, затем план модулей. Из-за недостающей службы не запускается только сам подписанный модуль | Коды плана, `core_disabled`                          |
| 3   | Подключиться к базе, сверить схему `core`                                                                         | Как сейчас: `run migrate`, `newer than this release` |
| 4   | Сверить выбор, приложение по умолчанию и список `active` с базой                                                  | `composition_mismatch`, `composition_file_missing`   |
| 5   | Сверить схему каждого активного компонента                                                                        | `component_schema_old`, `component_schema_new`       |
| 6   | `create`, сверка вклада, `start` по порядку                                                                       | `contribution_mismatch`, `application_unavailable`   |
| 7   | Открыть маршруты и задачи                                                                                         | —                                                    |

На шаге 2 процесс передаёт в план пустой `kept`: работающие компоненты от него не зависят, а `dormant` берётся из базы. Полный список нужен только командам смены состава и копии.

«Только Registry» — это выбор из одного `registry`. Отключённые с данными не считаются: такой сервер запускается и без файла.

Отказ на шагах 1–5 не даёт процессу стартовать. На шаге 6 недоступным становится только приложение и те, кто от него зависит. Копию снимает отдельный процесс: ему хватает манифестов, и отключённые компоненты он обрабатывает наравне с активными.

### Смена состава

`arkvory applications set registry,media`

| Фаза          | Что происходит                                                                                        | Если отказ                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| План          | Тот же расчёт по описи установленного выпуска. Показать, что появится, исчезнет и сколько нужно места | Ничего не изменилось                                                                          |
| Копия         | Проверенная и закреплённая точка                                                                      | Ничего не изменилось                                                                          |
| Остановка     | Активные передачи и задания завершаются или отменяются                                                | Запустить прежние службы                                                                      |
| Запись в базу | Одна транзакция: таблицы новых приложений, их строки в реестре схем, новый состав, поколение +1       | Транзакция отменена, запустить прежние службы                                                 |
| Запуск        | Новый файл на место, службы стартуют, ждём готовности каждого приложения                              | Вернуть прежний файл и состав новым поколением. Добавленное приложение становится отключённым |
| Готово        | Закрыть журнал                                                                                        | —                                                                                             |

Схемы работающих приложений при этом не меняются: выпуск тот же. Поэтому для возврата не нужно восстанавливать базу, и данные, принятые Registry после запуска, не теряются. Прерванную операцию команда продолжает или отменяет по журналу, как обновление.

[Архитектура](DRIVE_MEDIA_ARCHITECTURE.md) предлагала снимать последнюю точку после остановки и возвращаться через восстановление. Здесь это не нужно: операция только добавляет таблицы, а старые не меняет. Копия до остановки остаётся страховкой.

### Таблицы миграции 55

```sql
CREATE TABLE arkvory_composition(
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  generation bigint NOT NULL CHECK (generation > 0),
  applications text[] NOT NULL,
  default_application text NOT NULL,
  active text[] NOT NULL,
  dormant text[] NOT NULL DEFAULT '{}',
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE arkvory_component_schemas(
  component text PRIMARY KEY,
  schema integer NOT NULL CHECK (schema > 0),
  min_reader integer NOT NULL CHECK (min_reader > 0),
  min_writer integer NOT NULL CHECK (min_writer >= min_reader AND min_writer <= schema),
  version text NOT NULL,
  migrated_at timestamptz NOT NULL DEFAULT now()
);
```

До миграции уже была таблица `arkvory_migrations` — записывается «только Registry». База чистая — состав из файла, без файла тоже «только Registry». Файл миграция находит так же, как сервер: через `ARKVORY_APPLICATIONS_FILE`. В копию обе таблицы не входят: их значения хранит опись точки, а у версии 1 они известны заранее.

Права приложений и очередь появятся миграцией 56 вместе с шагом V2.6: до него ими некому пользоваться.

### Опись выпуска

```json
{
  "format": 1,
  "schema": 55,
  "components": {
    "files": { "version": "0.1.0", "schema": 1, "minReader": 1, "minWriter": 1 },
    "media": { "version": "0.1.0", "schema": 2, "minReader": 1, "minWriter": 2 }
  }
}
```

Прежнее поле `schema` остаётся общей цепочкой. 0.9.0 и 0.10.0 (у обоих схема 54) поле `components` не видят, но выпуск, где оно появится, имеет схему выше 54, поэтому первое обновление на него всегда идёт с копией. Дальше решает уже новый код. **Условие выпуска:** комплект с миграцией 55 содержит обновление, которое понимает `components`. Гейт `release` проверяет это обновлением, где выросла только схема `probe`.

Команда обновления узнаёт компоненты с данными из `installation.json`: туда их записывают установка, обновление, смена состава и восстановление. Рост схемы приложения, которого на сервере нет, копию не требует. Записи нет — считается, что данные есть у всех, и рост любой схемы требует копию.

### Точка копии версии 2

К прежним полям добавляются `composition` (выбранные, приложение по умолчанию, активные, отключённые) и `components` (id, версия, схема). Предел таблиц — 512 на список вместо 128: сегодня в списках 47 и 39, а каждое приложение может добавить до 64. Восстановление готовит схему каждого компонента, загружает таблицы в порядке запуска компонентов, выполняет оставшиеся миграции и записывает состав. Если в цели уже лежит файл с другим составом — отказ до записи.

## 8. Что есть сегодня

### Из `extension-api`

| Часть                                             | Решение                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------ |
| Номера версий, диапазоны, именованные возможности | Берём как есть                                                     |
| Разбор манифеста: код и место ошибки              | Берём подход и коды, поля другие                                   |
| `create → start → drain → stop`, `health`         | Берём                                                              |
| Форма маршрута и ответа                           | Берём без `repositoryParam` и действий над репозиторием            |
| `planModules` и отпечаток                         | Не берём: чужой план не должен влиять на модули                    |
| `change-feed`                                     | Берём правила доставки. События другие                             |
| `module-state`, `derived-cache`, `data-directory` | Не берём: это пересоздаваемые данные, открытые подписанным модулям |
| Внешние миграции модулей                          | Описаны в ADR 0079, кода нет. У приложений своя цепочка            |
| Снимок контракта и контрактные тесты              | Повторяем: `api-report.d.ts`, `packages/app-testkit`               |

### Кому нужны сегодняшние маршруты и настройки

По таблице профилей в [tests/README.md](../tests/README.md): 84 маршрута нужны любому составу, 66 маршрутов каталога и 15 маршрутов протоколов — только Registry. Все они перечислены в снимках, поэтому граница между ядром и Registry уже измерена.

| Место                          | Что сделать для сервера без Registry                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| Настройки зеркал и вебхуков    | Читать только при активном Registry, иначе лишний файл остановит обработчик                  |
| `contract-guard.ts`            | Сверять с операциями активных компонентов                                                    |
| `GET /api/v1/capabilities`     | Поля `features` прежние, `applications` новое и необязательное                               |
| `cors.ts`                      | Разрешить корни активных приложений: сейчас назван только `/api/v1/`                         |
| Профиль `arkvoryctl`           | `repository` необязателен, если на сервере нет Registry                                      |
| `keys.json` и группа владельца | Без Registry пустые `repositories` и `permissions`. Такой ключ уже есть: `deployment-health` |

## 9. План по шагам

Каждый шаг сливается отдельно и оставляет рабочий продукт. Гейты и код — в разных коммитах.

### Часть 1. До подтверждённого спроса

Разрешена владельцем 24 декабря 2026 года. Базу, копии и установку не меняет, отменяется отменой коммита. Полезна при любом исходе интервью: связей ядра с Registry осталось 127 вместо 275.

**V2.1. Гейты.** `products/*/*` в рабочих пакетах, границы из раздела 1, место `app-api` в `config/architecture.json`. Правило «файл сборки»: `applications.ts` в каждом процессе может назвать любой компонент, но содержит только импорты и список. Это решение 4 в ADR. Сюда же — снимок отпечатка плана модулей: он нужен до любых изменений. _Держит:_ `tests/ownership.test.mjs`, `tests/governance.test.mjs`.

**V2.3. Registry одним входом.** Только перенос, поведение прежнее. Шесть частей в разных файлах, их можно вести одновременно:

| Часть | Файлы ядра                                                                      | Связей | Что держит                                            |
| ----- | ------------------------------------------------------------------------------- | -----: | ----------------------------------------------------- |
| а     | `api-services.ts`, `api-routes.ts`, `request-security.ts`, `module-services.ts` |     56 | `server-baseline`, `server-rights`, `module-baseline` |
| б     | `apps/worker/src/main.ts`                                                       |     10 | `worker-standby`, тесты зеркал, вебхуков и индексов   |
| в     | `console.ts`                                                                    |     15 | Гейт `browser`, в нём `console-order`                 |
| г     | `commands.ts`, `mcp/server.ts`                                                  |     16 | `command-baseline`, `cli-commands`, `cli-mcp-tools`   |
| д     | `native.ts`, `operation-policy.ts`                                              |     20 | `server-baseline`, `sdk-compatibility`                |
| е     | `backup-tables.ts`, `backup-normalize.ts`                                       |     32 | `backup-schema`, `backup-capture`, `backup-restore`   |

Из оставшихся 26 — выпущенные миграции и их подключение, 8 — фасад SDK: они останутся. Остальное — логика и запросы, это шаг V4.

**Шаг закончен: готовы все шесть частей, связей осталось 127 вместо 275.** В таблице — связи до переноса. Ушли все 149 и ещё одна, из `server.ts`, а в части «д» появились две новые: по одному входу вместо двадцати.

**Часть «б»** — образец для остальных. Что обработчик заданий ждёт от приложения, описано в `apps/worker/src/application.ts`, части Registry собраны в `registry-application.ts`, список — в `applications.ts`. Циклы Registry и ядра чередуются, поэтому приложение отдаёт их двумя группами: сначала обмен с другими серверами, а после переносов между хранилищами — обслуживание содержимого. Так порядок запуска и ожидания остался прежним. Его держат `worker-startup` и `worker-loops`: они написаны до переноса и прошли на старом коде.

**Часть «а»: сервер.** Ушли 56 связей из таблицы и ещё одна, из `server.ts` к обслуживанию политик хранения. Что сервер ждёт от приложения, описано в `apps/api/src/application.ts`. Registry входит через `registry-application.ts`, а его службы, маршруты и разбор доступа лежат рядом: `registry-services.ts`, `registry-routes.ts`, `registry-access.ts`.

- **Маршруты** Registry и ядра чередуются, поэтому приложение отдаёт их пятью группами, а сервер ставит каждую на прежнее место.
- **Доступ.** Проверки и их порядок остались в ядре. Приложение называет только своё: протоколы, форму отказа, ссылки на скачивание и маршруты, которые читают методом `POST`.
- **Обслуживание** идёт раз в минуту одним кругом: работа приложения, журнал безопасности ядра, уборка приложения.
- **Каталог для модулей** сервер берёт у приложения раньше, чем создаёт службы: модули запускаются первыми.

Порядок сборки, формы отказов, общие объекты и остановку держат `api-assembly` и `api-access`: они проходят и на коде до переноса. Сервер пока требует, чтобы одно из приложений дополняло отчёт об установке и вело журнал отказов. Сервер без Registry появится в V2.5.

**Часть «в»: веб-консоль.** Ушли все 15 связей. Что консоль ждёт от приложения, описано в `apps/web/src/application.ts`. Registry входит через `registry-application.ts`, рядом лежат список сборок (`registry-catalog.ts`) и открытая сборка (`registry-selection.ts`).

- **Места.** Части Registry и ядра чередуются, а обработчики одного события срабатывают в том порядке, в каком их добавили. Поэтому приложение отдаёт свои части по местам, названным по соседям из ядра, и консоль создаёт каждую на прежнем месте.
- **Страницы** со своим пунктом меню (зеркала, объёмы) консоль подключает и очищает сама, вместе со своими.
- **Список и открытая сборка** в консоли одни, поэтому их даёт ровно одно приложение. Консоль без них появится в V2.5.
- **Что выбрано.** Какая сборка открыта, знает только `registry-selection.ts`, остальные спрашивают у него. Ключ и выбранный репозиторий остались у ядра: оно меняет их и говорит приложению, что пора очистить экран.

Порядок частей, запросов и очистки, а также поздние ответы для другого человека или репозитория держит `console-order`: он написан до переноса и прошёл на старом коде.

**Часть «г»: `arkvoryctl` и его сервер MCP.** Ушли все 16 связей. Что программа ждёт от приложения, описано в `apps/cli/src/application.ts`: первые слова его команд, какие строки переносят содержимое, одна функция, которая их выполняет, и инструменты MCP. Команды Registry вместе с проверкой параметров — в `registry-commands.ts`. Ядру остались `profile`, `skill`, `module`, `doctor`, `operations`, `backup`, `events` и `mcp`. Инструменты приложение отдаёт тремя группами: `browse`, `fetch` и `write`. Между первыми двумя стоит инструмент ядра `arkvory_status`, а `write` ядро вызывает только с `--write`. Прежний публичный `execute` пакета отдаёт `registry-execute.ts`: это файл Registry, потому что список приложений вправе взять только `main.ts`. Прежнее поведение держат `cli-commands` и `cli-mcp-tools`, они написаны до переноса. Порядок при нескольких приложениях держит `cli-applications`.

**Часть «д»: операции и права.** Вместо 20 связей осталось две, по одному имени на файл: `native.ts` берёт `registryPaths`, а `operation-policy.ts` — `registryOperations`. Описание API и таблица прав собираются при загрузке пакета, поэтому передать туда список приложений параметром нельзя. Эти две связи владелец разрешил 24 декабря 2026 года.

- **Адреса** — в `registry-paths.ts`. Что ядро ждёт от приложения, описано в `openapi-application.ts`. Порядок адресов виден в опубликованном `openapi.json`, а части Registry и ядра в нём чередуются, поэтому приложение отдаёт адреса пятью группами. Каждая названа по части ядра, после которой стоит.
- **Дополнения к адресам ядра.** Приложение добавляет удаление к адресу опубликованного файла и параметр ссылки — к скачиванию.
- **Операции и права** — в `registry-operations.ts`, их типы — в `operation-types.ts`. Группы две: перед событиями и перед копиями. Сюда же переехали права на список репозиториев, зеркала, общий поиск, ссылки на сборку и скачивание по имени: раньше они были записаны прямо в файле ядра.
- **Что осталось смешанным.** У 16 операций адрес описывает ядро, а права даёт Registry: это загрузка, чтение опубликованного файла, скачивание по имени, очистка и размещение в хранилищах. Ещё четыре операции загрузки целиком описаны в файлах Registry. Серверу без Registry понадобятся почти все они, это надо учесть в V2.5.

Описание целиком, шесть поверхностей и таблицу прав вместе с порядком держит `api-description`: он написан до переноса и прошёл на старом коде.

**Часть «е»: список копии.** Ушли все 32 связи. Ядро перечисляет в `backup-tables.ts` только свои таблицы, Registry — свои в `registry-backup.ts`. Общий список собирает `BackupTables` из `backup-parts.ts`: процесс `apps/backup` передаёт туда части приложений из своего `applications.ts`.

- **Порядок** таблиц попадает в каждую точку, а таблицы ядра и Registry в нём чередуются. Поэтому приложение отдаёт таблицы группами, и каждая группа называет таблицу ядра, после которой стоит.
- **Отказ вместо пропуска.** Группа без места в списке или таблица, названная дважды, останавливает процесс. Таблица, которой нет ни у кого, по-прежнему останавливает копию: если приложение забыли подключить, точка не станет меньше, её не будет.
- **Нормализация.** Приложение удаляет свои незаконченные копии и называет таблицы политик, которые надо выключить. Порядок шагов, счётчики и запись в журнале остались в ядре.
- **Прежние имена пакета** (`exportedTables`, `tablesAt`, `PostgresRestoreDatabase` и другие) отдаёт файл Registry `registry-backup-database.ts`: ядру нельзя назвать Registry, а файла сборки в `packages/*` нет.

Прежнее поведение держат `backup-tables` и `backup-contents`: они написаны до переноса. Отказы и порядок при нескольких приложениях держит `backup-parts`. Формат точки, номера схем и версия нормализации не изменились.

### Часть 2. После подтверждённого спроса

Этап P0.2 в [плане](DRIVE_MEDIA_PLAN.md) идёт после P0.1, то есть после интервью, а их ещё не было. Поэтому миграция 55 и всё, что за ней, ждёт одного из двух: спрос хотя бы на одно приложение подтверждён или владелец прямо решил начать без этого. До этого действующие серверы ничего не заметят.

**V2.2. `packages/app-api`.** Типы, разбор, `planComposition`, решение о схеме, исключения Registry, снимок контракта. К серверу не подключён. _Держит:_ новые тесты, в том числе 22 сценария опыта.

**V2.4. Реестр схем.** Миграция 55, строка `core`, проверка схемы вместо точного равенства в сервере, копии и восстановлении, `components` в описи выпуска, решение об обновлении. _Держит:_ `migration-baseline`, `migration-upgrade`, `schema-update`, `backup-*`, гейт `windows-upgrade`. Если часть 1 ещё идёт, можно вести вместе с V2.3, кроме части «е».

**V2.5. Запуск по составу.** Файл, сверка, выбор входов, модулей и служб модулям, первый владелец и ключ. Сервер без Registry собирается только на стенде. _Держит:_ `first-start`, `module-baseline`, новый снимок маршрутов без Registry.

**V2.6. Подключение приложений.** Миграция 56 (права, очередь, область событий), операции, задачи, `app-testkit`, `products/probe`. _Держит:_ контрактные тесты, в том числе операция без проверки права не оставляет следа. Это самый большой шаг. Порядок внутри: операции и права, затем события и очередь.

**V2.7. Копия и экспорт.** Версия 2, восстановление, экспорт отключённого приложения. _Держит:_ точки 0.8.0 и 0.9.0 восстанавливаются, `probe` проходит круг.

**V2.8. Команды и мастер.** `arkvory applications list | plan | set | repair | export`, выбор в установщиках. _Держит:_ отказ на каждой фазе из раздела 7, гейты `deployment`, `native-install`.

**V2.9. Клиенты.** Страницы, `GET /api/v1/me/applications`, команды и SDK. _Держит:_ `command-baseline`, `browser`, `sdk-compatibility`.

**V2.10. Приёмка.** Полный набор на Windows и Linux: обновление с 0.9.0, `probe` отдельно и рядом с Registry, шлюз чтения, кластер.

## 10. Как проверяли

Типы, расчёт плана, решение о схеме, пробное приложение и кусок Media написаны вне репозитория и собраны TypeScript в строгом режиме. Запущены:

- 17 сценариев состава: каждое приложение отдельно, вместе в обоих порядках, отключённая Media, неизвестное приложение, прямой выбор Files, пустой и повторный выбор, чужое приложение по умолчанию, несовместимый контракт и возможность, отсутствие Files, требование приложения, цикл;
- 5 решений о схеме из раздела 2;
- сверка вклада: пропавшая задача, лишний обработчик, чужая таблица, пропуск в цепочке миграций, неизвестное право, право не того вида, право области, которой нет в `requires`;
- 10 случаев проверки права на модели ядра: откат вместе с событием и заданием, две транзакции, пойманный отказ, отметка из откатившейся транзакции, поток, задание человека и системы.

Не проверялось: база, HTTP, установщики и производительность сверки поколения. Это работа шагов V2.4–V2.6.

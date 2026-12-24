# worker

Фоновые обработчики и composition root.

Реализованы completion worker (lease/retry/fencing), offline GC и scrub. Запуск и пределы: [runbook 0.2](../../docs/LIFECYCLE_AND_CATALOG.md).

Приложения процесса перечисляет `src/applications.ts`, это [файл сборки](../../docs/ENGINEERING_GATES.md#файл-сборки). Что обработчик ждёт от приложения, описано в `src/application.ts`. Настройки, циклы и каталог Registry входят одним объектом из `src/registry-application.ts`; `main.ts` имён Registry не знает.

Разрешённые зависимости и правила: [ARCHITECTURE.md](../../docs/ARCHITECTURE.md). Общие инструкции: [AGENTS.md](../../AGENTS.md).

Публичный вход — src/index.ts. Импорт внутренних файлов другого workspace запрещён. Реальные зависимости объявляются в package.json при появлении импорта.

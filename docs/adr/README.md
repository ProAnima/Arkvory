# Архитектурные решения

ADR нужен для изменения границ, публичных контрактов, долговечности, модели прав, HA-топологии или существенного инструментария. Рутинные реализации не требуют отдельного ADR.

**Начинайте со [списка действующих решений](DECISIONS.md).** В нём видно, что действует, что заменено и чем, что только предложено и какие части кода затронуты.

Создавайте `NNNN-short-name.md` по [шаблону](0000-template.md). Статусы: proposed, accepted, superseded. Сохраняйте причины и последствия; не переписывайте прошлое решение как будто альтернатив не было.

## Поля заголовка

Файл начинается с полей между строками `---`. По ним программа строит список, поэтому статус решения задают они, а не строка «Статус» в тексте.

| Поле            | Значение                                                                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | Номер в кавычках, как в имени файла: `'0045'`. Номер не повторяется                                                                                                                 |
| `status`        | `proposed` — принятие не записано, даже если код уже есть. `accepted` — принято и действует. `superseded` — заменено целиком                                                        |
| `date`          | Дата решения, `YYYY-MM-DD`                                                                                                                                                          |
| `owner`         | Кто отвечает за решение                                                                                                                                                             |
| `affects`       | Каталоги и файлы, которые решение меняет. Они должны существовать. Обычно это `apps/…` и `packages/…` целиком, без отдельных модулей и тестов. Пустой список — только если кода нет |
| `supersedes`    | Что решение заменяет: `'0010'` — целиком, `id` и `part` — частично. Если ничего, `[]`                                                                                               |
| `superseded_by` | Обратная ссылка в заменённом решении. Нужна и при частичной замене                                                                                                                  |
| `implemented`   | Есть ли решение в коде сегодня: `full`, `partial`, `none`. То, что текст ADR сам откладывает, не считается                                                                          |

`unknown` вместо даты, владельца, `affects` или `implemented` допустимо только у ADR до 0103 включительно: они написаны до появления полей.

После правки заголовка выполните `npm run adr` и закоммитьте `DECISIONS.md`. После слияния веток, где менялись ADR, список создаётся заново так же. Гейт `policy` не пропускает неполный заголовок, повтор номера, битую или одностороннюю ссылку и устаревший список.

## Все решения

- [0001 — TypeScript и границы модулей](0001-typescript-and-boundaries.md)
- [0002 — HA-профили и открытая топология](0002-storage-and-ha-profiles.md)
- [0003 — Бренд, права и распространение](0003-brand-ownership-and-distribution.md)

- [0004 — Нативное standalone-ядро](0004-native-standalone-core.md)
- [0005 — Жизненный цикл, каталог и worker](0005-lifecycle-catalog-and-worker.md)
- [0006 — История файлов и восстановление](0006-asset-history-and-restore.md)

- [0007 — Клиентское восстановление передач](0007-client-transfer-recovery.md)
- [0008 — Бюджеты полосы и допуск шлюза](0008-gateway-bandwidth-budgets.md)
- [0009 — Шлюзы чтения и leases долей](0009-leased-read-gateways.md)
- [0010 — Чтение UPack по group/name/version (заменено 0045)](0010-common-package-download.md)
- [0011 — Учётные записи, группы и каталог пакетов](0011-users-groups-and-package-browser.md)
- [0012 — Самостоятельная смена пароля](0012-account-password-change.md)
- [0013 — Курсорные страницы каталога UPack](0013-package-cursor-pagination.md)
- [0014 — Индексы страниц каталога без длительной блокировки записи](0014-online-package-page-indexes.md)
- [0015 — Браузерный UI на отдельном origin](0015-external-browser-ui.md)
- [0016 — Права сервисных ключей и развитие API (proposed)](0016-service-access-and-api-evolution.md)
- [0017 — Первый рабочий профиль управляемых сервисных ключей](0017-managed-service-keys.md)
- [0018 — Проверяемая инвентаризация API](0018-executable-api-inventory.md)

- [0019 — Делегирование управления точными сервисными аккаунтами](0019-scoped-service-administration.md)

- [0020 — Отдельный API страниц файлового каталога](0020-asset-cursor-pagination.md)

- [0021 — Discovery логических репозиториев из текущих прав](0021-repository-discovery.md)

- [0022 — Управляемая очередь проверяемых скачиваний](0022-client-download-queue.md)
- [0023 — Области API и каталог применимых операций](0023-api-surfaces-and-operation-discovery.md)

- [0024 — Именованные вложения к опубликованной сборке](0024-build-attachments.md)
- [0025 — Удаление артефактов и удержание](0025-artifact-retention.md)
- [0026 — Автоочистка, квоты и диагностика](0026-storage-retention-quotas-diagnostics.md)
- [0027 — Исполняемые инженерные гейты](0027-executable-engineering-gates.md)
- [0028 — Композиция SDK](0028-sdk-composition.md)
- [0029 — Время жизни загрузок и точное чтение](0029-upload-lifetime-and-exact-reads.md)
- [0030 — Композиция API-сервера](0030-api-server-composition.md)
- [0031 — Установка релизов и службы](0031-release-installation-and-supervision.md)
- [0032 — Проверенные релизные комплекты](0032-tested-release-bundles.md)
- [0033 — Нативные установщики и знакомство с Arkvory](0033-native-installers-and-guided-setup.md)
- [0034 — Отдельный удалённый клиент arkvoryctl](0034-remote-client-cli.md)
- [0035 — Физическая очистка при работающем сервисе](0035-online-cleanup.md)
- [0036 — Локальный мастер удалённой установки](0036-local-remote-setup-wizard.md)
- [0037 — Согласованные копии и независимое восстановление (протокол принят для B1)](0037-consistent-backup-and-recovery.md)
- [0038 — Уведомления и ограниченное управление обновлением](0038-update-notifications-and-control.md)
- [0039 — Восстановление процесса после потери владения](0039-supervised-ownership-recovery.md)
- [0040 — Единая идентичность Arkvory](0040-arkvory-identity.md)
- [0041 — Восстановление клиентской очереди, поиск metadata и публикация UPack](0041-client-recovery-search-and-publication.md)
- [0042 — Ограниченное подтверждение владения storage](0042-bounded-storage-ownership.md)
- [0043 — Подтверждение объектных сессий и completion lease](0043-operation-session-protection.md)
- [0044 — Переносимые зеркала и отдельный HA-профиль](0044-replication-profiles-and-control.md)
- [0045 — Только нативный API без совместимости с внешними протоколами](0045-native-only-api.md)
- [0046 — Размер объекта без фиксированного предела и адаптивные части multipart](0046-adaptive-multipart-layout.md)
- [0047 — Продвижение артефактов: стадии и перенос между репозиториями](0047-artifact-promotion.md)
- [0048 — Наблюдаемость, классы ошибок и graceful drain](0048-operability.md)
- [0049 — Безопасность персональных токенов, входа и журнал identity-событий](0049-token-and-account-security.md)
- [0050 — Compose на Windows от пользователя контейнерного движка](0050-windows-compose-engine-user.md)
- [0051 — Контракт ошибок: причины, поля и обратная связь от сервера до CLI](0051-error-contract.md)
- [0052 — Структурированные журналы, корреляция запросов и метрики процесса](0052-structured-observability.md)
- [0053 — Локальный конвейер проверок и выпуск черновика релиза](0053-local-ci-and-release.md)
- [0054 — Встроенный vault резервных копий и восстановление в пустую цель](0054-built-in-backup-vault.md)
- [0055 — Встроенный HTTPS с перезагрузкой сертификата](0055-built-in-tls.md)
- [0056 — Резервные копии без участия оператора: агент, расписание, retention и API](0056-unattended-backups.md)
- [0057 — Служба агента резервных копий в установщиках и настройка vault](0057-backup-agent-service.md)
- [0058 — Зеркала репозиториев: свой каталог, забор по публичному API](0058-pull-mirrors.md)
- [0059 — Обновление со сменой схемы — после проверенной резервной копии](0059-schema-updates-behind-verified-backup.md)
- [0060 — Хаб ProAnimaStudio: одобрение обновлений, подпись релизов, статистика и обратная связь](0060-proanima-hub.md)
- [0061 — Бесплатная лицензия с открытым для чтения кодом](0061-free-source-available-license.md)
- [0062 — Короткоживущие ссылки на скачивание](0062-download-links.md)
- [0063 — Реестр образов OCI поверх артефактов](0063-oci-registry.md)
- [0064 — Raw-файлы по пути одним запросом](0064-raw-files-by-path.md)
- [0065 — Git LFS с блокировками поверх артефактов](0065-git-lfs.md)
- [0066 — npm-реестр для Unity Package Manager](0066-npm-registry-for-unity.md)
- [0067 — Самовосстановление служб: падение, потеря владения и зависание](0067-self-healing-services.md)
- [0068 — Сайт документации и одиннадцать языков консоли](0068-documentation-site-and-languages.md)
- [0069 — Вебхуки поверх ленты изменений](0069-webhooks-over-change-feed.md)
- [0070 — Шифрование vault резервных копий и recovery kit](0070-encrypted-backup-vault.md)
- [0071 — S3-совместимый vault резервных копий (proposed)](0071-s3-backup-vault.md)
- [0072 — HA на одной площадке: active/passive на синхронной реплике тома](0072-single-site-ha.md)
- [0073 — Счётчики занятого объёма, пулы соединений и лимиты загрузок](0073-capacity-counters-and-pools.md)
- [0074 — Хранилище принимает готовый файл вместо копии](0074-staged-file-adoption.md)
- [0075 — Границы запросов каталога](0075-catalog-query-bounds.md)
- [0076 — Планировщик скачиваний: сессии, очередь, приоритеты и окна](0076-download-scheduling.md)
- [0077 — Единая консоль площадок](0077-fleet-console.md)
- [0078 — Открытое ядро: бесплатное ядро, подписанные модули и лицензии (proposed)](0078-open-core-modules-and-licenses.md)
- [0079 — API расширений и модули (proposed)](0079-extension-modules.md)
- [0080 — События для внешних систем (proposed)](0080-event-integrations.md)
- [0081 — MCP-сервер в arkvoryctl и навык для агентов (proposed)](0081-mcp-and-agent-skill.md)
- [0082 — Самописные плагины: уровни доверия, изоляция и SDK (proposed)](0082-custom-plugins.md)
- [0083 — Точки расширения ядра для модулей (proposed)](0083-core-extension-points.md)

- [0084 — Поколения производного кеша модулей](0084-derived-cache-generations.md)

- [0085 — Восстановление в основное хранилище](0085-restore-to-default-storage.md)
- [0087 — Восстановление предложения передачи](0087-transfer-offer-recovery.md)
- [0088 — Лимит логических байтов хранилища](0088-storage-logical-byte-limits.md)
- [0090 — Чтение файлов модуля во время восстановления учёта](0090-module-data-recovery.md)
- [0092 — Согласие администратора на статистику](0092-statistics-consent.md)
- [0093 — Удаление точек после проверки и подтверждения списка](0093-confirmed-backup-retention.md)
- [0094 — Поколения ленты зеркала](0094-mirror-feed-epoch.md)
- [0095 — Проверка файла при продолжении загрузки и завершение после доставки модулем](0095-upload-identity-and-staging.md)
- [0096 — Установка, обновление и проверка поставки](0096-installation-integrity.md)
- [0097 — Копирайт ProAnima Studio и юридическая строка](0097-studio-copyright-and-legal-line.md)
- [0098 — Первый владелец по одноразовому коду установки](0098-first-owner-setup-code.md)
- [0099 — Установщики Windows на ProAnima Setup](0099-proanima-setup-windows-installers.md)
- [0100 — Независимая установка Drive, Media и Registry (проект)](0100-drive-media-profiles.md)
- [0101 — Обновление Node.js у нативных установок](0101-node-runtime-updates.md)
- [0102 — Платформа Arkvory: приложения, репозитории и версии (проект)](0102-platform-apps-repositories-versions.md)
- [0103 — Разработка и поддержка силами LLM (проект)](0103-llm-development.md)
- [0104 — Миниатюры Arkvory Media: библиотека, изоляция и пределы (проект)](0104-media-thumbnails.md)
- [0105 — Защищённые файлы: код и его проверка меняются в разных коммитах](0105-protected-files.md)
- [0106 — Контракт приложений app-api 0.1.0, состав установки и реестр схем](0106-application-contract.md)
- [0107 — Знак Arkvory из ProAnima Brand](0107-mark-from-proanima-brand.md)

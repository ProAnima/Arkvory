# Карта репозитория

Кому принадлежит код и насколько ядро ещё зависит от Registry. Страницу создаёт `npm run map` из `config/ownership.json` и `config/coupling.json`. Не правьте её руками: гейт `policy` сверяет её с данными. Как определить владельца и что делать с отказом, написано в [гейтах](ENGINEERING_GATES.md#владельцы-и-связи). Решения по каталогам — в [списке ADR](adr/DECISIONS.md).

## Владельцы

- **core.** Общая основа: пользователи и доступ, хранилища, передача файлов, резервные копии, обновления, модули, консоль. Ни на кого не ссылается
- **files.** Общая файловая область Drive и Media. Кода пока нет. Может ссылаться на `core`
- **registry.** Сборки и пакеты: репозитории, UPack, OCI, npm, Git LFS, обычные файлы, стадии, зеркала. Может ссылаться на `core`
- **drive.** Приложение «Файлы». Кода пока нет, место — `products/drive`. Может ссылаться на `core`, `files`
- **media.** Приложение «Медиатека». Кода пока нет, место — `products/media`. Может ссылаться на `core`, `files`

## Каталоги

Действует правило ближайшего каталога: у вложенного может быть своё. Звёздочка заменяет любую часть имени.

- core: `apps/api`, `apps/backup`, `apps/cli`, `apps/cli/src/modules`, `apps/deploy`, `apps/scheduler`, `apps/web`, `apps/worker`, `packages/application`, `packages/contracts`, `packages/contracts/src/events`, `packages/domain`, `packages/extension-api`, `packages/extension-testkit`, `packages/infrastructure`, `packages/resolution`, `packages/sdk`, `packages/signing`
- registry: `apps/cli/src/tree`
- `apps/api/src`: registry — `artifact-*`, `attachment-*`, `catalog-*`, `lfs-*`, `link-*`, `mirror-*`, `npm-*`, `oci-*`, `promotion-*`, `protocol-*`, `raw-*`, `registry-*`, `repository-*`, `retention-*`, `search-*`, `storage-maintenance.ts`, `storage-policy-*`, `tree-*`, `webhook-*`; остальное core
- `apps/backup/src`: registry — `registry-*`; остальное core
- `apps/cli/src`: registry — `download.ts`, `path-transfer.ts`, `promotion-*`, `publish-package.ts`, `registry-*`, `tree-*`, `upload.ts`; остальное core
- `apps/cli/src/mcp`: registry — `catalog-*`, `download-tool.ts`, `stage-*`, `write-tools.ts`; остальное core
- `apps/web/src`: registry — `annotation-*`, `artifact-*`, `asset-*`, `attachment-*`, `build-attachments.ts`, `capacity-page.ts`, `catalog-*`, `download-link.ts`, `fleet-content.ts`, `fleet-mirror-*`, `mirror*`, `package*`, `promotion-*`, `readable-repositories.ts`, `registry-*`, `repository-*`, `storage-*`, `upload-*`; остальное core
- `apps/worker/src`: registry — `mirror-*`, `registry-application.ts`, `tree-*`, `webhook-*`; остальное core
- `packages/application/src`: registry — `artifact-*`, `asset-*`, `attachments.ts`, `catalog*`, `download-links.ts`, `git-lfs.ts`, `global-search.ts`, `mirror-*`, `npm-*`, `oci-*`, `package-*`, `promotion.ts`, `raw-*`, `repositories.ts`, `retention.ts`, `storage-policy.ts`, `upload-reuse.ts`, `webhook-*`; остальное core
- `packages/contracts/src`: registry — `artifact-*`, `assets.ts`, `attachments.ts`, `catalog-*`, `download-link-*`, `global-search.ts`, `mirror-*`, `promotion*`, `raw-*`, `registry-*`, `repositories.ts`, `retention.ts`, `storage-operation-*`, `storage-policy.ts`, `tree-*`; остальное core
- `packages/domain/src`: registry — `archive-*`, `artifact.ts`, `attachments.ts`, `lfs.ts`, `manifest-values.ts`, `npm.ts`, `oci.ts`, `promotion.ts`, `retention.ts`, `storage-policy.ts`, `version-range.ts`; остальное core
- `packages/infrastructure/src`: registry — `archive-*`, `artifact-*`, `asset-*`, `attachment*`, `browse.ts`, `catalog-*`, `global-search.ts`, `lfs-*`, `mirror-*`, `npm-*`, `oci-*`, `package-*`, `promotion-*`, `raw-*`, `registry-*`, `retention*`, `stage-*`, `storage-events.ts`, `storage-policy*`, `storage-usage.ts`, `transfer-link*`, `tree-*`, `upack.ts`, `webhook-*`; остальное core
- `packages/sdk/src`: registry — `assets-*`, `catalog-*`, `promotions-*`, `raw-*`, `repository-*`, `storage-*`, `tree-*`; остальное core

**Исключения из правила каталога:**

- `apps/deploy/src/mirror-ca.ts`: registry. Сертификаты зеркал: без Registry зеркалировать нечего
- `apps/deploy/src/mirror-setup.ts`: registry. Настройка зеркал: без Registry зеркалировать нечего
- `apps/deploy/src/webhook-setup.ts`: registry. Вебхуки сообщают о событиях репозиториев
- `apps/web/promotion.css`: registry. Оформление передачи сборок между стадиями
- `packages/extension-api/src/catalog-read.ts`: registry. Возможность модуля читать каталог сборок
- `packages/extension-testkit/src/catalog-read.ts`: registry. Контрактный тест чтения каталога сборок
- `packages/infrastructure/src/event-outbox.ts`: registry. Собирает события о сборках из журнала репозитория. Общая лента событий — в event-log.ts
- `packages/infrastructure/src/module-catalog-source.ts`: registry. Читает каталог сборок для модулей
- `packages/infrastructure/src/module-catalog.ts`: registry. Даёт модулям доступ к каталогу сборок

**Имена, у которых владелец не тот, что у файла.** Их место — в файле своего владельца:

- `packages/application/src/catalog-read.ts`, core: `ContentPin`, `ContentPinning`. Защита содержимого от удаления, пока его читают. Нужна любому файлу
- `packages/extension-api/src/catalog-read.ts`, core: `AccessScope`. Права вызывающего, которые модуль передаёт любой службе ядра
- `packages/infrastructure/src/module-catalog.ts`, core: `AccessScopes`. Хранит права вызывающих для модулей. Каталог сборок лишь один из потребителей
- `packages/domain/src/lifecycle.ts`, registry: `PackageManifest`, `parseManifest`, `compareVersions`. Манифест и версии пакета. Остальной файл описывает загрузку по частям
- `packages/contracts/src/responses.ts`, registry: `AnnotationsResponse`, `readAnnotations`. Аннотации сборки. Остальной файл разбирает ответы о загрузках и заданиях

## Таблицы

- core: `arkvory_access_groups`, `arkvory_api_keys`, `arkvory_backend_bytes`, `arkvory_backup_*`, `arkvory_blob_moves`, `arkvory_cleanup_settings`, `arkvory_derived_cache_*`, `arkvory_download_*`, `arkvory_event_state`, `arkvory_events`, `arkvory_fleet_*`, `arkvory_gateway_leases`, `arkvory_group_*`, `arkvory_jobs`, `arkvory_license_*`, `arkvory_migrations`, `arkvory_module_*`, `arkvory_owner_setup_codes`, `arkvory_parts`, `arkvory_security_audit`, `arkvory_service_*`, `arkvory_storage_backends`, `arkvory_storage_identity`, `arkvory_storage_placement`, `arkvory_upload_bytes`, `arkvory_user_*`, `arkvory_users`
- registry: `arkvory_annotations`, `arkvory_artifact_*`, `arkvory_asset_revisions`, `arkvory_assets`, `arkvory_attachment_*`, `arkvory_audit`, `arkvory_lfs_*`, `arkvory_mirror_*`, `arkvory_npm_*`, `arkvory_oci_*`, `arkvory_packages`, `arkvory_promotion_events`, `arkvory_promotions`, `arkvory_references`, `arkvory_storage_events`, `arkvory_storage_policies`, `arkvory_transfer_links`, `arkvory_tree_*`, `arkvory_webhook_state`
- core и registry: `arkvory_uploads`. Строка — это и файл в хранилище, и сборка в репозитории. Разделять её ADR 0102 не требует

## Файлы сборки

Файл сборки перечисляет приложения процесса: по одному входу на приложение, и больше в нём ничего нет. Его ссылки на приложения связями не считаются. Здесь все места, где такой файл разрешён, даже если его ещё нет.

- `apps/api/src/applications.ts` импортирует только `apps/api/src/server.ts`
- `apps/worker/src/applications.ts` импортирует только `apps/worker/src/main.ts`
- `apps/backup/src/applications.ts` импортирует только `apps/backup/src/main.ts`
- `apps/cli/src/applications.ts` импортирует только `apps/cli/src/main.ts`
- `apps/web/src/applications.ts` импортирует только `apps/web/src/console.ts`

## Связи ядра с Registry

Связь — это файл ядра и одно имя или одна таблица Registry, на которые он ссылается. Сейчас их 127, файлов с ними 59. Новая связь не проходит гейт. Когда связь уходит, потолок опускается. Полный список — в `config/coupling.json`.

| Вид          | Что это                                                                      | Связей |
| ------------ | ---------------------------------------------------------------------------- | -----: |
| `types`      | Имена ядра, которые лежат в файлах Registry или берутся через них            |      9 |
| `wiring`     | Подключение маршрутов, служб, команд, страниц и миграций                     |     41 |
| `logic`      | Логика: остальной код ядра пользуется кодом Registry                         |     57 |
| `tables`     | Таблицы Registry в запросах и списках ядра                                   |      8 |
| `migrations` | Таблицы Registry в выпущенных миграциях. Не уменьшится: миграции не меняются |     12 |

**Больше всего связей у файлов:**

| Файл                                                  | Связей |
| ----------------------------------------------------- | -----: |
| `packages/infrastructure/src/storage-migrations.ts`   |     12 |
| `packages/sdk/src/client.ts`                          |      8 |
| `packages/infrastructure/src/migrations.ts`           |      7 |
| `packages/infrastructure/src/base-migrations.ts`      |      6 |
| `packages/infrastructure/src/online-cleanup.ts`       |      6 |
| `packages/infrastructure/src/module-host-services.ts` |      5 |
| `packages/domain/src/events.ts`                       |      4 |
| `packages/infrastructure/src/postgres-catalog.ts`     |      4 |
| `apps/deploy/src/site-changes.ts`                     |      3 |
| `packages/sdk/src/discovery-api.ts`                   |      3 |
| `packages/sdk/src/download-api.ts`                    |      3 |
| `apps/api/src/config.ts`                              |      2 |

**Чаще всего ядру нужны:**

| Имя или таблица                                                       | Файлов ядра |
| --------------------------------------------------------------------- | ----------: |
| `packages/domain/src/artifact.ts#ArtifactDescriptor`                  |           6 |
| `packages/domain/src/artifact.ts#Upload`                              |           6 |
| `packages/infrastructure/src/module-catalog.ts#AccessScopes`          |           4 |
| `arkvory_asset_revisions`                                             |           3 |
| `arkvory_assets`                                                      |           3 |
| `arkvory_audit`                                                       |           3 |
| `arkvory_references`                                                  |           3 |
| `packages/extension-api/src/catalog-read.ts#AccessScope`              |           3 |
| `packages/infrastructure/src/catalog-mutation.ts#lockCatalogMutation` |           3 |
| `packages/infrastructure/src/storage-events.ts#recordStorageEvent`    |           3 |
| `packages/sdk/src/catalog-api.ts#CatalogApi`                          |           3 |
| `apps/deploy/src/mirror-setup.ts#configureMirror`                     |           2 |

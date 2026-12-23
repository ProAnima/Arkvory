# Архитектура, комментарии и гейты

## Команды

Node.js 24, npm 11. Установка: npm ci --ignore-scripts.

| Команда                     | Состав                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| npm run gate:list           | Доступные профили и отдельные гейты                                                           |
| npm run gate -- quick       | Политики, форматирование, TS, lint, границы, сборка, unit + governance                        |
| npm run gate -- verify      | quick + audit + PostgreSQL/HTTP + браузер + упаковка/службы/контейнеры/OpenSSH/native install |
| npm run gate -- release     | verify + full и multipart передача 5 GiB с отказами                                           |
| npm run gate -- integration | Политики, сборка, PostgreSQL/HTTP                                                             |
| npm run gate -- browser     | Политики, сборка, консоль, скачивания, обновления и Remote Setup                              |
| npm run gate -- large       | Политики, сборка, оба сценария 5 GiB                                                          |
| npm run gate -- security    | npm audit, high/critical блокируют                                                            |

Отдельные гейты поставки: `deployment`, `deployment-services`, `deployment-containers`, `remote-openssh`, `native-package`, `native-install`, `windows-upgrade`, `deployment-stand`, `deployment-nas`, `deployment-ha`, `deployment-ha-power`, `deployment-ha-operations`, `deployment-ha-three`, `large-full`, `large-multipart` (требования к хосту — в таблице ниже). Можно передать несколько имён: npm run gate -- unit integration. Зависимости выполняются один раз, задания — последовательно. Старые npm test, test:integration, test:browser, test:large и check вызывают тот же runner. npm run build остаётся командой сборки для разработки, без заявления о прохождении тестов.

### Быстрый цикл разработки

Во время работы запускайте нужный функциональный gate, затем один `quick` после законченного изменения. Объединяйте независимые наборы одной командой, например `npm run gate -- quick integration browser`: policy и чистая сборка выполняются один раз. Повторный полный прогон нужен после новых изменений, ошибки или незакрытого риска; уже успешные проверки без причины не дублируем. Обязательные `verify`/`release` перед merge/выпуском сохраняются.

Unit-файлы выполняются в двух изолированных Node-процессах; coverage, JUnit, deadlines и ошибки сохраняются. Параметр `concurrency` задаётся в реестре гейтов, допускает 1–4 процесса только для node-test. Наборы с общей БД допускают только 1: standalone advisory lock запрещает параллельное использование. Увеличение параллелизма требует проверки изоляции файлов, портов и ресурсов, а не привязки к числу CPU.

В CI `large-full` и `large-multipart` работают одновременно на отдельных runner’ах с собственными PostgreSQL и дисками. Обе строки матрицы обязательны для результата `large`; governance проверяет точный состав и запрещает обход через exclude/условный шаг. Локальный `large` остаётся последовательным. Это уменьшает время ожидания, но добавляет одну подготовку runner’а и сборку к расходу CI-минут.

Native jobs в check/release кэшируют только `.cache/native-downloads`: архивы внешних зависимостей, ключ — OS/архитектура/хеш списка закреплённых зависимостей. SHA-256 проверяется при каждом использовании, включая cache hit; повреждение завершает gate ошибкой. Кэш не содержит секретов, БД, результатов тестов или готового Arkvory. При cache miss выполняется обычная загрузка. Установка, обновление и удаление каждый раз проверяются заново. Механизм кэша: [actions/cache](https://github.com/actions/cache).

Базовый замер до оптимизации: [CI 36175085277](https://github.com/ProAnima/Arkvory/actions/runs/36175085277), commit `adeaa81`, GitHub-hosted runners, 2026-09-25: large — 445 с, Windows native — 399 с, Linux native — 279 с, integration — 150 с. Локальный Windows/Node 24.13: quick около 63 с, из них unit около 18 с. Это отдельные наблюдения; время runner’ов и внешних загрузок меняется. Эффект кэша оценивается отдельно на холодном и прогретом запуске; timestamps каждого gate сохраняются в отчётах.

Для локальной БД: npm run test:db:up, скопировать .env.test.example в .env.test, затем npm run test:browser:install и npm run gate -- verify. Docker Compose открывает отдельную БД только на 127.0.0.1:45432: порт ниже динамического диапазона Windows (49152–65535), где порты занимают исходящие соединения других программ и резервирование Hyper-V/WinNAT, и вне диапазона 45329–45348 установленных баз Arkvory. После смены порта обновите `.env.test` и пересоздайте контейнер (`npm run test:db:up`). Остановка: npm run test:db:stop; том сохраняется. Никогда не направлять тесты на production. Гейты читают .env.test, существующие переменные окружения имеют приоритет. ARKVORY_BROWSER_CHANNEL=msedge допускается для явной локальной проверки Edge; CI использует Chromium из зафиксированной версии Playwright.

Мастер Remote Setup проверяется существующими unit/browser/deployment/native-install gates. В browser добавлен отдельный сценарий форм и обеих тем; native-install проверяет реальный shell/stdin, готовность служб и консоль через loopback SSH на одноразовых Windows/Linux runner’ах. SSH-адаптер с настоящим сервером OpenSSH проверяет отдельный гейт `remote-openssh`; сетевую инфраструктуру площадки не заменяет ни один из них.

### Remote Setup и настоящий OpenSSH

`npm run gate -- remote-openssh` запускает собранный `RemoteSsh` против `sshd` двух дистрибутивов: Ubuntu 24.04 (OpenSSH 9.6, deb) и Fedora 44 (OpenSSH 10.2, rpm). Остальные тесты адаптера используют `ssh2` и как клиент, и как сервер, поэтому несовместимость библиотеки с OpenSSH в них не видна.

- Проверяются: отпечаток и отказ при чужом ключе хоста до аутентификации, неверный пароль и посторонний ключ, вход по паролю и по ключам ed25519/rsa, в том числе с парольной фразой, `inspectTarget` от root и через `sudo -n`, stdin 5 МБ, код возврата и сигнал, предел вывода 64 КиБ, загрузка с правами 600 и без перезаписи, туннель к 127.0.0.1:8080 и его предел в 32 соединения, тайм-аут, обрыв со стороны сервера во время команды, туннеля и загрузки файла.
- Отдельные `sshd` меняют по одной настройке: только `chacha20-poly1305@openssh.com`; `RekeyLimit 1M`; только `mlkem768x25519-sha256` (Fedora). Подключение к такому серверу доказывает, что клиент работает именно с этим алгоритмом. ML-KEM нужен Node.js 24.7 или новее; закреплённая версия проекта подходит.
- Пароль, парольная фраза и ключи создаются при запуске и передаются через stdin/stdout `docker exec`: их нет в репозитории, образе, аргументах и окружении docker и в журналах. Порты публикуются только на 127.0.0.1. Контейнеры удаляются и после ошибки; если процесс гейта убит, контейнер завершается сам через 15 минут. Образы `arkvory-openssh:*` остаются как кэш сборки.
- Базовые образы закреплены по digest, пакеты ставятся из текущих репозиториев дистрибутива. С готовыми образами тест идёт 15–20 секунд, первая сборка образов добавляет около 25.
- Не проверяется: Windows OpenSSH Server, потери и задержки сети.

### Локальный запуск на Windows и Linux

Команды одинаковы на обеих ОС; на Windows запускайте их из PowerShell через npm. Отсутствие указанного ресурса — ошибка gate, не пропуск.

| Gate                    | Windows                                                                                                                        | Linux                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `quick`, `security`     | Node.js 24, npm 11; security — доступ к npm registry                                                                           | то же                                                                                                                                                                          |
| `integration`           | `npm run test:db:up` (Docker), `.env.test` из `.env.test.example`                                                              | то же                                                                                                                                                                          |
| `browser`               | как integration + `npm run test:browser:install`                                                                               | то же (`--with-deps` ставит системные библиотеки)                                                                                                                              |
| `large`                 | как integration + ≥ 11 GiB свободного temp                                                                                     | то же                                                                                                                                                                          |
| `deployment`            | Windows PowerShell 5, Git for Windows (`%ProgramFiles%\Git\bin\bash.exe` для `bash -n`), `%SystemRoot%\System32\tar.exe`       | tar, bash, pwsh                                                                                                                                                                |
| `deployment-services`   | PowerShell от администратора, доступ к nodejs.org                                                                              | systemd и passwordless sudo                                                                                                                                                    |
| `deployment-containers` | Docker Desktop в режиме Linux containers, запуск от пользователя Docker Desktop (повышение прав не нужно), свободный порт 8080 | Docker Engine + Compose v2, пользователь группы docker, curl, python3, свободный порт 8080                                                                                     |
| `remote-openssh`        | Docker Desktop в режиме Linux containers; при первой сборке — доступ к Docker Hub и репозиториям Ubuntu и Fedora               | Docker Engine, пользователь группы docker; доступ к сети тот же                                                                                                                |
| `native-package`        | загрузка закреплённых зависимостей в `.cache/native-downloads`                                                                 | то же + dpkg-deb, rpmbuild                                                                                                                                                     |
| `native-install`        | только одноразовый runner: ставит службы и пакеты                                                                              | то же                                                                                                                                                                          |
| `windows-upgrade`       | только одноразовый runner: ставит службы и пакеты 0.8.0 и кандидата; доступ к GitHub                                           | не выполняется (обновление `.deb` проверяет `deployment-stand`)                                                                                                                |
| `deployment-stand`      | не выполняется (Linux-контейнеры с systemd)                                                                                    | Docker Engine, привилегированные контейнеры с systemd, сеть до GitHub (последний релиз для обновления)                                                                         |
| `deployment-nas`        | не выполняется                                                                                                                 | только одноразовый runner: модули ядра `cifs`, `nfs`, `nfsd` и привилегированные контейнеры с systemd                                                                          |
| `deployment-ha*`        | не выполняется                                                                                                                 | только одноразовый runner с KVM: libvirt, гостевые ВМ с DRBD 9 и Pacemaker, `fence_virsh` через SSH к хосту; базовый образ гостя строит `scripts/ha-base-image.mjs` (ADR 0072) |

`deployment-containers` требует, чтобы на движке не было проекта `proanima-arkvory` (контейнеров и volumes): gate удаляет свои volumes и не трогает чужую установку. Он скачивает проверенный Node.js 24.24.0 с nodejs.org, как поставляемый установщик. Пример для Windows: `npm run gate -- quick deployment deployment-containers`; для Linux CI-эквивалент Quality — `npm run gate -- quick deployment deployment-services`.

Для large нужно не менее 11 GiB свободного temp. Suites с одной БД не запускать одновременно даже из разных checkout: standalone advisory lock действует на всю БД. Локальный lock .cache/gates.lock содержит PID; после аварии сначала убедиться, что процесс завершён, затем удалить только этот файл. При ошибке гейт останавливается; не делает retry, skip или карантин.

## Расширение

1. Unit-тесты: `tests/*.test.mjs`; PostgreSQL: `tests/integration/**/*.test.mjs`. Новые файлы подхватываются автоматически. Исполняемые тесты пишутся только как `.mjs`: policy отклоняет `.js`, `.cjs`, `.ts` и другие файлы в tests вне `tests/fixtures/` (кроме `.md`), потому что ни один gate их не запустит.
2. Новый scenario зарегистрировать entries/kind/needs/timeoutSeconds в config/gates.json. Добавить в обязательные профили и соответствующее CI-задание. Если helper запускается дочерним процессом, вне графа import, внести его в spawnedHelpers с объяснением в review. Policy требует, чтобы имя такого helper встречалось в коде, достижимом из gate; иначе запись в реестре считается сокрытием сироты. Любой `tests/**/*.mjs`, не достижимый из gate через import или spawnedHelpers, блокирует policy.
3. Новое рабочее пространство зарегистрировать в config/architecture.json, разрешить минимальные зависимости и публичный index; порядок обязан быть топологическим.
4. Проверить не только успешный путь, но наблюдаемую ошибку, отмену, повтор, конфликт и освобождение ресурсов, применимые к сценарию. Контрактные тесты должны использовать реальную реализацию порта.

Новое CI-задание должно входить в needs итогового verdict и по умолчанию обязательно. Итог проверяет все полученные результаты, включая будущие задания. Все обязательные CI-гейты должны входить и в локальный verify; release охватывает весь реестр. Единственное условное задание — large, обязательное при выпуске.

Отчёты: test-results/architecture.json, test-results/gates/*.json (commit, dirty, платформа, время и статусы), JUnit для Node suites, stdout coverage, browser screenshots и отчёты large. CI всегда публикует отчёт гейта в logs и job summary, включая failed/not_run. Архив test-results со скриншотами и JUnit включается repository variable ARKVORY_UPLOAD_ARTIFACTS=true и хранится семь дней даже при ошибке тестов. На 2026-09-25 квота GitHub Artifact storage исчерпана; архивирование оставлено выключенным, тесты и сводки обязательны. При включённой опции ошибка архивирования не скрывается. Не включать секреты, реальные пользовательские данные или дампы окружения в артефакты.

### Решения (ADR)

Гейт `policy` выполняется в `quick` и перед каждой сборкой, поэтому ошибка в ADR видна сразу. Он проверяет у каждого `docs/adr/NNNN-*.md` поля заголовка и их значения, номер, существование путей из `affects`, ссылки `supersedes` и `superseded_by` с обеих сторон, согласие статуса с ними и свежесть [списка действующих решений](adr/DECISIONS.md). Список создаёт `npm run adr`. Правила — `scripts/policy/decisions.mjs`, значение полей — [правила ADR](adr/README.md#поля-заголовка), отказы — `tests/decisions.test.mjs`.

Проверяется форма, а не правда: гейт не знает, принял ли решение владелец и весь ли код написан.

## Лимиты и комментарии

Лимиты 500/300/100 относятся к строкам с кодом в файле/классе/функции, включая вложенные конструкции. Один перенос не должен маскировать несколько ответственностей. При превышении сначала выделить сценарий, адаптер или связную функцию, сохранив смысл и тесты. Избегать механического дробления и передачи скрытого mutable context.

Комментарии объясняют причину и инвариант: границу транзакции, ownership ресурса, порядок lock/cleanup, почему повтор безопасен, поведение при отмене, совместимость с legacy. Для публичного порта описывать неоднозначные гарантии и обязанности вызывающего кода. Не требуются комментарии, повторяющие имя простого метода.

Отступление требует ADR, owner, точного потолка, регрессии, срока ≤90 дней и рядом с кодом arkvory-exception ARCH-NNN -- причина. config/architecture-exceptions.json — временный реестр, не средство автоматического принятия роста. Просроченные, безымянные, неиспользуемые или выросшие исключения блокируют гейт. Не ослаблять правила и не обновлять fixtures ради зелёной сборки.

## CI и merge

Итоговая проверка main: Arkvory merge gate. Он проверяет quality на Ubuntu 22.04/24.04 и Windows Server 2022/2025, native install на Ubuntu 24.04/Windows Server 2022, обновление с 0.8.0 на Windows Server 2022, integration, browser, security, deployment-containers и remote-openssh. Missing/failed/cancelled/skipped любого обязательного задания блокирует итог, включая отсутствие контейнерной lane. Все jobs работают на образах с явной версией; `*-latest` запрещён policy. Состав lanes и текущее состояние биллинга Actions: [CI](CI.md). Большие передачи обязательны для main push, v-тегов, merge queue и еженедельной проверки (понедельник 02:20 UTC); ручной запуск поддерживает large_transfers. Обычный PR может пропустить только large. Публикация v-тега не является публикацией релиза/артефакта. Настройки branch protection живут в GitHub и проверяются отдельно от YAML.

Pull request не обязателен (решение владельца от 2026-12-22), защита ветки `main` на GitHub не включена. Проверкой служит `Arkvory merge gate` на push в `main`: красный результат исправляется первым делом. Выпуск без зелёного запуска для того же коммита невозможен, это проверяет `scripts/release-admission.mjs`.

Изменения config, CI, policy scripts и исключений должны получать архитектурный review. Описание коммита или PR называет поведение, инварианты, фактически выполненные гейты и невыполненные проверки. Система не заменяет review и не гарантирует отсутствие будущего рефакторинга.

## Проверки поставки и служб

В verify/release обязательны deployment (переносимый production artifact), deployment-services (реальный restart трёх изолированных служб — API, worker, агент резервных копий — после crash, Linux/systemd + sudo либо Windows Administrator) и deployment-containers (настоящий Docker install/update с сохранением volume). Отдельные обязательные задания CI запускают упаковку и службы на всех четырёх Windows/Linux runners, отдельная обязательная lane проверяет контейнеры. Локально отсутствующие права/движок — непройденный gate; нельзя выдавать quick за полный verify. Подробности и ограничения: [развёртывание](../deploy/README.md).

Quality вызывает `npm run gate -- quick`; отдельные матрицы вызывают `npm run gate -- deployment` и `npm run gate -- deployment-services` на тех же четырёх ОС. Каждое задание самостоятельно собирает зависимости и публикует отчёт даже при ошибке. Все три матрицы обязательны для merge gate. Разделение сохраняет лимит 15 минут на задание и исходные тайм-ауты гейтов: упаковка и службы больше не делят остаток времени после quick. Deployment проверяет целостность комплектов автоматизации и синтаксис PowerShell/Bash. Для проверки пакетов нужны tar, Bash и PowerShell (pwsh на Linux; Windows PowerShell 5 и Git Bash на Windows). На Windows упаковка и проверки вызывают `%SystemRoot%\System32\tar.exe` (bsdtar) по абсолютному пути: GNU tar из Git читает `C:\...` как удалённый `host:path`, поэтому порядок PATH не влияет на результат (`scripts/tar.mjs`).

Контейнерная приёмка запускает поставляемый установщик из распакованного комплекта, включая загрузку проверенного Node.js: на Linux `install.sh --mode compose` из `Arkvory-Linux.tar.gz`, на Windows `install.ps1 -Mode compose` из `Arkvory-Windows.zip` (Docker Desktop, Linux containers). Далее одинаково: migrate, round-trip mailbox updater, `configure --backup-vault` с bind mount и копия через API, crash/restart API/worker/backup/PostgreSQL по restart policy, обновление с сохранением volume и vault, `down --volumes`. Windows-прогон без повышения прав не регистрирует SYSTEM updater; при повышенных правах gate удаляет задачу `ProAnimaArkvoryUpdate`, только если она указывает на его временный корень. [ADR 0050](adr/0050-windows-compose-engine-user.md).

Обязательная native lane: `npm run gate -- native-install`. Зависимость `native-package` собирает реальные EXE/DEB/RPM с проверенными компонентами; установка разрешена только на одноразовых Actions runners. Проверяются readiness, непривилегированная роль БД, Windows owner login, повторная установка без замены секретов, замена прежнего Node.js пакетом и командой `runtime-update` и откат на прежний ([ADR 0101](adr/0101-node-runtime-updates.md)), удаление с сохранением кластера. Linux дополнительно проверяет RPM в Fedora 44 с systemd. Для локальной проверки без установки служб: `npm run gate -- native-package`. Это не заменяет native-install. [ADR 0033](adr/0033-native-installers-and-guided-setup.md). Обновление с 0.8.0, последнего выпуска на Inno Setup, проверяет отдельный гейт `windows-upgrade` ([ADR 0099](adr/0099-proanima-setup-windows-installers.md)). Кандидат в нём должен быть новее 0.8.0: версию для `native-package` задаёт `ARKVORY_CANDIDATE_VERSION`, без неё установщики собираются второй раз.

Правило допуска релиза (ADR 0053, дополнение 2026-10-17). Кандидат допускается к выпуску, только если для того же коммита выполнены оба условия:

1. Весь release-профиль доказан для этого SHA. Каждый гейт прошёл либо в локальном CI, либо в GitHub CI. Пробелы (`gap`) локального плана проходом не считаются. Нужен запуск `check.yml` на push в main или в merge queue для main, завершённый успешно. В нём успешны задание `Arkvory merge gate`, оба сценария 5 GiB и каждое задание, которое выполняет гейт пробела на его CI-платформе. Ручной запуск, расписание, pull request и запуск для другого SHA не принимаются.
2. Приёмка кандидата прошла на упакованных байтах.

Общая логика допуска — `scripts/release-admission.mjs` (без зависимостей). Задания для пробелов выводятся из закоммиченного `check.yml` (`scripts/ci/ci-jobs.mjs`). Тесты: `tests/release-admission.test.mjs`.

Release workflow начинается с job `admission` (только `actions: read`). Он проверяет правило допуска для `GITHUB_SHA`. Гейты release-профиля workflow не повторяет: их стенды (KVM, модули ядра, одноразовые Windows-службы) готовит только `check.yml`. Дальше read-only build (`npm run build` и одна упаковка), read-only acceptance четырёх ОС, native и отдельный publish с contents:write; publisher повторно проверяет допуск. Candidate собирается один раз; `ARKVORY_RELEASE_ARTIFACT` указывает гейтам проверять переданный артефакт вместо новой сборки. Publisher проверяет полный manifest хешей и тот же commit, не устанавливает зависимости и не исполняет candidate. Квота Actions artifacts необходима для передачи между jobs: при её исчерпании выпуск блокируется. Обычные диагностические архивы CI по-прежнему включаются через ARKVORY_UPLOAD_ARTIFACTS; отчёты всегда остаются в логах/summary. [ADR 0032](adr/0032-tested-release-bundles.md).

## Параллельная проверка на отдельных тестовых БД

По умолчанию `integration` работает последовательно. Блокировки PostgreSQL действуют на всю базу, даже если схемы разные. Если на том же тестовом сервере есть дополнительные одноразовые базы с теми же правами, можно задать их имена в `ARKVORY_TEST_EXTRA_DATABASES=arkvory_test2,arkvory_test3`. Основная БД остаётся в `ARKVORY_TEST_DATABASE_URL`. Не используйте рабочие базы. Гейт не создаёт и не удаляет базы.

Команда `npm run gate -- integration` распределяет файлы по кругу между двумя–четырьмя БД, оставляет последовательное исполнение в каждой и общий лимит 900 секунд. Каждый процесс пишет свой `test-results/gates/integration-N.xml`. Любая ошибка проваливает общий результат. Блокировка гейта действует до остановки последнего процесса.

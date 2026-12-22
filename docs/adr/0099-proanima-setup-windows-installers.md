# 0099. Установщики Windows на ProAnima Setup

Статус: принято. Дата: 2026-12-21. Заменяет часть [ADR 0033](0033-native-installers-and-guided-setup.md) про Inno Setup и мастер Windows. Продолжает [ADR 0098](0098-first-owner-setup-code.md): код установки владельцу выдаёт шаг установщика.

## Причина

Сервер и CLI для Windows собирались Inno Setup 6.7.4 со своей бренд-панелью, страницей владельца и скриптами на Pascal. В студии есть общий установщик ProAnima Setup (`setup/` в ProAnima Brand: Rust и egui, манифест TOML). Он даёт всем продуктам один облик, 11 языков, тему, журнал, тихий режим и удаление. Правила бренда `inst-choices` и `inst-caps` разрешают одну первую страницу с выбором, без страниц и полей продукта. Страница имени и пароля владельца из ADR 0033 под них не подходит. ADR 0098 заменил её одноразовым кодом.

## Решение

**Установщики.** `Arkvory-Setup-x64.exe` и `Arkvory-CLI-Setup-x64.exe` — это ProAnima Setup с манифестом продукта внутри и упакованным payload.

- Сервер: `deploy/native/setup.toml`, для всего компьютера, папка `C:\Program Files\Arkvory`.
- CLI: `deploy/client/setup.toml`, для текущего пользователя, папка по выбору, по умолчанию `%LOCALAPPDATA%\Programs\Arkvory CLI`, `arkvoryctl` в PATH пользователя.
- Оба манифеста имеют id `arkvory`. Второй установщик отличается полем `part = "CLI"`, его имя «Arkvory CLI».
- Сборка: `scripts/windows-setup.mjs` берёт `setup/` бренда на коммите из `deploy/proanima-setup.json` (`git archive` в `.cache/windows-setup`) и собирает cargo. Затем `--pack` дописывает payload.
- Имена файлов не меняются. От них зависят адреса последнего выпуска, автообновление и документация. Это отступление от имени по правилу `inst-file`.

**Данные и службы не меняются.** Состояние остаётся в `C:\ProgramData\ProAnima\Arkvory`. Шаги установки — прежние `prepare.ps1` и `apply.ps1`, удаление — `remove.ps1`. Порядок ProAnima Setup: остановка, перенос прежней копии, файлы, очистка, шаги, ярлыки. Файлы в Program Files — только payload; службы работают из корня данных. Поэтому замена файлов до `prepare.ps1` не мешает работающей установке. Блокировка `operation.lock` по-прежнему даёт ошибку установки с кодом 1 и не останавливает службы.

**Переход с Inno Setup.** `[migrate] inno` перечисляет прежние AppId: сервер `{CF8CBDDB-177C-493F-A223-C433AA84EFB6}`, CLI `{7E91994D-B6CA-4DBA-9756-C074A1A83441}`.

- ProAnima Setup ставит новую версию в папку найденной копии (`C:\Program Files\ProAnima\Arkvory` у сервера).
- Он удаляет `unins*` и запись Inno в «Приложениях».
- Деинсталлятор Inno **не запускается**. Он остановил бы и снял службы и задачу обновления, а обновление схемы требует резервной копии через агент.
- Пустая папка меню «Пуск» `ProAnima Arkvory` и ярлыки `.url` прежнего мастера удаляются (`[cleanup]`, `prepare.ps1`).

**Первый владелец.** Страницы владельца в установщике нет.

- Последний шаг установки сервера, `owner-code.ps1`, работает от администратора. Он вызывает `arkvory owner-code --json` и пишет адрес консоли с кодом в `{dir}\owner-setup.url`.
- Файл создаётся одним вызовом сразу с защищённым DACL: чтение и удаление только для SID человека, который запустил установку. `{user_sid}` — пользователь процесса оболочки (Explorer), а не повышенный процесс.
- Код и адрес не попадают в вывод шага: ProAnima Setup пишет вывод в журнал `%TEMP%\arkvory-setup.log`.
- Без человека (служебная учётная запись, тихая установка от SYSTEM) или при существующей учётной записи файла нет. Ошибка шага — предупреждение: код можно выдать позже командой `arkvory owner-code`.
- `arkvory.exe` (запускатель на Rust, `deploy/launcher`, `main_exe`) работает от имени человека. ProAnima Setup запускает его через Explorer. Запускатель читает файл не больше 1 КБ, не старше 24 часов и с адресом вида `http(s)://…/console/#/setup/<код>`. Он открывает этот адрес один раз и удаляет файл. Без файла открывается консоль `http://127.0.0.1:8080/console/`.
- Тихая установка создаёт владельца файлом, как раньше: `Arkvory-Setup-x64.exe --silent --owner-file C:\secure\owner.json`. ProAnima Setup принимает значение продукта (`[[option]]`) только с `--silent`.

**CLI.** `arkvory-remote.exe` — тот же запускатель в режиме `remote`. Он запускает Remote Setup: встроенный Node.js с `arkvory-remote.mjs`, без окна консоли. Он заменяет `remote-setup.ps1`. Перед заменой файлов шаг `[[stop]]` удаляет `agent-skills`, чтобы обновление не оставило файлов, которых в новом навыке нет.

**Бренд.** Rust записан в стек Arkvory в ProAnima Brand (`engineering.products.arkvory`, 2.13.37). В той же версии ProAnima Setup получил:

- перенос копий Inno Setup;
- значения продукта для тихой установки;
- `{user_sid}`;
- поле `part`.

Свойства файлов следуют [ADR 0097](0097-studio-copyright-and-legal-line.md): издатель «ProAnima Studio» и копирайт «© {год} ProAnima Studio». У установщиков и `uninstall.exe` их берёт из бренда ProAnima Setup, у `arkvory.exe` и `arkvory-remote.exe` задаёт `deploy/launcher/build.rs`. Юридическая строка стоит в лицензии, а не в свойствах файлов.

Лицензия показывается в окне установщика на языке окна (`deploy/legal/EULA.*.txt`, UTF-8 без BOM, CRLF).

**CI.** Бренд — закрытый репозиторий. Задания Windows `native` в `check.yml` и `release.yml` забирают `setup/` на закреплённом коммите токеном `PROANIMA_BRAND_TOKEN` (только чтение содержимого ProAnima/proanima-brand). Без токена задание падает: несобранный установщик не проверен.

## Последствия

- Inno Setup, его компилятор в `native-dependencies.mjs`, `windows.iss`, `brand.ps1` и `remote-setup.ps1` удалены.
- Для сборки на Windows нужны Rust (stable, edition 2024) и клон ProAnima Brand рядом с репозиторием или в `PROANIMA_BRAND`.
- Новая установка сервера ставится в `C:\Program Files\Arkvory`. Перенесённая с Inno копия остаётся в `C:\Program Files\ProAnima\Arkvory`. Деинсталлятор — `uninstall.exe --uninstall [--silent]` в папке установки.
- Тихие ключи Inno `/VERYSILENT`, `/SUPPRESSMSGBOXES`, `/NORESTART` и `/SP-` ProAnima Setup принимает: их передаёт Remote Setup прежних выпусков, а он всегда ставит последний выпуск. `/OWNERFILE=`, `/DIR=` и `/LOG=` больше не действуют. Вместо них: `--owner-file` и `--dir`, журнал всегда пишется в `%TEMP%`. Remote Setup этого выпуска запускает установщик с `--silent`.
- Остаточный риск кода во фрагменте адреса тот же, что в ADR 0098. Файл с кодом читает только тот, кто ставил программу, и только сутки.
- Установщики не подписаны сертификатом издателя, и по решению владельца от 22 декабря 2026 подписи пока не будет. Windows показывает неизвестного издателя, SmartScreen может предупредить. Документация говорит об этом прямо и предлагает сверить SHA-256 с `native-win32.json`.

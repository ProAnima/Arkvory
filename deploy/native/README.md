# Нативные пакеты Arkvory

Сборка запускается через `npm run gate -- native-package`; нужны готовые build-зависимости проекта. Windows собирает установщик ProAnima Setup из `setup/` бренда на коммите из `deploy/proanima-setup.json` и запускатель `deploy/launcher` ([ADR 0099](../../docs/adr/0099-proanima-setup-windows-installers.md)); нужны Rust (stable) и клон ProAnima Brand рядом с репозиторием или в `PROANIMA_BRAND`. Linux требует dpkg-deb/rpmbuild. Зависимости скачиваются только при сборке, SHA-256 закреплены в `scripts/native-dependencies.mjs`. Для выпуска используется runtime из `ARKVORY_RELEASE_ARTIFACT`, а не произвольная пересборка.

Выход: `test-results/native-candidate` либо `ARKVORY_NATIVE_ARTIFACT`:

- `Arkvory-Setup-x64.exe` — Windows, офлайн-комплект, 11 языков, код установки владельца и браузерный onboarding.
- `Arkvory-CLI-Setup-x64.exe` — Windows, CLI и Remote Setup для текущего пользователя.
- `Arkvory-amd64.deb` — пакет Debian/Ubuntu с Node.js внутри; PostgreSQL устанавливает менеджер пакетов.
- `Arkvory-x86_64.rpm` — пакет RPM с аналогичными зависимостями. Поддержка конкретного RPM-дистрибутива требует его установки на стенде.
- `native-win32.json` / `native-linux.json` — version/commit и SHA-256 нативных артефактов.

На Windows достаточно открыть EXE и подтвердить UAC. Установщик ни о чём не спрашивает: последний шаг выдаёт одноразовый код установки, и «Запустить» (`arkvory.exe`) открывает консоль сразу на форме первого владельца. Код в файле читает только тот, кто ставил программу; без файла открывается обычная консоль. На Linux откройте DEB/RPM в менеджере приложений либо выполните `sudo apt install ./Arkvory-amd64.deb` / `sudo dnf install ./Arkvory-x86_64.rpm`. Затем откройте Arkvory из меню приложений. На headless сервере подключите защищённый доступ к консоли. Первого владельца создают по одноразовому коду: `sudo arkvory owner-code --root /opt/proanima-arkvory` печатает код и адрес консоли с ним (ADR 0098). Ключ восстановления `/opt/proanima-arkvory/config/bootstrap-token.txt` читает только администратор, в браузер его не вводят.

Для автоматизации Windows: `Arkvory-Setup-x64.exe --silent --owner-file "C:\secure\owner.json"`. JSON содержит `name` и `password`; файл заранее защищают ACL для SYSTEM/Administrators. Пароль не передают в командной строке. Без `--owner-file` владельца создают позже по коду `arkvory owner-code`. Ключи Inno `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART` по-прежнему означают тихую установку, `/OWNERFILE=` больше не действует. Удаление: `uninstall.exe --uninstall --silent` в папке установки. Не запускайте инсталлятор одновременно с обновлением.

CLI Linux: `arkvory help`. Windows: `& 'C:\Program Files\Arkvory\arkvory.ps1' help` из PowerShell (копия, перенесённая с Inno Setup, остаётся в `C:\Program Files\ProAnima\Arkvory`). Для операций указывайте `--root` с папкой mutable state. Общие справочные команды показываются также в консоли, раздел «API и CLI».

Сбой: сначала проверяйте журнал установщика `%TEMP%\arkvory-setup.log` и `database/arkvory-database*.log` (Windows) / `journalctl -u arkvory-database` (Linux). Файл `database/bootstrap-started` без `initialized` означает прерванное создание роли/БД: не удаляйте кластер и не повторяйте SQL вслепую. После проверки состояния завершайте установку командой `finish-install`. Внешняя БД поддерживается операторскими install.sh/install.ps1; нативный GUI использует управляемую базу.

Удаление сохраняет данные намеренно; на Windows оно снимает только исключение порта БД, записанное в `database/port-exclusion` ([ADR 0033](../../docs/adr/0033-native-installers-and-guided-setup.md)). Резервное копирование должно включать PostgreSQL и blobs, а не только директорию Program Files или пакет. Смена PostgreSQL major — отдельная миграция с резервной копией. Автообновления Arkvory не обновляют системные зависимости и runtime Node.

[Границы, безопасность и приёмка](../../docs/adr/0033-native-installers-and-guided-setup.md). Установщики и пакеты не подписаны сертификатом издателя, и сроков подписи нет: Windows показывает неизвестного издателя, SmartScreen может предупредить. Проверить файл можно по SHA-256 из `native-win32.json` / `native-linux.json`.

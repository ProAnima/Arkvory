---
id: '0097'
status: accepted
date: 2026-12-21
owner: unknown
affects:
  - LICENSE.md
  - LICENSE.ru.md
  - NOTICE.md
  - apps/web
  - branding
  - deploy/legal
  - deploy/native
supersedes:
  - id: '0003'
    part: как назван правообладатель
implemented: full
---

# 0097. Копирайт ProAnima Studio и юридическая строка

Статус: принято. Дата: 2026-12-21. Меняет раздел «Решение» [ADR 0003](0003-brand-ownership-and-distribution.md) в части того, как назван правообладатель. Условия [ADR 0061](0061-free-source-available-license.md) не меняются.

## Причина

По ADR 0003 в LICENSE, NOTICE, README и manifests указан Ian Panaev лично. ProAnima Brand задаёт для всех продуктов студии другое: копирайт `name.copyright` («© {год} ProAnima Studio»), издатель `name.publisher` («ProAnima Studio») и юридическую строку `name.legal`, которая называет правообладателя и продавца. Правило бренда `about-copyright` относит строку копирайта к окну «О программе», `inst-brand` и `inst-file` относят их к свойствам установщика. Юридическая строка обязательна в условиях, политике конфиденциальности, лицензионном соглашении и «Правовой информации» и не используется в строке копирайта интерфейса и метаданных сборки. Правообладатель решил 21 декабря 2026 перейти на эти формулировки.

## Решение

- Правообладатель не меняется: Ян Панаев (Ian Panaev), индивидуальный предприниматель (Республика Армения). ProAnima Studio: его торговое имя, а не отдельное юридическое лицо.
- **Копирайт** в интерфейсе, README, `branding/`, свойствах установщиков (AppPublisher, AppCopyright), пакетах DEB и RPM (Maintainer) и `author` в package.json: «© 2026 ProAnima Studio» или «ProAnima Studio».
- **Юридическая строка** стоит там, где нужно назвать правообладателя: LICENSE.md, LICENSE.ru.md, EULA установщиков (генерируется из LICENSE), NOTICE.md, README, `docs/LICENSING.md`, `docs/PRODUCT_IDENTITY.md`. Английский текст: «ProAnima Studio is a trade name of Ian Panaev, Individual Entrepreneur (Republic of Armenia)». Русский: значение `name.legal.line_ru` бренда дословно.
- В лицензии лицензиар назван полностью: Ян Панаев, ИП (Республика Армения), выпускающий Arkvory под торговым именем ProAnima Studio. Указание источника по разделу 3: «ProAnima Arkvory by ProAnima Studio» с адресом репозитория. Раздел о марках называет оба написания студии (ProAnima Studio и ProAnimaStudio).
- Сами условия лицензии 1.0 не меняются: что разрешено и что запрещено, осталось прежним.

## Последствия

- `tests/installer-license.test.mjs` требует в соглашениях и копирайт «© 2026 ProAnima Studio», и имя правообладателя на двух языках.
- Год в копирайте обновляется вместе с текстом лицензии; новые продукты и Arkvory-Pro называют копирайт так же.
- Если реквизиты в `name.legal` бренда изменятся, сначала меняется бренд, затем эти файлы.

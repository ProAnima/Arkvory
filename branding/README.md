# Arkvory identity

© 2026 ProAnima Studio. ProAnima Studio is a trade name of Ian Panaev, Individual Entrepreneur (Republic of Armenia). The marks are not licensed for other uses (LICENSE.md, section 6): they ship with the unmodified software and may be used only to name the source; they are not an open icon pack.

The mark is the one of ProAnima Brand (closed repository): three layers with an amber core on a dark tile. It is drawn there and never here. `node scripts/brand-sync.mjs [path to the brand]` copies it into `icons/` and records the brand version and SHA-256 in `icons/BRAND.json`; the same run takes the console's files (`apps/web/brand`) and the marks of the documentation site (`wiki/public`), so all of them come from one brand commit. `tests/branding.test.mjs` fails when a copy was edited. Decision: [ADR 0107](../docs/adr/0107-mark-from-proanima-brand.md).

- `arkvory`: README, server installer, console launcher and Linux desktop entry. The ICO has frames from 16 to 256 px; the frames up to 32 px use the brand's small drawing with thicker lines.
- `arkvory-cli`: terminal client and its installer.
- `arkvory-remote`: remote setup launcher.
- `arkvory-monochrome`: monochrome documentation/print use.
- `media/arkvory-tour-poster.jpg`: the poster of the English product tour (3:45, 1080p, H.264/AAC, music generated for it). The video itself is `wiki/public/media/arkvory-tour.mp4`, served by the documentation site at `/media/arkvory-tour.mp4` so browsers play it directly (GitHub does not play repository files of this size); the README poster links there. The source scenes are kept outside the repository; re-encode the published file instead of committing larger masters.

Do not stretch, crop or rotate the mark. The dark tile works on both interface themes. Up to 32 px use the small drawing (`apps/web/brand/arkvory.svg`, `wiki/public/arkvory-small.svg`). Keep the full wordmark as live text for legibility and localization.

Знак берётся из ProAnima Brand (репозиторий закрытый): три слоя с янтарным ядром на тёмной плитке. Рисуют и меняют его только там; сюда его копирует `node scripts/brand-sync.mjs`, версия бренда и SHA-256 записаны в `icons/BRAND.json`. Решение: [ADR 0107](../docs/adr/0107-mark-from-proanima-brand.md). Правообладатель и держатель бренда — Ian Panaev лично. Монохромный знак предназначен для одноцветного вывода; иконки CLI и remote setup различаются дополнительным знаком назначения. Обложка видеообзора на английском — `media/arkvory-tour-poster.jpg`; само видео лежит в `wiki/public/media/arkvory-tour.mp4` и открывается с сайта документации по ссылке из README; исходные сцены хранятся вне репозитория.

`l10n/` is a copy from ProAnima Brand (closed repository), refreshed with `npm run brand:strings [path to the brand]`: the brand's language set (`languages.json`) and, in each language of the set, the shared strings the console uses. `shared-strings.json` names which console key is which brand string; `tests/brand-strings.test.mjs` checks that the console says them word for word. Change a shared string in the brand, never here.

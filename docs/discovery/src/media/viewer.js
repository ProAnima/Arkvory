/** One photo: the picture, the decision, facts, versions and the strip of neighbours. */
import { h, icon } from '../shared/dom.js';
import { day, moment, size } from '../shared/text.js';
import { button, iconButton, menuButton, openDialog, toast } from '../shared/overlay.js';
import { facts, segmented } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { DECISION_KEYS } from './grid.js';
import {
  decide,
  found,
  holders,
  members,
  photoOf,
  verdict,
  VERDICTS,
  versionOf,
} from './library.js';
import { rights } from './people.js';
import { FULL, LARGE, mark, ratio, shot } from './shots.js';
import { addVersion } from './transfer.js';

const shownVersion = (state, photo) =>
  versionOf(photo, state.shown ?? photo.current) ?? versionOf(photo, photo.current);

function neighbours(state, photo) {
  const reel = state.reel?.ids.includes(photo.id)
    ? state.reel.ids.map((id) => photoOf(state, id)).filter((item) => item && !item.trash)
    : found(state, photo.library);
  const list = reel.some((item) => item.id === photo.id) ? reel : [photo, ...reel];
  const at = list.findIndex((item) => item.id === photo.id);
  return { list, at };
}

export function step(app, photo, direction) {
  const { list, at } = neighbours(app.state, photo);
  const next = list[at + direction];
  if (!next) return;
  app.update((state) => {
    state.cursor = next.id;
    state.shown = null;
    state.full = false;
  });
  app.go('library', photo.library, 'photos', next.id);
}

function judge(app, photo, value) {
  app.update((state) => decide(state, [photo.id], value));
  if (value && app.state.follow) step(app, photo, 1);
}

export function leavePhoto(app, photo) {
  const back = app.state.reel?.back ?? `#/library/${photo.library}/photos`;
  app.open(back);
  app.focus(`[data-id="${photo.id}"]`);
}

/** Keys of the open photo. Fields and layers over the page keep their own keys. */
export function viewerKeys(app, photo, can, event) {
  if (event.target.closest('input, textarea, select, dialog, [popover], .demo-panel')) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const zoomed = event.target.closest('.stage.is-full');
  if (event.key === 'Escape') {
    if (app.state.full) app.update((state) => (state.full = false));
    else leavePhoto(app, photo);
  } else if (event.key === 'ArrowRight' && !zoomed) step(app, photo, 1);
  else if (event.key === 'ArrowLeft' && !zoomed) step(app, photo, -1);
  else if (can.work && event.code in DECISION_KEYS) judge(app, photo, DECISION_KEYS[event.code]);
  else if (can.work && event.code === 'KeyA') openDialog(app, 'to-album', { ids: [photo.id] });
  else if (can.work && event.key === 'Delete') openDialog(app, 'trash', { ids: [photo.id] });
  else if (can.originals && event.code === 'KeyZ')
    app.update((state) => (state.full = !state.full));
  else return;
  event.preventDefault();
}

function stage(app, photo, version) {
  const { full } = app.state;
  const { at, list } = neighbours(app.state, photo);
  return h('div', { class: 'viewer-main' }, [
    h(
      'div',
      {
        key: full ? 'full' : 'fit',
        class: `stage${full ? ' is-full' : ''}`,
        tabindex: full ? '0' : null,
        'aria-label': full ? 'Оригинал в полном размере, прокрутка стрелками' : null,
        style: `--ratio: ${ratio(photo).toFixed(4)}`,
      },
      shot(app, photo, {
        width: full ? FULL : LARGE,
        version: version.number,
        alt: photo.caption || photo.name,
      }),
    ),
    h('div', { class: 'strip-row' }, [
      iconButton('Предыдущий снимок', 'chevron-left', () => step(app, photo, -1), {
        disabled: at === 0,
      }),
      h(
        'div',
        { class: 'strip', role: 'group', 'aria-label': 'Соседние снимки' },
        list.slice(Math.max(0, at - 6), at + 7).map((item) =>
          h(
            'button',
            {
              key: item.id,
              type: 'button',
              class: 'strip-frame',
              'aria-label': item.name,
              'aria-current': item.id === photo.id ? 'true' : null,
              onClick: () => step(app, photo, list.indexOf(item) - at),
            },
            [shot(app, item), mark(item)],
          ),
        ),
      ),
      iconButton('Следующий снимок', 'chevron-right', () => step(app, photo, 1), {
        disabled: at === list.length - 1,
      }),
      h('span', { class: 'mono muted' }, `${at + 1} из ${list.length}`),
    ]),
  ]);
}

function decision(app, photo, can) {
  const state = verdict(photo);
  const { name, sign, tone } = VERDICTS[state];
  const choose = (value) => () => judge(app, photo, value);
  return h('section', { class: 'side-block' }, [
    h('h2', null, 'Решение'),
    h('p', { class: 'verdict', 'data-tone': tone }, [icon(sign), h('b', null, name)]),
    state === 'stale'
      ? h(
          'p',
          { class: 'note' },
          `Версия ${photo.decision.version}: ${VERDICTS[photo.decision.value].name.toLowerCase()}. К версии ${photo.current} это решение не относится.`,
        )
      : null,
    can.work
      ? [
          h('div', { class: 'row' }, [
            button('Отобрать', choose('pick'), {
              sign: 'check',
              look: state === 'pick' ? 'secondary' : 'primary',
              'aria-keyshortcuts': 'P',
            }),
            button('Отклонить', choose('reject'), { sign: 'x', 'aria-keyshortcuts': 'X' }),
            state === 'none'
              ? null
              : button('Снять', choose(null), { look: 'ghost', 'aria-keyshortcuts': 'U' }),
          ]),
          h('label', { class: 'pa-choice' }, [
            h('input', {
              type: 'checkbox',
              class: 'pa-check',
              checked: app.state.follow,
              onChange: () => app.update((next) => (next.follow = !next.follow)),
            }),
            'После решения переходить к следующему',
          ]),
        ]
      : null,
    photo.history.length
      ? h('details', { class: 'plain-details' }, [
          h('summary', null, `История решений: ${photo.history.length}`),
          h(
            'ul',
            null,
            photo.history.map((item) =>
              h('li', null, [
                h('b', null, item.value ? VERDICTS[item.value].name : 'Решение снято'),
                `, версия ${item.version}. ${item.by}, ${moment(item.at)}`,
              ]),
            ),
          ),
        ])
      : null,
  ]);
}

function words(app, photo, can) {
  if (!can.work)
    return h('section', { class: 'side-block' }, [
      h('h2', null, 'Описание'),
      h('p', { class: 'note' }, photo.caption || 'Подписи пока нет'),
      h(
        'div',
        { class: 'pa-tags' },
        photo.tags.map((tag) => h('span', { class: 'pa-tag' }, tag)),
      ),
    ]);
  return h('section', { class: 'side-block' }, [
    h('h2', null, 'Описание'),
    h('input', {
      key: `caption-${photo.id}`,
      class: 'pa-input pa-input--text',
      value: photo.caption,
      placeholder: 'Подпись к снимку',
      'aria-label': 'Подпись к снимку',
      onChange: (event) => {
        app.update(() => (photo.caption = event.target.value));
        toast(app, 'Подпись сохранена');
      },
    }),
    h('div', { class: 'pa-tags' }, [
      photo.tags.map((tag) =>
        h('span', { key: tag, class: 'pa-tag' }, [
          tag,
          h(
            'button',
            {
              type: 'button',
              class: 'pa-tag-x',
              'aria-label': `Убрать тег «${tag}»`,
              onClick: () =>
                app.update(() => (photo.tags = photo.tags.filter((item) => item !== tag))),
            },
            icon('x', 12),
          ),
        ]),
      ),
      h(
        'button',
        {
          key: '+',
          type: 'button',
          class: 'pa-tag pa-tag--add',
          onClick: () => openDialog(app, 'tags', { ids: [photo.id], text: '' }),
        },
        [icon('plus', 12), 'Тег'],
      ),
    ]),
  ]);
}

function versions(app, photo, can) {
  const shown = shownVersion(app.state, photo).number;
  const held = holders(app.state, photo.id);
  return h('section', { class: 'side-block' }, [
    h('h2', null, `Версии: ${photo.versions.length}`),
    h(
      'ul',
      { class: 'versions' },
      photo.versions.toReversed().map((version) =>
        h('li', { key: version.number }, [
          h(
            'button',
            {
              type: 'button',
              'aria-pressed': String(version.number === shown),
              onClick: () => app.update((state) => (state.shown = version.number)),
            },
            [
              h('b', null, `Версия ${version.number}`),
              version.number === photo.current ? h('span', { class: 'pa-tag' }, 'текущая') : null,
              h('span', null, `${version.note}. ${version.by}, ${day(version.at)}`),
            ],
          ),
        ]),
      ),
    ),
    held.length
      ? h(
          'p',
          { class: 'note' },
          `Закреплён в подборке: ${held.map(({ name }) => `«${name}»`).join(', ')}`,
        )
      : null,
    can.work
      ? button('Загрузить новую версию', () => addVersion(app, photo), {
          sign: 'upload',
          small: true,
        })
      : null,
  ]);
}

function about(photo, version, can, albums) {
  return h('section', { class: 'side-block' }, [
    h('h2', null, 'Сведения'),
    facts([
      ['Снято', `${moment(photo.shot)}, часовой пояс в файле не указан`],
      ['Загружено', moment(photo.added)],
      ['Автор', photo.author],
      ['Съёмка', photo.folder],
      ['Файл', `${photo.format}, ${photo.width} × ${photo.height}, ${size(version.mb)}`],
      ['Камера', photo.camera],
      ['Подборки', albums.map((album) => album.name).join(', ') || 'Ни в одной'],
      ['Координаты', can.work ? 'В файле нет' : 'Скрыты для наблюдателей'],
      can.originals && ['SHA-256', h('code', { class: 'mono' }, `${version.hash.slice(0, 16)}…`)],
    ]),
  ]);
}

function tools(app, photo, version, can) {
  const single = [{ photo: photo.id, pinned: version.number }];
  return [
    can.originals && photo.preview === 'ready'
      ? segmented(
          'Что показать',
          [
            [false, 'Превью'],
            [true, 'Оригинал 1:1'],
          ],
          app.state.full,
          (value) => app.update((state) => (state.full = value)),
        )
      : null,
    can.work
      ? iconButton('В подборку', 'list-plus', () =>
          openDialog(app, 'to-album', { ids: [photo.id] }),
        )
      : null,
    can.export || can.work
      ? menuButton({
          id: 'photo-menu',
          label: 'Действия со снимком',
          items: [
            can.export && {
              label: 'Выгрузить оригинал',
              sign: 'download',
              run: () => openDialog(app, 'export', { title: photo.name, entries: single }),
            },
            can.work && {
              label: 'Удалить в корзину',
              sign: 'trash',
              danger: true,
              run: () => openDialog(app, 'trash', { ids: [photo.id] }),
            },
          ],
        })
      : null,
  ];
}

export function viewerPage(app, library, photo) {
  const { state } = app;
  const can = rights(state, library.id);
  const version = shownVersion(state, photo);
  passed(state, 'view');
  return {
    title: photo.name,
    back: state.reel?.back ?? `#/library/${library.id}/photos`,
    look: 'is-viewer',
    tools: tools(app, photo, version, can),
    content: [
      stage(app, photo, version),
      h('div', { class: 'viewer-side' }, [
        can.originals
          ? null
          : h('p', { class: 'note is-boxed' }, [
              icon('lock', 14),
              'Вы видите превью. Оригинал и выгрузку выдаёт владелец библиотеки.',
            ]),
        decision(app, photo, can),
        words(app, photo, can),
        versions(app, photo, can),
        about(photo, version, can, members(state, photo.id)),
      ]),
    ],
  };
}

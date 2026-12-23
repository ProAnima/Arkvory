/** The page «Снимки»: search, filters, grid and actions over the selection. */
import { h } from '../shared/dom.js';
import { plural } from '../shared/text.js';
import { button, iconButton, openDialog } from '../shared/overlay.js';
import { emptyState, select } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { alive, decide, filtered, found } from './library.js';
import { grid, HEIGHTS } from './grid.js';
import { rights } from './people.js';
import { SHOTS } from './transfer.js';

const NO_FILTER = { query: '', decision: 'all', author: 'all', tag: 'all', folder: 'all' };

const DECISIONS = [
  ['all', 'Любое решение'],
  ['pick', 'Отобраны'],
  ['reject', 'Отклонены'],
  ['none', 'Ждут решения'],
];

const unique = (values) => [...new Set(values)].sort((a, b) => a.localeCompare(b, 'ru'));
const options = (label, values) => [
  ['all', label],
  ...unique(values).map((value) => [value, value]),
];

function filters(app, all) {
  const { filter } = app.state;
  const set = (name) => (value) =>
    app.update((state) => {
      state.filter[name] = value;
      state.selected.clear();
      passed(state, 'grid');
    });
  return h('div', { class: 'toolbar', role: 'search' }, [
    h('div', { class: 'pa-search' }, [
      h('input', {
        type: 'search',
        id: 'search',
        value: filter.query,
        placeholder: 'Имя, подпись или тег',
        'aria-label': 'Найти снимок по имени, подписи или тегу',
        onInput: (event) => set('query')(event.target.value),
      }),
    ]),
    select('Решение', DECISIONS, filter.decision, set('decision')),
    select(
      'Съёмка',
      options(
        'Все съёмки',
        all.map((p) => p.folder),
      ),
      filter.folder,
      set('folder'),
    ),
    select(
      'Автор',
      options(
        'Все авторы',
        all.map((p) => p.author),
      ),
      filter.author,
      set('author'),
    ),
    select(
      'Тег',
      options(
        'Все теги',
        all.flatMap((p) => p.tags),
      ),
      filter.tag,
      set('tag'),
    ),
    filtered(app.state)
      ? button('Сбросить', () => app.update((state) => (state.filter = { ...NO_FILTER })), {
          look: 'ghost',
          sign: 'funnel-x',
        })
      : null,
  ]);
}

function sizes(app) {
  const { zoom } = app.state;
  const set = (step) => () => app.update((state) => (state.zoom += step));
  return [
    iconButton('Мельче', 'zoom-out', set(-1), { disabled: zoom === 0 }),
    iconButton('Крупнее', 'zoom-in', set(1), { disabled: zoom === HEIGHTS.length - 1 }),
    h(
      'span',
      { class: 'for-keyboard' },
      iconButton('Клавиши', 'keyboard', () => openDialog(app, 'keys')),
    ),
  ];
}

function bulk(app, can) {
  const ids = [...app.state.selected];
  if (!ids.length) return null;
  const mark = (value) => () => app.update((state) => decide(state, ids, value));
  return h(
    'div',
    { key: 'bulk', class: 'bulk', role: 'toolbar', 'aria-label': 'Выбранные снимки' },
    [
      h('b', { role: 'status' }, `Выбрано: ${ids.length}`),
      can.work
        ? [
            button('Отобрать', mark('pick'), { sign: 'check', small: true }),
            button('Отклонить', mark('reject'), { sign: 'x', small: true }),
            button('В подборку', () => openDialog(app, 'to-album', { ids }), {
              sign: 'list-plus',
              small: true,
            }),
            button('Теги', () => openDialog(app, 'tags', { ids, text: '' }), {
              sign: 'tag',
              small: true,
            }),
          ]
        : null,
      can.export
        ? button(
            'Выгрузить',
            () =>
              openDialog(app, 'export', {
                title: `Выбранные ${plural(ids.length, SHOTS)}`,
                entries: ids.map((photo) => ({ photo, pinned: null })),
              }),
            { sign: 'download', small: true },
          )
        : null,
      can.work
        ? button('В корзину', () => openDialog(app, 'trash', { ids }), {
            sign: 'trash',
            small: true,
          })
        : null,
      button('Снять выбор', () => app.update((state) => state.selected.clear()), {
        look: 'ghost',
        small: true,
      }),
    ],
  );
}

function empty(app, can) {
  return emptyState({
    sign: 'image',
    title: 'В библиотеке пока нет снимков',
    text: can.work
      ? 'Выберите папку со съёмкой. Файлы на вашем диске останутся как были.'
      : 'Снимки появятся здесь, когда куратор их импортирует.',
    actions: can.work
      ? [
          button('Импортировать папку', () => openDialog(app, 'import'), {
            look: 'primary',
            sign: 'upload',
          }),
        ]
      : null,
  });
}

export function photosPage(app, library) {
  const { state } = app;
  const can = rights(state, library.id);
  const all = alive(state, library.id);
  const list = found(state, library.id);
  const tools = [
    all.length ? sizes(app) : null,
    can.work && all.length
      ? button('Импорт', () => openDialog(app, 'import'), { look: 'primary', sign: 'upload' })
      : null,
  ];
  if (!all.length) return { title: library.name, tools, content: empty(app, can) };
  const count = filtered(state)
    ? `Найдено снимков: ${list.length} из ${all.length}`
    : plural(all.length, SHOTS);
  return {
    title: library.name,
    tools,
    content: [
      filters(app, all),
      h('p', { class: 'note', role: 'status' }, [
        count,
        can.originals ? null : '. Вам открыты превью, оригиналы не выданы',
      ]),
      list.length
        ? grid(app, library.id, list)
        : emptyState({
            sign: 'search',
            title: 'Ничего не нашлось',
            text: 'Проверьте написание или снимите часть фильтров.',
            actions: [
              button('Сбросить фильтры', () =>
                app.update((next) => (next.filter = { ...NO_FILTER })),
              ),
            ],
          }),
      bulk(app, can),
    ],
  };
}

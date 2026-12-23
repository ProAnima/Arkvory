/** Arkvory Drive, mockup: routes, navigation and the scenario of the presenter. */
import { createApp } from '../shared/app.js';
import { h, icon } from '../shared/dom.js';
import { iconButton, openDialog } from '../shared/overlay.js';
import { deniedState, failedState } from '../shared/parts.js';
import { frame, link } from '../shared/shell.js';
import { peoplePage } from './access.js';
import { initialState } from './data.js';
import { dialogOf } from './dialogs.js';
import { filePage } from './file.js';
import { signOf } from './list.js';
import {
  folderPage,
  markedPage,
  recentPage,
  searchPage,
  transfersPage,
  trashPage,
} from './pages.js';
import { persona } from './people.js';
import { homeOf, nodeOf, rights, roots, trail, trashed, visible } from './tree.js';

const open =
  (...path) =>
  (app) =>
    app.go(...path);

const DEMO = {
  modes: [
    ['normal', 'Обычное'],
    ['empty', 'Пусто'],
    ['error', 'Сбой сервера'],
  ],
  roles: [
    {
      id: 'employee',
      name: 'Ольга, проектный отдел',
      short: 'сотрудник',
      note: 'Редактор в отделе, читатель в «Компании»',
    },
    {
      id: 'owner',
      name: 'Сергей, владелец пространства',
      short: 'владелец',
      note: 'Выдаёт права, видит закрытую папку',
    },
    {
      id: 'reader',
      name: 'Ирина, отдел закупок',
      short: 'читатель',
      note: 'Открывает документы, менять не может',
    },
    {
      id: 'guest',
      name: 'Лев, отдел продаж',
      short: 'отдел продаж',
      note: 'Доступа к отделу нет, пока не выдали',
    },
  ],
  steps: [
    {
      id: 'folder',
      role: 'employee',
      title: 'Открыть общую папку',
      text: 'В «Проектном отделе» откройте «Библиотека, реконструкция».',
      go: open('folder', 'dept'),
    },
    {
      id: 'upload',
      role: 'employee',
      title: 'Загрузить папку',
      text: 'Связь один раз прервётся, один файл не примется. Потом загрузите «Два файла от смежников»: одно имя уже занято.',
      go: open('folder', 'project'),
    },
    {
      id: 'search',
      role: 'employee',
      title: 'Найти документ',
      text: 'Введите «ведом». Закрытая папка «Договоры» в поиск не попадёт.',
      go: open('folder', 'dept'),
    },
    {
      id: 'edit',
      role: 'employee',
      title: 'Открыть и сохранить',
      text: 'Откройте записку, поправьте текст, сохраните: Ctrl+S или кнопка.',
      go: open('file', 'note'),
    },
    {
      id: 'conflict',
      role: 'employee',
      title: 'Двое правят один документ',
      text: 'Поправьте текст, нажмите «Пусть коллега сохранит раньше» и сохраните.',
      go: open('file', 'note'),
    },
    {
      id: 'version',
      role: 'employee',
      title: 'Вернуть прошлую версию',
      text: 'Верните версию 2. Она станет новой, остальные останутся.',
      go: open('file', 'note'),
    },
    {
      id: 'trash',
      role: 'employee',
      title: 'Вернуть из корзины',
      text: 'У «Протокола 14» имя уже занято. Удалите что-нибудь ещё и тоже верните.',
      go: open('trash'),
    },
    {
      id: 'access',
      role: 'owner',
      title: 'Открыть доступ',
      text: 'В меню папки выберите «Кто видит» и откройте её отделу продаж.',
      go: open('folder', 'project'),
    },
    {
      id: 'link',
      role: 'guest',
      title: 'Открыть ссылку чужими глазами',
      text: 'До шага 8 страница не скажет, что это за файл. После него файл откроется.',
      go: open('file', 'note'),
    },
  ],
};

const denied = (app) => ({
  title: 'Нет доступа',
  content: [
    deniedState(app, { ask: 'у того, кто её прислал', home: [] }),
    h(
      'p',
      { class: 'demo-aside' },
      'Имя не показано нарочно: без доступа нельзя узнать даже, есть ли такой файл.',
    ),
  ],
});

/** Spaces and other places: the side navigation of a narrow screen as a page. */
const placesPage = (groups) => ({
  title: 'Файлы',
  content: groups.map((group) =>
    h('section', { key: group.title, class: 'stack' }, [
      h('h2', { class: 'block-title' }, group.title),
      h(
        'ul',
        { class: 'pa-panel places' },
        group.items.map((item) =>
          h(
            'li',
            { key: item.href },
            h('a', { href: item.href }, [icon(item.sign, 18), item.label]),
          ),
        ),
      ),
    ]),
  ),
});

const LISTS = {
  recent: recentPage,
  marked: markedPage,
  transfers: transfersPage,
  trash: trashPage,
};

/** Finds the page of the route. A hidden item and a missing one answer the same way. */
function resolve(app, groups) {
  const { state } = app;
  const [place, id] = state.route.path;
  if (state.mode === 'error')
    return { title: 'Файлы', content: failedState(app, place === 'file' ? 'файл' : 'папку') };
  if (state.query.trim()) return searchPage(app);
  if (place === 'places') return placesPage(groups);
  if (place in LISTS) return LISTS[place](app);
  const node = nodeOf(state, id ?? startOf(state));
  if (!visible(state, node)) return denied(app);
  if (place === 'people') return rights(state, node).manage ? peoplePage(app, node) : denied(app);
  if (node.kind !== 'file') return folderPage(app, node);
  return state.mode === 'empty' ? denied(app) : filePage(app, node);
}

/** After sign-in a person is among the files at once: in the space of the department or in own. */
const startOf = (state) => roots(state).find((node) => node.kind === 'space')?.id ?? homeOf(state);

function navigation(state) {
  const [place, id] = state.route.path;
  const node = nodeOf(state, place === undefined ? startOf(state) : id);
  const shown = node && trail(state, node)[0]?.id;
  const item = (label, sign, ...path) => ({
    label,
    sign,
    href: link(...path),
    current: path.length > 1 ? path[1] === shown : path[0] === place,
  });
  const places = roots(state).map((root) =>
    item(
      root.name,
      root.kind === 'space' ? 'folder-tree' : signOf(root),
      root.kind === 'file' ? 'file' : 'folder',
      root.id,
    ),
  );
  const spaces = places.filter((entry) => entry.sign === 'folder-tree');
  const shared = places.filter((entry) => entry.sign !== 'folder-tree');
  return [
    {
      title: 'Файлы',
      items: [
        item('Мои файлы', 'folder', 'folder', homeOf(state)),
        item('Недавние', 'clock', 'recent'),
        item('Избранное', 'bookmark', 'marked'),
        item('Передачи', 'arrow-down-up', 'transfers'),
        { ...item('Корзина', 'trash', 'trash'), count: trashed(state).length },
      ],
    },
    spaces.length && { title: 'Пространства', items: spaces },
    shared.length && { title: 'Открыли мне', items: shared },
  ].filter(Boolean);
}

function view(app) {
  const { state } = app;
  const groups = navigation(state);
  const [own] = groups;
  const browsing = !['recent', 'marked', 'transfers', 'trash'].includes(state.route.path[0]);
  const page = resolve(app, groups);
  const tools = [
    page.tools,
    h(
      'span',
      { class: 'for-keyboard' },
      iconButton('Клавиши', 'keyboard', () => openDialog(app, 'keys')),
    ),
  ];
  return frame(app, DEMO, {
    name: 'Arkvory Drive',
    caption: 'Файлы',
    who: persona(state),
    groups,
    tabs: [
      { label: 'Файлы', sign: 'folder-open', href: '#/places', current: browsing },
      ...own.items.slice(1),
    ],
    ...page,
    tools,
    dialog: dialogOf(app),
  });
}

const app = createApp({
  root: document.getElementById('app'),
  start: initialState,
  view,
  onRoute: ({ state }) => {
    state.selected.clear();
    state.query = '';
  },
});

document.addEventListener('keydown', (event) => {
  const { state } = app;
  if (state.dialog || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest('input:not([type=checkbox]), textarea, select, .demo-panel')) return;
  if (event.code === 'Slash') document.getElementById('search')?.focus();
  else if (event.key === 'Backspace') document.querySelector('.top-back')?.click();
  else return;
  event.preventDefault();
});

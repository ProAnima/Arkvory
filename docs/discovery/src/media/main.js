/** Arkvory Media, mockup: routes, navigation and the scenario of the presenter. */
import { createApp } from '../shared/app.js';
import { frame } from '../shared/shell.js';
import { deniedState, failedState } from '../shared/parts.js';
import { albumPage, albumsPage } from './albums.js';
import { initialState } from './data.js';
import { dialogOf } from './dialogs.js';
import { albumsOf, photoOf, trashed } from './library.js';
import { persona, rights, visibleLibraries } from './people.js';
import { photosPage } from './photos.js';
import { accessPage, homePage, transfersPage, trashPage } from './places.js';
import { viewerKeys, viewerPage } from './viewer.js';

/** The library of the scenario: the newest one with photos, so a skipped import breaks nothing. */
const latest = ({ state }) =>
  state.libraries.findLast(({ id }) => state.photos.some((photo) => photo.library === id)).id;
const open =
  (...path) =>
  (app) =>
    app.go('library', latest(app), ...path);

const DEMO = {
  modes: [
    ['normal', 'Обычное'],
    ['empty', 'Пусто'],
    ['error', 'Сбой сервера'],
  ],
  roles: [
    {
      id: 'owner',
      name: 'Нина, владелец',
      short: 'владелец',
      note: 'Создаёт библиотеки и выдаёт права',
    },
    {
      id: 'curator',
      name: 'Вера, куратор',
      short: 'куратор',
      note: 'Импортирует, отбирает, выгружает',
    },
    {
      id: 'viewer',
      name: 'Олег, отдел рекламы',
      short: 'наблюдатель',
      note: 'Видит превью, оригиналов нет',
    },
    {
      id: 'guest',
      name: 'Лев, отдел продаж',
      short: 'отдел продаж',
      note: 'Доступа нет, пока его не выдали',
    },
  ],
  steps: [
    {
      id: 'library',
      role: 'owner',
      title: 'Создать библиотеку',
      text: 'Кнопка «Создать библиотеку», например «Осенний каталог».',
      go: (app) => app.go(),
    },
    {
      id: 'import',
      role: 'curator',
      title: 'Импортировать съёмку',
      text: 'Связь один раз прервётся, один файл не примется. Продолжите и повторите.',
      go: (app) => app.go('library', app.state.libraries.at(-1).id, 'photos'),
    },
    {
      id: 'grid',
      role: 'curator',
      title: 'Найти нужное',
      text: 'Поиск и фильтры над сеткой, стрелки ходят по снимкам.',
      go: open('photos'),
    },
    {
      id: 'view',
      role: 'curator',
      title: 'Открыть снимок',
      text: 'Стрелки листают. Оригинал 1:1 покажет смаз второго кадра, в сетке он почти не виден.',
      go: open('photos'),
    },
    {
      id: 'pick',
      role: 'curator',
      title: 'Отобрать',
      text: 'P отбирает, X отклоняет, следующий снимок открывается сам.',
      go: open('photos'),
    },
    {
      id: 'album',
      role: 'curator',
      title: 'Собрать подборку',
      text: 'Выберите снимки пробелом, нажмите A. Внутри закрепите версию.',
      go: open('photos'),
    },
    {
      id: 'export',
      role: 'curator',
      title: 'Выгрузить оригиналы',
      text: 'Из подборки. Вместе с файлами уйдёт опись.',
      go: open('albums'),
    },
    {
      id: 'restore',
      role: 'curator',
      title: 'Вернуть удалённое',
      text: 'Удалите снимок клавишей Delete и верните из корзины.',
      go: open('trash'),
    },
    {
      id: 'access',
      role: 'owner',
      title: 'Выдать доступ',
      text: 'Откройте библиотеку отделу продаж: только превью.',
      go: open('access'),
    },
    {
      id: 'check',
      role: 'guest',
      title: 'Проверить чужими глазами',
      text: 'Отдел продаж видит снимки, но не оригиналы.',
      go: open('photos'),
    },
  ],
};

const FAILED = {
  photos: 'снимки',
  albums: 'подборки',
  transfers: 'передачи',
  trash: 'корзину',
  access: 'список доступа',
};

function denied(app) {
  return {
    title: 'Нет доступа',
    content: deniedState(app, { ask: 'у владельца библиотеки', home: [] }),
  };
}

/** Finds the page of the route. A hidden library and a missing one answer the same way. */
function resolve(app, library) {
  const { state } = app;
  const [place, , section = 'photos', item] = state.route.path;
  if (state.mode === 'error')
    return {
      title: library?.name ?? 'Библиотеки',
      content: failedState(app, library ? FAILED[section] : 'библиотеки'),
    };
  if (!place) return homePage(app);
  if (!library) return denied(app);
  const can = rights(state, library.id);
  if (state.role === 'guest') state.passed.add('check');
  if (section === 'photos') {
    const photo = item && photoOf(state, item);
    if (!item) return photosPage(app, library);
    return photo && !photo.trash && photo.library === library.id && state.mode !== 'empty'
      ? viewerPage(app, library, photo)
      : denied(app);
  }
  if (section === 'albums') {
    const album = item && albumsOf(state, library.id).find((entry) => entry.id === item);
    if (!item) return albumsPage(app, library);
    return album ? albumPage(app, library, album) : denied(app);
  }
  if (section === 'transfers' && can.work) return transfersPage(app, library);
  if (section === 'trash' && can.work) return trashPage(app, library);
  if (section === 'access' && can.manage) return accessPage(app, library);
  return denied(app);
}

function sections(state, library) {
  if (!library) return [];
  const can = rights(state, library.id);
  const now = state.route.path[2] ?? 'photos';
  const item = (id, label, sign, rest) => ({
    label,
    sign,
    href: `#/library/${library.id}/${id}`,
    current: now === id,
    ...rest,
  });
  return [
    item('photos', 'Снимки', 'image'),
    item('albums', 'Подборки', 'layers'),
    can.work && item('transfers', 'Импорт и выгрузка', 'arrow-down-up', { short: 'Передачи' }),
    can.work && item('trash', 'Корзина', 'trash', { count: trashed(state, library.id).length }),
    can.manage && item('access', 'Доступ', 'key-round'),
  ];
}

function view(app) {
  const { state } = app;
  const libraries = visibleLibraries(state);
  const [place, id] = state.route.path;
  const library = place === 'library' ? libraries.find((item) => item.id === id) : undefined;
  const pages = sections(state, library);
  const home = { label: 'Библиотеки', sign: 'folder-open', href: '#/', current: !library };
  const list = libraries.map((item) => ({
    label: item.name,
    sign: 'folder',
    href: `#/library/${item.id}/photos`,
    current: false,
  }));
  return frame(app, DEMO, {
    name: 'Arkvory Media',
    caption: 'Медиатека',
    who: persona(state),
    groups: [
      { title: 'Медиатека', items: [{ ...home, current: !library && !place }, ...list] },
      library && { title: library.name, items: pages },
    ].filter(Boolean),
    tabs: [home, ...pages],
    ...resolve(app, library),
    dialog: dialogOf(app, library),
  });
}

const app = createApp({
  root: document.getElementById('app'),
  start: initialState,
  view,
  onRoute: ({ state }) => state.selected.clear(),
});

document.addEventListener('keydown', (event) => {
  const [place, id, section, item] = app.state.route.path;
  const { state } = app;
  if (place !== 'library' || state.dialog || state.mode !== 'normal') return;
  if (section === 'photos' && item && photoOf(state, item) && rights(state, id).see)
    viewerKeys(app, photoOf(state, item), rights(state, id), event);
  else if (event.code === 'Slash' && !event.target.closest('input, textarea, select')) {
    event.preventDefault();
    document.getElementById('search')?.focus();
  }
});

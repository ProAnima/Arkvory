/** Pages with lists: a folder, search, recent, favourites, transfers and trash. */
import { h, icon } from '../shared/dom.js';
import { counts, jobCard } from '../shared/jobs.js';
import { button, menuButton, openDialog, toast } from '../shared/overlay.js';
import { emptyState } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { day, daysLater, moment } from '../shared/text.js';
import { link } from '../shared/shell.js';
import { actions, list, markButton, signOf } from './list.js';
import { ROLES } from './people.js';
import { resume } from './upload.js';
import {
  audience,
  canArrange,
  children,
  nodeOf,
  ownerOf,
  pathOf,
  rights,
  search,
  taken,
  trail,
  trashed,
  visible,
} from './tree.js';

export const KEEP_DAYS = 30;

function crumbs(state, node) {
  const steps = trail(state, node).slice(0, -1);
  if (!steps.length) return null;
  return h('nav', { class: 'crumbs', 'aria-label': 'Путь' }, [
    steps.map((step) => [
      h('a', { key: step.id, href: link('folder', step.id) }, step.name),
      h('span', { 'aria-hidden': 'true' }, '/'),
    ]),
    h('span', { 'aria-current': 'page' }, node.name),
  ]);
}

/** Search goes over every place the person may open, so it is the same on every page. */
export function searchBar(app) {
  return h('div', { class: 'toolbar', role: 'search' }, [
    h('div', { class: 'pa-search' }, [
      h('input', {
        type: 'search',
        id: 'search',
        value: app.state.query,
        placeholder: 'Найти по имени',
        'aria-label': 'Найти файл или папку по имени',
        onInput: (event) =>
          app.update((state) => {
            state.query = event.target.value;
            state.selected.clear();
            if (state.query.trim()) passed(state, 'search');
          }),
      }),
    ]),
  ]);
}

function bulk(app) {
  const { state } = app;
  const ids = [...state.selected];
  if (!ids.length) return null;
  const arrange = ids.every((id) => canArrange(state, nodeOf(state, id)));
  return h(
    'div',
    { key: 'bulk', class: 'bulk', role: 'toolbar', 'aria-label': 'Выбранные файлы и папки' },
    [
      h('b', { role: 'status' }, `Выбрано: ${ids.length}`),
      button(
        'Скачать',
        () => toast(app, 'Это макет', 'Файлы не скачиваются, в продукте начнётся загрузка'),
        { sign: 'download', small: true },
      ),
      arrange
        ? [
            button('Переместить', () => openDialog(app, 'move', { ids }), {
              sign: 'folder-input',
              small: true,
            }),
            button('В корзину', () => openDialog(app, 'trash', { ids }), {
              sign: 'trash',
              small: true,
            }),
          ]
        : null,
      button('Снять выбор', () => app.update((next) => next.selected.clear()), {
        look: 'ghost',
        small: true,
      }),
    ],
  );
}

export function searchPage(app) {
  const { state } = app;
  const found = search(state);
  const words = state.query.trim();
  return {
    title: 'Поиск',
    content: [
      searchBar(app),
      h(
        'p',
        { class: 'note', role: 'status' },
        `По запросу «${words}» нашлось: ${found.length}. Показаны только те файлы, которые вам открыты.`,
      ),
      found.length
        ? list(app, found, { label: 'Найденное', places: true })
        : emptyState({
            sign: 'search',
            title: 'Ничего не нашлось',
            text: 'Проверьте написание или поищите по части имени.',
            actions: [button('Сбросить поиск', () => app.update((next) => (next.query = '')))],
          }),
      h(
        'p',
        { class: 'demo-aside' },
        'Первая версия ищет по имени. Поиск по тексту документов отложен: спросите, хватает ли имени.',
      ),
      bulk(app),
    ],
  };
}

function folderTools(app, folder, can) {
  const inner = folder.kind === 'folder';
  return [
    inner ? h('span', { class: 'wide-only' }, markButton(app, folder)) : null,
    can.manage && !inner && !folder.personal
      ? button('Участники', () => app.go('people', folder.id), { sign: 'user' })
      : null,
    can.edit
      ? h(
          'span',
          { class: 'wide-only' },
          button(
            'Создать папку',
            () => openDialog(app, 'folder', { parent: folder.id, name: '' }),
            {
              sign: 'folder-plus',
            },
          ),
        )
      : null,
    can.edit
      ? button('Загрузить', () => openDialog(app, 'upload', { parent: folder.id }), {
          look: 'primary',
          sign: 'upload',
        })
      : null,
    !folder.personal || can.edit
      ? h(
          'span',
          { class: folder.personal ? 'narrow-only' : 'as-is' },
          menuButton({
            id: 'folder-menu',
            label: 'Действия с папкой',
            items: [
              can.edit && {
                label: 'Создать папку',
                sign: 'folder-plus',
                narrow: true,
                run: () => openDialog(app, 'folder', { parent: folder.id, name: '' }),
              },
              ...(folder.personal ? [] : actions(app, folder)),
            ],
          }),
        )
      : null,
  ];
}

/** One line under the title: whose folder it is and what this person may do here. */
function standing(state, folder, can) {
  if (folder.personal) return 'Файлы видите только вы, пока не поделитесь папкой или файлом.';
  const role = can.manage ? 'owner' : can.edit ? 'editor' : 'reader';
  const people = audience(state, folder).map((grant) => grant.who);
  const closed = folder.closed ? ' Папка закрыта: права пространства на неё не действуют.' : '';
  const who = can.edit ? `Видят: ${people.join(', ')}` : `Владелец: ${ownerOf(state, folder)}`;
  return `Вы ${ROLES[role].name.toLowerCase()}. ${who}.${closed}`;
}

export function folderPage(app, folder) {
  const { state } = app;
  const can = rights(state, folder);
  const nodes = children(state, folder.id);
  if (folder.id === 'project') passed(state, 'folder');
  return {
    title: folder.name,
    back: folder.parent && trail(state, folder).length > 1 ? link('folder', folder.parent) : null,
    tools: folderTools(app, folder, can),
    content: [
      searchBar(app),
      crumbs(state, folder),
      h('p', { class: 'note' }, standing(state, folder, can)),
      nodes.length
        ? list(app, nodes, { label: folder.name })
        : emptyState({
            sign: 'folder-open',
            title: folder.personal ? 'Личных файлов пока нет' : 'В папке пусто',
            text: can.edit
              ? 'Загрузите файлы или целую папку. На вашем компьютере они останутся как были.'
              : 'Файлы появятся здесь, когда их загрузят редакторы.',
            actions: can.edit
              ? [
                  button('Загрузить', () => openDialog(app, 'upload', { parent: folder.id }), {
                    look: 'primary',
                    sign: 'upload',
                  }),
                ]
              : null,
          }),
      bulk(app),
    ],
  };
}

const known = (state, ids) =>
  state.mode === 'empty'
    ? []
    : [...ids].map((id) => nodeOf(state, id)).filter((node) => node && visible(state, node));

export function recentPage(app) {
  const nodes = known(app.state, app.state.recent[app.state.role]);
  return {
    title: 'Недавние',
    content: [
      searchBar(app),
      nodes.length
        ? list(app, nodes, { label: 'Недавние', places: true })
        : emptyState({
            sign: 'clock',
            title: 'Недавних файлов нет',
            text: 'Здесь появятся документы, которые вы открывали.',
          }),
      bulk(app),
    ],
  };
}

export function markedPage(app) {
  const nodes = known(app.state, app.state.marked[app.state.role]);
  return {
    title: 'Избранное',
    content: [
      searchBar(app),
      nodes.length
        ? list(app, nodes, { label: 'Избранное', places: true })
        : emptyState({
            sign: 'bookmark',
            title: 'В избранном пусто',
            text: 'Отметьте папку или файл закладкой, чтобы не искать их каждый раз.',
          }),
      bulk(app),
    ],
  };
}

function jobText(job, { total, done, failed }) {
  if (job.state === 'stopped')
    return `Связь прервалась. Принято ${done} из ${total}, эти файлы уже в папке`;
  return failed
    ? `Принято ${done} из ${total}, не принято ${failed}`
    : `Принято ${done} из ${total}`;
}

function jobActions(app, job, { failed }) {
  const act = (label, sign, look, run) => [button(label, run, { small: true, look, sign })];
  if (job.state === 'stopped') return act('Продолжить', 'play', 'primary', () => resume(app, job));
  if (failed) return act('Повторить непринятые', 'refresh-cw', 'primary', () => resume(app, job));
  if (job.state === 'done')
    return act('Открыть папку', 'folder-open', 'secondary', () => app.go('folder', job.target));
  return [];
}

export function transfersPage(app) {
  const { state } = app;
  const jobs = state.mode === 'empty' ? [] : state.jobs.filter((job) => job.owner === state.role);
  return {
    title: 'Передачи',
    content: jobs.length
      ? h(
          'ul',
          { class: 'jobs' },
          jobs.map((job) => {
            const tally = counts(job);
            return jobCard(job, {
              sign: 'upload',
              title: `Загрузка в «${job.place}»: ${job.title}`,
              text: jobText(job, tally),
              actions: jobActions(app, job, tally),
            });
          }),
        )
      : emptyState({
          sign: 'arrow-down-up',
          title: 'Передач ещё не было',
          text: 'Здесь видно каждый файл: принят, пропущен или требует повтора.',
        }),
  };
}

/** Brings an item back, or asks when its name is taken by now. */
function restore(app, node) {
  if (taken(app.state, node.parent, node.name)) {
    openDialog(app, 'restore', { id: node.id, way: 'rename' });
    return;
  }
  app.update((state) => {
    node.trash = null;
    passed(state, 'trash');
  });
  toast(app, `«${node.name}» снова в папке`, 'Версии и доступ сохранились', {
    label: 'Показать',
    run: () => app.go('folder', node.parent),
  });
}

export function trashPage(app) {
  const { state } = app;
  const nodes = trashed(state);
  return {
    title: 'Корзина',
    content: nodes.length
      ? [
          h(
            'p',
            { class: 'note' },
            `Удалённое хранится ${KEEP_DAYS} дней и занимает место, пока не стёрто. Срок задаёт владелец пространства.`,
          ),
          h(
            'ul',
            { class: 'trash' },
            nodes.map((node) =>
              h('li', { key: node.id, class: 'pa-panel' }, [
                h('span', { class: 'sign' }, icon(signOf(node), 20)),
                h('div', { class: 'grow' }, [
                  h('b', null, node.name),
                  h('p', { class: 'note' }, `Было в: ${pathOf(state, node)}`),
                  h(
                    'p',
                    { class: 'note' },
                    `Кто удалил: ${node.trash.by}, ${moment(node.trash.at)}. Сотрётся ${day(daysLater(node.trash.at, KEEP_DAYS))}`,
                  ),
                ]),
                button('Вернуть', () => restore(app, node), { sign: 'undo-2' }),
              ]),
            ),
          ),
        ]
      : emptyState({
          sign: 'trash',
          title: 'Корзина пуста',
          text: `Удалённое можно вернуть в течение ${KEEP_DAYS} дней.`,
        }),
  };
}

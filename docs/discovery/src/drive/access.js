/** Who sees a file, a folder or a space, through what, and how the owner changes it. */
import { h, icon } from '../shared/dom.js';
import { button, cancel, dialogFrame, iconButton, openDialog, toast } from '../shared/overlay.js';
import { badge, choice, select } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { day, size } from '../shared/text.js';
import { link } from '../shared/shell.js';
import { copyLink } from './list.js';
import { DIRECTORY, persona, ROLES } from './people.js';
import { access, audience, nodeOf, ownerOf, rights, visible } from './tree.js';

const NAMES = { space: 'пространство', folder: 'папку', file: 'файл' };

function source(node, grant) {
  if (grant.from.id === node.id) return `Выдано на ${NAMES[node.kind]}`;
  return `Через «${grant.from.name}»`;
}

function drop(app, node, grant) {
  app.update(() => {
    node.grants = node.grants.filter((item) => item.who !== grant.who);
  });
  toast(app, `Доступ закрыт: ${grant.who}`, 'Открытые вкладки тоже перестанут показывать файлы');
}

function grantRow(app, node, grant, manage) {
  const own = grant.from.id === node.id && grant.role !== 'owner';
  const self = grant.who === persona(app.state).name;
  return h('li', { key: grant.who, class: 'access-row' }, [
    h(
      'span',
      { class: 'person', 'aria-hidden': 'true' },
      icon(grant.kind === 'Сотрудник' ? 'user' : 'boxes', 14),
    ),
    h('div', null, [
      h('b', null, self ? `${grant.who}, это вы` : grant.who),
      h('p', { class: 'note' }, grant.kind),
    ]),
    h('div', { class: 'access-role' }, [
      h('b', null, ROLES[grant.role].name),
      h('p', { class: 'note' }, source(node, grant)),
    ]),
    manage && own
      ? h('div', { class: 'row' }, [
          iconButton(`Закрыть доступ: ${grant.who}`, 'x', () => drop(app, node, grant)),
        ])
      : null,
  ]);
}

const grantList = (app, node, manage) =>
  h(
    'ul',
    { class: 'pa-panel access' },
    audience(app.state, node).map((grant) => grantRow(app, node, grant, manage)),
  );

function give(app, node, { who, role }) {
  const { kind } = DIRECTORY.find((item) => item.who === who);
  app.update((state) => {
    node.grants = [...node.grants.filter((grant) => grant.who !== who), { who, kind, role }];
    state.dialog.who = '';
    if (who === 'Отдел продаж') passed(state, 'access');
  });
  toast(app, `Доступ открыт: ${who}`, `${ROLES[role].name}, «${node.name}»`);
}

/** Those who may be added: not listed yet or listed with a weaker role from above. */
function giveForm(app, node) {
  const { who = '', role = 'reader' } = app.state.dialog;
  const listed = access(app.state, node).map((grant) => grant.who);
  const free = DIRECTORY.filter((item) => !listed.includes(item.who));
  const set = (name) => (value) => app.update((state) => (state.dialog[name] = value));
  return h('div', { class: 'give' }, [
    select(
      'Кому открыть доступ',
      [['', 'Кому'], ...free.map((item) => [item.who, `${item.who}. ${item.kind}`])],
      who,
      set('who'),
    ),
    select(
      'Роль',
      ['reader', 'editor'].map((id) => [id, ROLES[id].name]),
      role,
      set('role'),
    ),
    button('Открыть доступ', () => give(app, node, { who, role }), {
      look: 'primary',
      disabled: !who,
    }),
    h('p', { class: 'note' }, `${ROLES[role].name}: ${ROLES[role].text.toLowerCase()}.`),
  ]);
}

function sealing(app, node) {
  return choice('checkbox', {
    label: 'Закрытая папка',
    note: 'Права пространства на неё не действуют. Кому доступ не выдан здесь, тот не увидит даже названия',
    checked: node.closed,
    onChange: () => app.update(() => (node.closed = !node.closed)),
  });
}

export function accessDialog(app) {
  const { state } = app;
  const node = nodeOf(state, state.dialog.id);
  const { manage } = rights(state, node);
  return dialogFrame(app, {
    title: `Кто видит «${node.name}»`,
    look: 'is-access',
    body: [
      grantList(app, node, manage),
      manage
        ? giveForm(app, node)
        : h(
            'p',
            { class: 'note' },
            `Открыть доступ другим может владелец: ${ownerOf(state, node)}.`,
          ),
      manage && node.kind === 'folder' ? sealing(app, node) : null,
      h('div', { class: 'link-row' }, [
        h('code', { class: 'mono' }, `https://files.example/${node.id}`),
        button('Скопировать ссылку', () => copyLink(app, node), { small: true, sign: 'link' }),
      ]),
      h('p', { class: 'note' }, 'Ссылка открывается только у тех, кто в этом списке.'),
      h(
        'p',
        { class: 'demo-aside' },
        'Ссылок для людей не из компании в первой версии нет. Спросите, как часто они нужны.',
      ),
    ],
    actions: [cancel(app, 'Готово')],
  });
}

const USAGE = [
  ['Файлы', 412_000],
  ['Прошлые версии', 86_000],
  ['Корзина', 16_000],
];
const LIMIT = 800_000;

function usage() {
  return h('section', { class: 'stack' }, [
    h('h2', { class: 'block-title' }, 'Место'),
    h('div', { class: 'pa-panel usage' }, [
      h('p', null, 'Занято 514 ГБ из 800 ГБ. Прошлые версии и корзина тоже занимают место.'),
      h(
        'div',
        { class: 'usage-bar', 'aria-hidden': 'true' },
        USAGE.map(([name, mb], index) =>
          h('i', { key: name, 'data-part': index, style: `--share: ${mb / LIMIT}` }),
        ),
      ),
      h(
        'dl',
        null,
        USAGE.map(([name, mb], index) =>
          h('div', { key: name, 'data-part': index }, [
            h('dt', null, name),
            h('dd', null, size(mb)),
          ]),
        ),
      ),
    ]),
  ]);
}

/** Folders whose list of people differs from the one of the space. */
function exceptions(app, space) {
  const { state } = app;
  const own = state.nodes.filter(
    (node) =>
      node.id !== space.id &&
      (node.closed || node.grants.length) &&
      visible(state, node) &&
      access(state, node).some((grant) => grant.from.id === space.id),
  );
  return h('section', { class: 'stack' }, [
    h('h2', { class: 'block-title' }, 'Папки и файлы с отдельным доступом'),
    own.length
      ? h(
          'ul',
          { class: 'pa-panel access' },
          own.map((node) =>
            h('li', { key: node.id, class: 'access-row' }, [
              h(
                'span',
                { class: 'person', 'aria-hidden': 'true' },
                icon(node.kind === 'file' ? 'file' : 'folder', 14),
              ),
              h('div', null, [
                h(
                  'a',
                  { href: link(node.kind === 'file' ? 'file' : 'folder', node.id) },
                  node.name,
                ),
                h('p', { class: 'note' }, `Доступ выдан: ${access(state, node).length}`),
              ]),
              h(
                'div',
                { class: 'access-role' },
                badge(node.closed ? 'warn' : 'info', node.closed ? 'Закрытая' : 'Дополнено'),
              ),
              h('div', { class: 'row' }, [
                iconButton(`Кто видит «${node.name}»`, 'pencil', () =>
                  openDialog(app, 'access', { id: node.id }),
                ),
              ]),
            ]),
          ),
        )
      : h('p', { class: 'note' }, 'Таких нет: везде действуют права пространства.'),
  ]);
}

export function peoplePage(app, space) {
  return {
    title: 'Участники и доступ',
    back: link('folder', space.id),
    tools: [
      button('Открыть доступ', () => openDialog(app, 'access', { id: space.id }), {
        look: 'primary',
        sign: 'plus',
      }),
    ],
    content: [
      h(
        'p',
        { class: 'note' },
        `Права пространства «${space.name}» действуют во всех его папках, кроме закрытых.`,
      ),
      grantList(app, space, true),
      exceptions(app, space),
      usage(),
      h('section', { class: 'stack' }, [
        h('h2', { class: 'block-title' }, 'Что изменил администратор'),
        h('div', { class: 'pa-panel access' }, [
          h('div', { class: 'access-row is-event' }, [
            h('span', { class: 'person', 'aria-hidden': 'true' }, icon('bell', 14)),
            h('div', null, [
              h('b', null, 'Новый участник группы «Отдел закупок»: Ирина Соколова'),
              h('p', { class: 'note' }, `Администратор сервера, ${day('2026-12-21T12:10')}, 12:10`),
            ]),
          ]),
        ]),
        h(
          'p',
          { class: 'note' },
          'Администратор ведёт группы и пароли, но файлы через Arkvory не открывает. О каждом изменении состава группы вы узнаёте здесь, скрыть запись он не может.',
        ),
      ]),
    ],
  };
}

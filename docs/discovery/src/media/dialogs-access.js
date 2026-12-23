/** Dialogs of the access page and the list of keys. */
import { h } from '../shared/dom.js';
import { button, cancel, closeDialog, dialogFrame, edit, toast } from '../shared/overlay.js';
import { choice, field, select } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { candidates, DIRECTORY, ROLES } from './people.js';

export function grantDialog(app, library) {
  const { who, role, originals, export: out, editing } = app.state.dialog;
  const save = () => {
    app.update((state) => {
      const { kind } = DIRECTORY.find((item) => item.who === who);
      const rest = state.grants.filter((item) => item.library !== library.id || item.who !== who);
      const curator = role === 'curator';
      state.grants = [
        ...rest,
        {
          library: library.id,
          who,
          kind,
          role,
          originals: curator && originals,
          export: curator && originals && out,
        },
      ];
      passed(state, 'access');
    });
    closeDialog(app);
    toast(app, `Доступ для «${who}» сохранён`, ROLES[role].name);
  };
  const flag = (name, label, note, checked, disabled) =>
    choice('checkbox', {
      label,
      note,
      checked,
      disabled,
      onChange: () => edit(app, (dialog) => (dialog[name] = !dialog[name])),
    });
  return dialogFrame(app, {
    title: editing ? `Доступ: ${who}` : `Выдать доступ к «${library.name}»`,
    body: [
      editing
        ? null
        : field(
            'Кому',
            select(
              'Кому',
              candidates(app.state, library).map((item) => [item.who, `${item.who}. ${item.kind}`]),
              who,
              (value) => edit(app, (dialog) => (dialog.who = value)),
            ),
          ),
      h(
        'div',
        { class: 'stack', role: 'radiogroup', 'aria-label': 'Роль' },
        ['viewer', 'curator'].map((id) =>
          choice('radio', {
            name: 'role',
            label: ROLES[id].name,
            note: ROLES[id].text,
            checked: id === role,
            onChange: () => edit(app, (dialog) => (dialog.role = id)),
          }),
        ),
      ),
      role === 'curator'
        ? h('div', { class: 'stack is-indented' }, [
            flag('originals', 'Открывать оригиналы', null, originals),
            flag(
              'export',
              'Выгружать оригиналы',
              'Только вместе с правом открывать',
              originals && out,
              !originals,
            ),
          ])
        : null,
    ],
    actions: [
      cancel(app),
      button(editing ? 'Сохранить доступ' : 'Выдать доступ', save, { look: 'primary' }),
    ],
  });
}

export function revokeDialog(app) {
  const { grant } = app.state.dialog;
  const revoke = () => {
    app.update((state) => (state.grants = state.grants.filter((item) => item !== grant)));
    closeDialog(app);
    toast(app, `Доступ для «${grant.who}» закрыт`);
  };
  return dialogFrame(app, {
    title: `Закрыть доступ для «${grant.who}»?`,
    body: h(
      'p',
      null,
      'Библиотека пропадёт сразу, в том числе в открытых вкладках. То, что уже скачано, вернуть нельзя.',
    ),
    actions: [cancel(app), button('Закрыть доступ', revoke, { look: 'danger' })],
  });
}

const KEYS = [
  ['← → ↑ ↓', 'Идти по снимкам'],
  ['Enter', 'Открыть снимок'],
  ['Пробел', 'Выбрать, со стрелками и Shift несколько'],
  ['P', 'Отобрать'],
  ['X', 'Отклонить'],
  ['U', 'Снять решение'],
  ['A', 'Добавить в подборку'],
  ['Z', 'Оригинал 1:1 в открытом снимке'],
  ['Delete', 'Удалить в корзину'],
  ['Esc', 'Снять выбор или вернуться к сетке'],
];

export const keysDialog = (app) =>
  dialogFrame(app, {
    title: 'Клавиши',
    body: [
      h(
        'dl',
        { class: 'keys' },
        KEYS.map(([key, text]) =>
          h('div', { key }, [
            h('dt', null, h('kbd', { class: 'pa-kbd' }, key)),
            h('dd', null, text),
          ]),
        ),
      ),
      h('p', null, 'Буквы работают в любой раскладке.'),
    ],
    actions: [cancel(app, 'Закрыть')],
  });

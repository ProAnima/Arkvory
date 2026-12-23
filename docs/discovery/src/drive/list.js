/** The list of a folder: a table that works from the keyboard like a file manager. */
import { h, icon } from '../shared/dom.js';
import { keepCursor } from '../shared/parts.js';
import { link } from '../shared/shell.js';
import { brief, moment, size } from '../shared/text.js';
import { iconButton, menuButton, openDialog, toast } from '../shared/overlay.js';
import { canArrange, changed, current, pathOf } from './tree.js';

const SIGNS = {
  text: 'file-text',
  sheet: 'columns-3',
  drawing: 'square-pen',
  page: 'file',
};
export const signOf = (node) =>
  node.kind === 'file' ? SIGNS[node.type] : node.closed ? 'folder-check' : 'folder';

export const openNode = (app, node) => app.go(node.kind === 'file' ? 'file' : 'folder', node.id);

export function copyLink(app, node) {
  app.update((state) => (state.link = node.id));
  toast(app, 'Ссылка скопирована', 'Откроется только у тех, кому открыт доступ');
}

export function toggleMark(app, node) {
  app.update((state) => {
    const marked = state.marked[state.role];
    if (!marked.delete(node.id)) marked.add(node.id);
  });
}

/** Actions with one item: the same list in a row, in a folder and on the page of a file. */
export function actions(app, node) {
  const arrange = canArrange(app.state, node);
  const marked = app.state.marked[app.state.role].has(node.id);
  return [
    { label: 'Кто видит', sign: 'user', run: () => openDialog(app, 'access', { id: node.id }) },
    { label: 'Скопировать ссылку', sign: 'link', run: () => copyLink(app, node) },
    {
      label: marked ? 'Убрать из избранного' : 'В избранное',
      sign: 'bookmark',
      run: () => toggleMark(app, node),
    },
    arrange && {
      label: 'Переименовать',
      sign: 'pencil',
      run: () => openDialog(app, 'rename', { id: node.id, name: node.name }),
    },
    arrange && {
      label: 'Переместить',
      sign: 'folder-input',
      run: () => openDialog(app, 'move', { ids: [node.id] }),
    },
    arrange && {
      label: 'Удалить в корзину',
      sign: 'trash',
      danger: true,
      run: () => openDialog(app, 'trash', { ids: [node.id] }),
    },
  ];
}

function toggle(state, id) {
  if (!state.selected.delete(id)) state.selected.add(id);
}

function keys(app, nodes) {
  return (event) => {
    const rows = [...event.currentTarget.querySelectorAll('[data-id]')];
    const at = rows.indexOf(document.activeElement);
    if (at < 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    const node = nodes[at];
    const { state } = app;
    const arrange = canArrange(state, node);
    const targets = state.selected.size ? [...state.selected] : [node.id];
    const step = { ArrowDown: 1, ArrowUp: -1, Home: -rows.length, End: rows.length }[event.key];
    if (step) {
      const next = Math.min(rows.length - 1, Math.max(0, at + step));
      app.update(() => {
        state.cursor = nodes[next].id;
        if (event.shiftKey) state.selected.add(node.id).add(nodes[next].id);
      });
      rows[next].focus();
    } else if (event.key === 'Enter') openNode(app, node);
    else if (event.key === ' ') app.update(() => toggle(state, node.id));
    else if (event.key === 'Escape' && state.selected.size)
      app.update(() => state.selected.clear());
    else if (event.key === 'F2' && arrange)
      openDialog(app, 'rename', { id: node.id, name: node.name });
    else if (event.key === 'Delete' && arrange) openDialog(app, 'trash', { ids: targets });
    else return;
    event.preventDefault();
  };
}

function nameCell(app, node, places) {
  const { state } = app;
  const lines = [brief(changed(node).at), node.versions ? size(current(node).mb) : null];
  return h('div', { class: 'name' }, [
    h('span', { class: `sign is-${node.type ?? 'folder'}` }, icon(signOf(node), 18)),
    h('div', null, [
      h(
        'a',
        { href: link(node.kind === 'file' ? 'file' : 'folder', node.id), tabindex: '-1' },
        node.name,
      ),
      state.marked[state.role].has(node.id)
        ? h('span', { class: 'marked' }, [
            icon('bookmark', 12),
            h('span', { class: 'sr-only' }, ', в избранном'),
          ])
        : null,
      node.closed ? h('span', { class: 'pa-tag' }, 'Закрытая') : null,
      h('p', { class: 'under' }, places ? pathOf(state, node) : lines.filter(Boolean).join(', ')),
    ]),
  ]);
}

function row(app, node, places) {
  const { state } = app;
  const { at, by } = changed(node);
  const selected = state.selected.has(node.id);
  return h(
    'tr',
    {
      key: node.id,
      'data-id': node.id,
      tabindex: node.id === state.cursor ? '0' : '-1',
      'aria-selected': String(selected),
      onClick: (event) => {
        if (event.target.closest('a, button, input, [popover]')) return;
        app.update((next) => {
          toggle(next, node.id);
          next.cursor = node.id;
        });
        event.currentTarget.focus();
      },
    },
    [
      h('td', { class: 'cell-pick' }, [
        h('input', {
          type: 'checkbox',
          class: 'pa-check',
          tabindex: '-1',
          'aria-label': `Выбрать «${node.name}»`,
          checked: selected,
          onChange: () => app.update((next) => toggle(next, node.id)),
        }),
      ]),
      h('td', { class: 'cell-name' }, nameCell(app, node, places)),
      h('td', { class: 'cell-wide', title: moment(at) }, brief(at)),
      h('td', { class: 'cell-wide' }, by),
      h('td', { class: 'cell-wide num' }, node.versions ? size(current(node).mb) : ''),
      h(
        'td',
        { class: 'cell-menu' },
        menuButton({
          id: `menu-${node.id}`,
          label: `Действия: ${node.name}`,
          items: actions(app, node),
        }),
      ),
    ],
  );
}

/** `places` shows where each item lies: in search, recent and favourites. */
export function list(app, nodes, { label, places = false }) {
  const { state } = app;
  keepCursor(
    state,
    nodes.map((node) => node.id),
  );
  const everything = nodes.every((node) => state.selected.has(node.id));
  return h('div', { class: `pa-panel files${places ? ' has-places' : ''}` }, [
    h(
      'table',
      {
        class: 'pa-table',
        role: 'grid',
        'aria-multiselectable': 'true',
        'aria-label': `${label}. Enter открывает, пробел выбирает`,
      },
      [
        h('thead', null, [
          h('tr', null, [
            h('th', { class: 'cell-pick' }, [
              h('input', {
                type: 'checkbox',
                class: 'pa-check',
                'aria-label': 'Выбрать всё',
                checked: everything,
                onChange: () =>
                  app.update((next) => {
                    next.selected = new Set(everything ? [] : nodes.map((node) => node.id));
                  }),
              }),
            ]),
            h('th', { scope: 'col' }, 'Имя'),
            h('th', { scope: 'col', class: 'cell-wide' }, 'Изменён'),
            h('th', { scope: 'col', class: 'cell-wide' }, 'Кто'),
            h('th', { scope: 'col', class: 'cell-wide num' }, 'Размер'),
            h('th', { class: 'cell-menu' }, h('span', { class: 'sr-only' }, 'Действия')),
          ]),
        ]),
        h(
          'tbody',
          { onKeydown: keys(app, nodes) },
          nodes.map((node) => row(app, node, places)),
        ),
      ],
    ),
  ]);
}

export const markButton = (app, node) => {
  const marked = app.state.marked[app.state.role].has(node.id);
  return iconButton(
    marked ? 'Убрать из избранного' : 'В избранное',
    'bookmark',
    () => toggleMark(app, node),
    {
      'aria-pressed': String(marked),
    },
  );
};

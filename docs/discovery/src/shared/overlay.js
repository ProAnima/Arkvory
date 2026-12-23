/** Layers over the page: dialogs, menus and toasts, by the dlg-* rules of the brand standard. */
import { h, icon } from './dom.js';

let opener = null;
let typedIn = null;

/** Opens a dialog of the page. `data` holds its fields, `dirty` tells that something was typed. */
export function openDialog(app, kind, data = {}) {
  if (!app.state.dialog) opener = document.activeElement;
  app.update((state) => {
    state.menu = null;
    state.dialog = { kind, dirty: false, asking: false, ...data };
  });
}

export function closeDialog(app) {
  app.update((state) => {
    state.dialog = null;
  });
  const back = opener;
  opener = null;
  queueMicrotask(() => {
    if (back?.isConnected) back.focus({ preventScroll: true });
    // The item of the dialog may be gone, in the trash for one: go on from its neighbour.
    else document.querySelector('[data-id][tabindex="0"]')?.focus();
  });
}

/** Esc and the cross keep what was typed: they ask first. */
export function leave(app) {
  if (!app.state.dialog.dirty) return closeDialog(app);
  if (!app.state.dialog.asking) typedIn = document.activeElement;
  app.update((state) => (state.dialog.asking = true));
}

function stay(app) {
  app.update((state) => (state.dialog.asking = false));
  if (typedIn?.isConnected) typedIn.focus({ preventScroll: true });
}

export function edit(app, change) {
  app.update((state) => {
    change(state.dialog);
    state.dialog.dirty = true;
  });
}

const unsaved = (app) => [
  h('p', { class: 'dialog-ask', role: 'alert' }, [
    h('b', null, 'Закрыть без сохранения? '),
    'То, что вы ввели в этом окне, пропадёт.',
  ]),
  h(
    'div',
    {
      key: 'dialog-ask',
      class: 'pa-dialog-actions',
      onMount: (element) => element.lastElementChild.focus(),
    },
    [
      button('Закрыть без сохранения', () => closeDialog(app), { look: 'secondary' }),
      button('Продолжить ввод', () => stay(app), { look: 'primary' }),
    ],
  ),
];

/** Focus starts on the first field or, in a question, on the safe answer, not on the cross. */
function present(dialog) {
  dialog.showModal();
  const start =
    dialog.querySelector('[autofocus]') ??
    dialog.querySelector('.dialog-body :is(button, input, select)') ??
    dialog.querySelector('.pa-dialog-actions button');
  start?.focus();
}

/** The frame of every dialog: title, cross, body and actions. */
export function dialogFrame(app, { title, wide, look = '', body, actions, onKeydown }) {
  const { kind, asking } = app.state.dialog;
  return h(
    'dialog',
    {
      key: `dialog-${kind}`,
      class: `pa-dialog${wide ? ' is-wide' : ''} ${look}`,
      'aria-labelledby': 'dialog-title',
      onMount: present,
      onKeydown,
      onCancel: (event) => {
        event.preventDefault();
        leave(app);
      },
      // A second Esc in a row closes the element without `cancel`: keep it in step with the state.
      onClose: ({ target }) => {
        if (app.state.dialog?.kind !== kind) return;
        if (app.state.dialog.dirty) target.showModal();
        else closeDialog(app);
      },
    },
    [
      h('div', { class: 'dialog-head' }, [
        h('h3', { id: 'dialog-title' }, title),
        h(
          'button',
          { class: 'pa-close', type: 'button', 'aria-label': 'Закрыть', onClick: () => leave(app) },
          icon('x'),
        ),
      ]),
      h('div', { class: 'dialog-body' }, body),
      asking
        ? unsaved(app)
        : h('div', { key: 'dialog-actions', class: 'pa-dialog-actions' }, actions),
    ],
  );
}

export function button(label, onClick, options = {}) {
  const { look = 'secondary', sign, disabled, tip, small, ...rest } = options;
  return h(
    'button',
    {
      type: 'button',
      class: `pa-btn pa-btn--${look}${small ? ' is-small' : ''}`,
      disabled,
      title: tip,
      onClick,
      ...rest,
    },
    [sign ? icon(sign) : null, h('span', null, label)],
  );
}

export const cancel = (app, label = 'Отмена') =>
  button(label, () => closeDialog(app), { look: 'ghost' });

export function iconButton(label, sign, onClick, rest = {}) {
  return h(
    'button',
    {
      type: 'button',
      class: 'pa-icon-btn pa-icon-btn--plain',
      'aria-label': label,
      title: label,
      onClick,
      ...rest,
    },
    icon(sign),
  );
}

let lastToast = 0;
export function toast(app, title, text, action) {
  const id = ++lastToast;
  app.update((state) => {
    state.toasts = [{ id, title, text, action }];
  });
  setTimeout(() => dropToast(app, id), action ? 9000 : 5000);
}

function dropToast(app, id) {
  app.update((state) => {
    state.toasts = state.toasts.filter((item) => item.id !== id);
  });
}

export function toasts(app) {
  return h(
    'div',
    { key: 'toasts', class: 'toasts', role: 'status', 'aria-live': 'polite' },
    app.state.toasts.map(({ id, title, text, action }) =>
      h('div', { key: `toast-${id}`, class: 'pa-toast' }, [
        h('div', { class: 'toast-text' }, [
          h('b', null, title),
          text ? h('span', null, text) : null,
        ]),
        action
          ? button(
              action.label,
              () => {
                dropToast(app, id);
                action.run();
              },
              { look: 'ghost', small: true },
            )
          : null,
      ]),
    ),
  );
}

/** A menu of actions under its button. The browser closes it on Esc and on a click outside. */
export function menuButton({ id, label, sign = 'ellipsis', look, items, text }) {
  const open = (event) => {
    const menu = document.getElementById(id);
    const box = event.currentTarget.getBoundingClientRect();
    menu.showPopover();
    const left = Math.min(box.left, innerWidth - menu.offsetWidth - 8);
    const below = box.bottom + 4;
    const top = below + menu.offsetHeight > innerHeight ? box.top - menu.offsetHeight - 4 : below;
    menu.style.left = `${Math.max(8, left)}px`;
    menu.style.top = `${Math.max(8, top)}px`;
    [...menu.querySelectorAll('button')].find(shown)?.focus();
  };
  return [
    text
      ? button(text, open, { look, sign, 'aria-haspopup': 'menu' })
      : iconButton(label, sign, open, { 'aria-haspopup': 'menu' }),
    h(
      'div',
      { id, class: 'pa-menu', popover: 'auto', role: 'menu', onKeydown: walkMenu },
      items.filter(Boolean).map((item) =>
        h(
          'button',
          {
            type: 'button',
            role: 'menuitem',
            class: `pa-menu-item${item.danger ? ' pa-menu-item--danger' : ''}${item.narrow ? ' narrow-only' : ''}`,
            onClick: () => {
              document.getElementById(id)?.hidePopover();
              item.run();
            },
          },
          [icon(item.sign), h('span', null, item.label)],
        ),
      ),
    ),
  ];
}

const shown = (item) => item.getClientRects().length > 0;

function walkMenu(event) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  event.stopPropagation();
  const items = [...event.currentTarget.querySelectorAll('button')].filter(shown);
  const at = items.indexOf(document.activeElement);
  items[(at + step + items.length) % items.length].focus();
}

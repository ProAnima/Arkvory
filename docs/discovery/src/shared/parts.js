/** Pieces both products draw the same way. */
import { h, icon } from './dom.js';
import { button } from './overlay.js';

export function emptyState({ sign, title, text, actions }) {
  return h('div', { class: 'pa-empty is-page' }, [
    h('span', { class: 'empty-sign' }, icon(sign, 24)),
    h('h4', null, title),
    h('p', null, text),
    actions ? h('div', { class: 'empty-actions' }, actions) : null,
  ]);
}

/** A hidden resource answers the same way as a missing one, so its name is not shown. */
export function deniedState(app, { ask, home }) {
  return emptyState({
    sign: 'lock',
    title: 'Здесь ничего нет или у вас нет доступа',
    text: `Проверьте ссылку. Если она верная, попросите доступ ${ask}.`,
    actions: [button('На главную', () => app.go(...home), { look: 'primary' })],
  });
}

export function failedState(app, what) {
  return h('div', { class: 'pa-empty is-page', role: 'alert' }, [
    h('span', { class: 'empty-sign is-error' }, icon('server-off', 24)),
    h('h4', null, `Не удалось открыть ${what}`),
    h('p', null, 'Сервер не ответил за 10 секунд. Файлы на месте, показать их пока нельзя.'),
    h('div', { class: 'empty-actions' }, [
      button('Повторить', () => app.update((state) => (state.mode = 'normal')), {
        look: 'primary',
        sign: 'refresh-cw',
      }),
    ]),
  ]);
}

export function progress(value, label) {
  return h(
    'div',
    {
      class: 'pa-usage-track',
      role: 'progressbar',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuenow': Math.round(value * 100),
      'aria-label': label,
      style: `--v: ${value.toFixed(3)}`,
    },
    h('i'),
  );
}

export const badge = (tone, label, extra = '') =>
  h('span', { class: `pa-badge pa-badge--soft pa-badge--sm pa-badge--${tone} ${extra}` }, label);

export function segmented(label, options, current, choose) {
  return h(
    'div',
    { class: 'pa-seg', role: 'group', 'aria-label': label },
    options.map(([id, text]) =>
      h(
        'button',
        { type: 'button', 'aria-pressed': String(id === current), onClick: () => choose(id) },
        text,
      ),
    ),
  );
}

export function select(label, options, current, choose, rest = {}) {
  return h(
    'select',
    {
      class: 'pa-select',
      'aria-label': label,
      value: current,
      onChange: (event) => choose(event.target.value),
      ...rest,
    },
    options.map(([id, text]) => h('option', { value: id, selected: id === current }, text)),
  );
}

export function field(label, control, help) {
  return h('label', { class: 'pa-field' }, [
    h('span', { class: 'pa-form-label' }, label),
    control,
    help ? h('span', { class: 'pa-help' }, help) : null,
  ]);
}

export function choice(type, { name, label, note, checked, disabled, onChange }) {
  return h('label', { class: 'pa-choice is-block' }, [
    h('input', {
      type,
      name,
      class: type === 'radio' ? 'pa-radio' : 'pa-check',
      checked,
      disabled,
      onChange,
    }),
    h('span', null, [label, note ? h('small', null, note) : null]),
  ]);
}

export const facts = (pairs) =>
  h(
    'dl',
    { class: 'facts' },
    pairs
      .filter(Boolean)
      .map(([term, text]) => h('div', { key: term }, [h('dt', null, term), h('dd', null, text)])),
  );

export const person = (name) =>
  h(
    'span',
    { class: 'person', 'aria-hidden': 'true' },
    name
      .split(/[\s,]+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase(),
  );

/** The cursor of a list stays on an item: when that one is gone, the nearest neighbour gets it. */
export function keepCursor(state, ids) {
  const at = state.order?.indexOf(state.cursor) ?? -1;
  if (!ids.includes(state.cursor)) {
    const near = at < 0 ? [] : [...state.order.slice(at), ...state.order.slice(0, at).reverse()];
    state.cursor = near.find((id) => ids.includes(id)) ?? ids[0];
  }
  state.order = ids;
}

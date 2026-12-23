/**
 * The layer of the mockup itself: the strip that says so and the panel of the presenter. It is
 * not a part of the product and looks different on purpose (hatching of the brand).
 */
import { h, icon } from './dom.js';
import { iconButton, button } from './overlay.js';
import { segmented } from './parts.js';

const THEMES = [
  ['system', 'Как в системе'],
  ['light', 'Светлая'],
  ['dark', 'Тёмная'],
];

function setTheme(app, theme) {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  app.update((state) => (state.theme = theme));
}

/** Marks a step of the scenario as passed. Called by the actions of the product. */
export function passed(state, step) {
  state.passed.add(step);
}

export function become(app, role) {
  app.update((state) => {
    state.role = role;
    state.mode = 'normal';
    state.toasts = [];
    state.selected?.clear();
  });
}

const toggle = (app, open) => {
  app.update((state) => (state.panel = open));
  app.focus(open ? '.demo-panel .pa-icon-btn' : '.demo-open');
};

export function demoBar(app, demo) {
  const { state } = app;
  const role = demo.roles.find((item) => item.id === state.role);
  return h('div', { key: 'demo-bar', class: 'demo-bar', role: 'region', 'aria-label': 'Макет' }, [
    h('b', { class: 'demo-word' }, 'Макет'),
    h('span', { class: 'demo-note' }, 'Данные выдуманы, ничего не отправляется'),
    h('span', { class: 'demo-role' }, ['Вы смотрите как ', h('b', null, role.short)]),
    h(
      'button',
      {
        type: 'button',
        class: 'demo-open',
        'aria-expanded': String(state.panel),
        onClick: () => toggle(app, !state.panel),
      },
      [icon('presentation', 14), `Показ: ${state.passed.size} из ${demo.steps.length}`],
    ),
  ]);
}

function stepItem(app, demo, step, index) {
  const done = app.state.passed.has(step.id);
  const role = demo.roles.find((item) => item.id === step.role);
  return h('li', { key: step.id, class: 'demo-step', 'data-done': done }, [
    h('span', { class: 'demo-mark', 'aria-hidden': 'true' }, done ? icon('check', 12) : index + 1),
    h('div', null, [
      h('b', null, [step.title, done ? h('span', { class: 'sr-only' }, ', пройдено') : null]),
      h('p', null, step.text),
      button(
        `Перейти как ${role.short}`,
        () => {
          become(app, step.role);
          step.go(app);
          if (innerWidth <= 1100) app.update((state) => (state.panel = false));
        },
        { small: true },
      ),
    ]),
  ]);
}

export function demoPanel(app, demo) {
  const { state } = app;
  if (!state.panel) return null;
  const close = () => toggle(app, false);
  return h(
    'aside',
    {
      key: 'demo-panel',
      class: 'demo-panel',
      'aria-label': 'Показ макета',
      onKeydown: (event) => event.key === 'Escape' && close(),
    },
    [
      h('div', { class: 'demo-head' }, [
        h('h2', null, 'Показ макета'),
        iconButton('Закрыть панель показа', 'x', close),
      ]),
      h('h3', null, 'Чьими глазами'),
      h(
        'div',
        { class: 'demo-roles', role: 'group', 'aria-label': 'Чьими глазами смотреть' },
        demo.roles.map((role) =>
          h(
            'button',
            {
              type: 'button',
              class: 'demo-role-pick',
              'aria-pressed': String(role.id === state.role),
              onClick: () => become(app, role.id),
            },
            [h('b', null, role.name), h('span', null, role.note)],
          ),
        ),
      ),
      h('h3', null, 'Состояние'),
      segmented('Состояние', demo.modes, state.mode, (mode) =>
        app.update((next) => (next.mode = mode)),
      ),
      h('h3', null, 'Тема'),
      segmented('Тема', THEMES, state.theme, (theme) => setTheme(app, theme)),
      h('h3', null, 'Сценарий'),
      h(
        'ol',
        { class: 'demo-steps' },
        demo.steps.map((step, index) => stepItem(app, demo, step, index)),
      ),
      button('Начать заново', () => app.restart(), { sign: 'rotate-ccw' }),
    ],
  );
}

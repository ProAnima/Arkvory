/** State, route and redraw. The state is a plain object; a change goes through `update`. */
import { mount } from './dom.js';

function readRoute() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return {
    path: path.split('/').filter(Boolean).map(decodeURIComponent),
    query: new URLSearchParams(query),
  };
}

const timers = new Set();

/** Under an open dialog the page cannot take the focus: a field or an answer of it does. */
const IN_DIALOG =
  'dialog[open] .dialog-body :is(textarea, input, select), dialog[open] .pa-dialog-actions button';

export function createApp({ root, start, view, onRoute }) {
  // A copy: a restart must not find changes in the constants the state is made of.
  const begin = () => structuredClone(start());
  const state = begin();
  let tree = null;
  let queued = false;
  let wish = null;
  let opened = '';
  let arrived = false;
  const app = { state };

  const draw = () => {
    queued = false;
    if (document.activeElement !== document.body) arrived = true;
    tree = mount(root, tree, view(app));
    settle();
  };

  /** A redraw removed the focused element or switched it off. */
  const lost = () =>
    document.activeElement === document.body || document.activeElement.disabled === true;

  /** The wished element takes the focus once it is drawn; the page takes what a redraw lost. */
  const settle = () => {
    const element = wish && document.querySelector(wish);
    if (element) {
      wish = null;
      element.focus();
    } else if (arrived && lost())
      (document.querySelector(IN_DIALOG) ?? document.getElementById('main')).focus({
        preventScroll: true,
      });
    arrived = false;
  };

  /** Applies a change and redraws once per turn of the event loop, also in a hidden tab. */
  app.update = (change) => {
    change?.(state);
    if (queued) return;
    queued = true;
    queueMicrotask(draw);
  };

  const follow = () => {
    if (location.hash === opened && state.route) return app.update();
    arrived = Boolean(state.route);
    opened = location.hash;
    state.route = readRoute();
    onRoute?.(app);
    scrollTo(0, 0);
    app.update();
  };

  /** The route changes at once, so the next key already acts on the new page. */
  app.open = (address) => {
    if (location.hash !== address) history.pushState(null, '', address);
    follow();
  };
  app.go = (...path) => app.open(`#/${path.map(encodeURIComponent).join('/')}`);

  /** Moves the focus when the element is drawn, on this page or on the one that opens next. */
  app.focus = (selector) => {
    wish = selector;
    app.update();
  };

  /** Forgets what was done. The page is not reloaded: a preview pane may not allow it. */
  app.restart = () => {
    timers.forEach(clearInterval);
    timers.clear();
    const { theme } = state;
    for (const name of Object.keys(state)) delete state[name];
    Object.assign(state, begin(), { theme });
    history.pushState(null, '', '#/');
    opened = '';
    follow();
  };

  addEventListener('popstate', follow);
  // A reload forgets what was done, so an old address may lead nowhere: start from the first page.
  history.replaceState(null, '', '#/');
  follow();
  return app;
}

/** Steps of a slow job. One timer per job; a stopped job stops at once. */
export function run(app, steps, delay, done) {
  const timer = setInterval(() => {
    const step = steps.shift();
    if (step) app.update(() => step(stop));
    else {
      stop();
      app.update(() => done?.());
    }
  }, delay);
  timers.add(timer);
  const stop = () => {
    timers.delete(timer);
    clearInterval(timer);
  };
  return stop;
}

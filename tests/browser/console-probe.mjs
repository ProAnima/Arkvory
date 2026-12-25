import assert from 'node:assert/strict';
import { fillKey } from './session.mjs';

/**
 * Runs in the page before the console and writes down what it does, in order:
 *   part <id>            the first time the console looks an element up, so when a part is made
 *   listen <id>          a part starts to follow the field
 *   GET /path            a request to the server
 *   dom <id>, value <id> a change of what the page shows, by the nearest element with an id
 * Answers arrive one at a time, in the order of the requests, so two runs give the same list. The
 * answer to a held request reaches the console only when the test lets it go, as over a slow
 * network, while the answers after it pass.
 */
function installProbe() {
  const steps = [];
  const known = new Set();
  const holds = [];
  /** What the console waits for: an answer, held or not, or a worker. */
  const pending = new Set();
  let last = Promise.resolve();
  const nearest = (node) => {
    let at = node instanceof Element ? node : node.parentElement;
    while (at && !at.id) at = at.parentElement;
    return at?.id ?? 'page';
  };
  const observer = new MutationObserver((records) => write(records));
  const write = (records) => {
    for (const { target } of records) steps.push(`dom ${nearest(target)}`);
  };
  /** Changes made before this step are written down before it. */
  const note = (step) => {
    write(observer.takeRecords());
    steps.push(step);
  };
  const turns = async (count) => {
    for (let turn = 0; turn < count; turn++) await new Promise((next) => setTimeout(next, 0));
  };

  const lookup = Document.prototype.getElementById;
  Document.prototype.getElementById = function (id) {
    if (!known.has(id)) note(`part ${id}`);
    known.add(id);
    return lookup.call(this, id);
  };
  const listen = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, ...rest) {
    if (type === 'input' && ['token', 'repository'].includes(this.id)) note(`listen ${this.id}`);
    return listen.call(this, type, ...rest);
  };
  for (const { prototype } of [HTMLInputElement, HTMLTextAreaElement]) {
    const value = Object.getOwnPropertyDescriptor(prototype, 'value');
    Object.defineProperty(prototype, 'value', {
      ...value,
      set(next) {
        if (value.get.call(this) !== String(next)) note(`value ${nearest(this)}`);
        value.set.call(this, next);
      },
    });
  }

  const matches = (step, asked) =>
    asked.endsWith('*') ? step.startsWith(asked.slice(0, -1)) : step === asked;
  const send = window.fetch;
  window.fetch = (input, init) => {
    const request = new Request(input, init);
    const { pathname, search } = new URL(request.url);
    const step = `${request.method} ${pathname.replace('/api/v1/', '')}${search}`;
    note(step);
    const hold = holds.find((next) => !next.used && matches(step, next.step));
    const wait = { step, hold };
    pending.add(wait);
    if (hold) hold.used = true;
    const answered = (hold ? Promise.resolve() : last).then(async () => {
      const response = await send(input, init);
      // With its body here, reading it takes the console no more than the turns below.
      await response.clone().arrayBuffer();
      if ((await hold?.gate) === 'lost') throw new TypeError('Failed to fetch');
      return response;
    });
    const settled = answered
      .then(
        () => undefined,
        () => undefined,
      )
      .then(() => turns(3))
      .finally(() => pending.delete(wait));
    if (!hold) last = settled;
    return answered;
  };
  // A file is hashed beside the page: until the worker is ended, no request shows it.
  window.Worker = class extends Worker {
    #wait = { step: 'a worker' };
    constructor(...args) {
      super(...args);
      pending.add(this.#wait);
    }
    terminate() {
      super.terminate();
      pending.delete(this.#wait);
    }
  };

  window.probe = {
    /** Holds the answer to the next such request, `*` for any end of it; returns its number. */
    hold(step) {
      const { promise: gate, resolve: release } = Promise.withResolvers();
      return holds.push({ step, gate, release, used: false, done: false }) - 1;
    },
    /** `outcome` 'lost': the connection broke instead of the answer. */
    letGo(index, outcome) {
      const hold = holds[index];
      if (!hold.used) throw new Error(`Nothing was asked: ${hold.step}`);
      hold.done = true;
      hold.release(outcome);
    },
    /** Resolves when only the held answers are missing and the console has nothing left to do. */
    async settled() {
      const deadline = performance.now() + 30_000;
      for (let quiet = 0; quiet < 6;) {
        await turns(1);
        const missing = [...pending].filter(({ hold }) => !hold || hold.done);
        quiet = missing.length === 0 ? quiet + 1 : 0;
        if (performance.now() > deadline)
          throw new Error(`Still waiting for ${missing.map(({ step }) => step).join(', ')}`);
      }
    },
    take() {
      write(observer.takeRecords());
      return steps.splice(0);
    },
  };
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
}

const request = /^(GET|POST|PUT|DELETE|PATCH) /;

/** Only what the server was asked, in order. */
export const requests = (steps) => steps.filter((step) => request.test(step));

/** The first page of the list and, asked with it, whether its rows may offer the content. */
export const listing = (repository) => [
  `GET repositories/${repository}/search?q=&label=`,
  `GET operations?repository=${repository}&surface=transfers&limit=100`,
];

/** The steps named in `expected`, in their order: nothing missing, nothing twice in a row. */
export function assertOrder(steps, expected, message) {
  const named = new Set(expected);
  const seen = steps.filter((step) => named.has(step));
  assert.deepEqual(
    seen.filter((step, index) => step !== seen[index - 1]),
    expected,
    message,
  );
}

/**
 * A page with the probe. Ids of artifacts are written down as their names from `names`, the place
 * in a list as `after`. Requests in `held` are held from the start of the page.
 */
export async function openConsole(browser, address, { names = {}, held = [], ...options } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
    ...options,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  await page.addInitScript(installProbe);
  await page.addInitScript((list) => {
    for (const step of list) window.probe.hold(step);
  }, held);
  await page.goto(address);
  const readable = (step) =>
    Object.entries(names)
      .reduce((text, [name, id]) => text.replaceAll(id, name), step)
      .replace(/([?&]after)=[^&]+/, '$1');
  const steps = async () => {
    await page.evaluate(() => window.probe.settled());
    return (await page.evaluate(() => window.probe.take())).map(readable);
  };
  const after = async (action) => {
    await steps();
    await action(page);
    return steps();
  };
  return {
    page,
    /** Everything since the last call, once the console has nothing left to do. */
    steps,
    /** Does something and returns the steps it led to. */
    after,
    /** Holds the next answer to such a request; the returned call lets it go, like `letGo`. */
    async hold(step) {
      const sent = Object.entries(names).reduce(
        (text, [name, id]) => text.replace(`/${name}`, `/${id}`),
        step,
      );
      const index = await page.evaluate((next) => window.probe.hold(next), sent);
      return (outcome) => this.letGo(index, outcome);
    },
    /** Lets a held answer reach the console and returns the steps it led to. */
    letGo: (index, outcome) =>
      after(() => page.evaluate((args) => window.probe.letGo(...args), [index, outcome])),
    async close() {
      await context.close();
      assert.deepEqual(errors, []);
    },
  };
}

/** Signs in with a key, as over the form, and returns the steps from the press of the button. */
export async function signIn(console_, secret) {
  await fillKey(console_.page, secret);
  return console_.after((page) => press(page.locator('#connect-submit')));
}
/** A click wherever the element is: what is on screen is the matter of the other scenarios. */
export const press = (locator) => locator.evaluate((node) => node.click());
/** Opens a page; that of a file has no entry in the menu, only an address. */
export const view = (name) => (page) =>
  name === 'metadata'
    ? page.evaluate(() => (location.hash = '#/metadata'))
    : press(page.locator(`[data-nav=${name}]`));
export const openRow = (name) => (page) =>
  press(
    page
      .locator('#artifacts tr', { hasText: `${name}.upack` })
      .locator('button')
      .first(),
  );
/** The list and the page of an artifact as they are before anything is read and once cleared. */
export async function assertCleared(page, message) {
  const shown = await page.evaluate(() => {
    const at = (id) => document.getElementById(id);
    return {
      rows: at('artifacts').rows.length,
      busy: at('catalog-panel').getAttribute('aria-busy'),
      searchOff: at('search').querySelector('button:not([type])').disabled,
      moreOff: at('more').disabled,
      done: at('more').parentElement.dataset.done,
      emptyHidden: at('catalog-empty').hidden,
      name: [at('selected-name').textContent, at('selected-name').hidden],
      fields: ['selected', 'labels', 'collections', 'metadata'].map((id) => at(id).value),
      editor: [at('editor').hidden, at('editor-empty').hidden],
      storage: [at('storage-fields').disabled, at('mirror-state').hidden],
    };
  });
  assert.deepEqual(
    shown,
    {
      rows: 0,
      busy: null,
      searchOff: false,
      moreOff: true,
      done: 'true',
      emptyHidden: true, // nothing is known yet, so nothing is said to be missing
      name: ['', true],
      fields: ['', '', '', '{}'],
      editor: [true, false],
      storage: [true, true],
    },
    message,
  );
}
/** What a person types into a field of the connection card. */
export const type = (id, text) => (page) =>
  page.locator(`#${id}`).evaluate((field, value) => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);

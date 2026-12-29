import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setup } from '../integration/fixture.mjs';
import { removeTestDirectory } from '../helpers.mjs';
import { hubSettings, recordStatistics } from '../../apps/deploy/dist/hub-settings.js';
import { pollUpdates } from '../../apps/deploy/dist/update-control.js';
import { initialUpdateSnapshot } from '../../apps/deploy/dist/update-monitor.js';
import { fillKey } from './session.mjs';
import { chooseLanguage } from './language.mjs';
import { chooseTheme, entryOf, openPage, signOut, signedIn } from './shell.mjs';

/** The page asks for the update state every thirty seconds. */
const POLL_MS = 30_000;

/** An installation whose updater is the real one: the test runs its ticks instead of a timer. */
async function installation() {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-install-number-'));
  for (const folder of ['config', 'updates/status', 'updates/inbox'])
    await mkdir(join(root, folder), { recursive: true });
  const state = {
    format: 1,
    mode: 'systemd',
    engine: 'docker',
    automatic: false,
    pin: null,
    current: {
      format: 1,
      version: '1.0.0',
      schema: 17,
      commit: 'a'.repeat(40),
      archiveSha256: 'b'.repeat(64),
      setupSha256: 'c'.repeat(64),
    },
  };
  await writeFile(join(root, 'installation.json'), JSON.stringify(state));
  // Checked just now, so a tick asks no release source.
  const now = new Date().toISOString();
  const path = join(root, 'updates/status/snapshot.json');
  await writeFile(path, JSON.stringify({ ...initialUpdateSnapshot(state, now), checkedAt: now }));
  return {
    root,
    tick: () => pollUpdates(root),
    number: async () => (await hubSettings(root)).statistics.installId,
    /** What the updater reports, changed as another release or a failure would report it. */
    report: async (change) => {
      const snapshot = JSON.parse(await readFile(path, 'utf8'));
      await writeFile(path, JSON.stringify(change(snapshot)));
    },
  };
}

/** What a person sees of the numbers, and where the keyboard is. */
const seen = (page) =>
  page.evaluate(() => {
    const visible = (id) => document.getElementById(id).getClientRects().length > 0;
    return {
      row: visible('install-number')
        ? document.getElementById('install-number-value').innerText
        : null,
      old: visible('install-number-old')
        ? document.getElementById('install-number-old-value').innerText
        : null,
      focus: document.activeElement.id,
    };
  });

/**
 * The install number on the Privacy page (brand rules stat-number and stat-number-old): the row,
 * the previous number after statistics were turned off, its order, closing and copying. The
 * answers travel the whole way: the page, the API, the mailbox, the updater, the hub settings.
 */
export async function exerciseInstallNumber(browser, cleanup) {
  const site = await installation();
  cleanup.push(() => removeTestDirectory(site.root));
  await recordStatistics(site.root, true);
  await site.tick();
  const f = await setup(
    { after: (fn) => cleanup.push(fn) },
    { updateControlDirectory: join(site.root, 'updates') },
  );
  const base = await f.listen();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: 'reduce',
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install();
  // Everything a screen reader is told about the numbers, in order.
  await page.addInitScript(() => {
    globalThis.said = [];
    addEventListener('DOMContentLoaded', () => {
      const region = document.querySelector('#install-number-said');
      new MutationObserver(() => {
        const text = [...region.children].map((line) => line.textContent).join(' | ');
        if (text) globalThis.said.push(text);
      }).observe(region, { childList: true });
    });
  });
  const said = () => page.evaluate(() => globalThis.said.splice(0));
  const signIn = async (headers = f.headers) => {
    await fillKey(page, headers.authorization.slice(7));
    await page.locator('#connect-submit').click();
    await signedIn(page);
  };
  const poll = async () => {
    const answer = page.waitForResponse((response) => response.url().endsWith('/system/updates'));
    await page.clock.runFor(POLL_MS);
    await answer;
    // Back to the time of the updater, or its heartbeat grows stale for the page.
    await page.clock.setSystemTime(Date.now());
  };
  const toggle = page.locator('#privacy-statistics');
  /** Turns the switch; the updater does the work, or `refuse` says how it failed. */
  const turn = async (enabled, work = site.tick) => {
    await page.waitForFunction(() => !document.querySelector('#privacy-statistics').disabled);
    assert.equal(await toggle.isChecked(), !enabled);
    await toggle.click();
    await page.waitForFunction(
      () => document.querySelector('#privacy-status').dataset.i18n === 'updatePending',
    );
    await work();
    await poll();
    await page.waitForFunction(() => !document.querySelector('#privacy-statistics').disabled);
  };
  const close = page.locator('#install-number-old-close');
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

  await page.goto(base + '/console/');
  await chooseLanguage(page, 'en');
  await signIn();
  await entryOf(page, 'privacy');
  await openPage(page, 'privacy');
  const first = await site.number();
  await page.locator('#install-number').waitFor();
  assert.deepEqual([(await seen(page)).row, (await seen(page)).old], [first, null]);
  assert.match(await page.locator('#install-number').innerText(), /^Install number\n/);
  await page.getByRole('button', { name: 'Copy Install number', exact: true }).click();
  await page.getByRole('button', { name: 'Number copied Install number', exact: true }).waitFor();
  assert.equal(await clipboard(), first);
  assert.deepEqual(await said(), ['Number copied']);
  await page.clock.runFor(2000);
  assert.equal(await page.locator('#install-number-copy').innerText(), 'Copy');

  // Turning off failed: the number is still the one statistics are sent with, and no message.
  await turn(false, async () => {
    const request = join(site.root, 'updates/inbox/request.json');
    const { id } = JSON.parse(await readFile(request, 'utf8'));
    await unlink(request);
    await site.report((snapshot) => ({
      ...snapshot,
      revision: snapshot.revision + 1,
      lastRequestId: id,
      phase: 'failed',
      error: 'update_failed',
    }));
  });
  assert.equal(await toggle.isChecked(), true);
  assert.deepEqual([(await seen(page)).row, (await seen(page)).old], [first, null]);

  // Off: no question, and the previous number stands in the place of the row.
  await turn(false, async () => {
    // Until the updater has done it, the number is still in use.
    assert.deepEqual([(await seen(page)).row, (await seen(page)).old], [first, null]);
    // The keyboard is on the row that is about to go.
    await page.locator('#install-number-copy').focus();
    await site.tick();
  });
  assert.equal(await site.number(), null);
  assert.deepEqual(await seen(page), { row: null, old: first, focus: 'install-number-old-copy' });
  assert.deepEqual(await said(), [
    'Previous install number | To have the data already sent deleted, email this number to info@proanima.net. It will not be shown here again.',
  ]);
  assert.equal(await page.locator('#install-number-old a').count(), 0, 'the address is plain text');
  await page.getByRole('button', { name: 'Copy Previous install number', exact: true }).click();
  await page.waitForFunction(
    (id) => navigator.clipboard.readText().then((text) => text === id),
    first,
  );
  // It stays: polls, another page and another language do not take it away.
  await poll();
  await openPage(page, 'updates');
  await openPage(page, 'privacy');
  await chooseLanguage(page, 'ru');
  assert.equal((await seen(page)).old, first);
  assert.match(await page.locator('#install-number-old').innerText(), /^Прежний номер установки\n/);
  await chooseLanguage(page, 'en');

  // On again and off again before closing: every number is kept, the latest first.
  await turn(true);
  const second = await site.number();
  assert.notEqual(second, first);
  assert.deepEqual([(await seen(page)).row, (await seen(page)).old], [null, first]);
  // The command line turns statistics off while the page is open.
  await recordStatistics(site.root, false);
  await site.tick();
  await poll();
  await page.waitForFunction(
    (id) => document.querySelector('#install-number-old-value').textContent === id,
    second,
  );
  await turn(true);
  const third = await site.number();
  // A double click closes one number, not two.
  await close.dblclick();
  assert.deepEqual(await seen(page), { row: null, old: first, focus: 'install-number-old-close' });
  await page
    .getByRole('button', { name: 'Close Previous install number', exact: true })
    .press('Enter');
  assert.deepEqual(await seen(page), { row: third, old: null, focus: 'install-number-copy' });
  // Closed for good, and nowhere in this browser.
  await poll();
  assert.equal((await seen(page)).old, null);
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]),
  );
  for (const id of [first, second, third]) assert.ok(!stored.includes(id));

  // After the last one is closed with statistics off, the keyboard is on the switch.
  await turn(false);
  await close.press('Enter');
  assert.deepEqual(await seen(page), { row: null, old: null, focus: 'privacy-statistics' });

  // Every theme and a narrow window, in the longest and in the right-to-left language.
  await turn(true);
  await mkdir('test-results', { recursive: true });
  const shots = async (state) => {
    for (const [language, width] of [
      ['en', 1280],
      ['de', 360],
      ['ar', 360],
      ['ar', 1280],
    ])
      for (const theme of ['dark', 'light']) {
        await page.setViewportSize({ width, height: 900 });
        await chooseLanguage(page, language);
        await chooseTheme(page, theme);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `${state} ${language} ${String(width)}`,
        );
        const inside = await page.evaluate(() => {
          const card = document.querySelector('.privacy-card').getBoundingClientRect();
          return [...document.querySelectorAll('.privacy-card :is(b, bdi, span, p, button, input)')]
            .filter((node) => node.getClientRects().length && !node.closest('.sr-only'))
            .every((node) => {
              const box = node.getBoundingClientRect();
              return box.left >= card.left && box.right <= card.right;
            });
        });
        assert.ok(inside, `${state} ${language} ${String(width)}: something leaves the card`);
        const direction = await page
          .locator('.install-number-value')
          .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).direction));
        assert.deepEqual(direction, ['ltr', 'ltr']);
        await page.screenshot({
          path: `test-results/install-number-${state}-${language}-${String(width)}-${theme}.png`,
          fullPage: true,
        });
      }
    await page.setViewportSize({ width: 1280, height: 900 });
    await chooseLanguage(page, 'en');
  };
  await shots('row');
  await turn(false);
  await shots('old');

  // Without HTTPS there is no clipboard: the number is selected and the page says so.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  });
  const last = (await seen(page)).old;
  await page.locator('#install-number-old-copy').click();
  await page.waitForFunction(
    () => document.querySelector('#install-number-failure').dataset.i18n === 'copyFailed',
  );
  assert.equal(await page.evaluate(() => getSelection().toString()), last);

  // Signing out drops the numbers: whoever signs in next here does not find them.
  await signOut(page);
  await page.waitForFunction(() => document.querySelector('#token').value === '');
  assert.ok(!(await page.content()).includes(last));
  await signIn(f.readerHeaders);
  assert.equal(await page.locator('#install-number-old').isVisible(), false);
  assert.deepEqual(errors, []);
  await context.close();
}

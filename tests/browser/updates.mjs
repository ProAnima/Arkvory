import { launchBrowser } from './launch.mjs';
import { fillKey } from './session.mjs';
// Real HTTP/DB/UI acceptance. The privileged updater is represented by its durable mailbox snapshot.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setup } from '../integration/fixture.mjs';
import { removeTestDirectory } from '../helpers.mjs';
import { initialUpdateSnapshot } from '../../apps/deploy/dist/update-monitor.js';
import { exerciseInstallNumber } from './install-number.mjs';
import { chooseLanguage } from './language.mjs';
import { chooseTheme, openPage, pagesOf, signOut, signedIn } from './shell.mjs';

const directory = await mkdtemp(join(tmpdir(), 'arkvory-update-browser-'));
const cleanup = [];
let browser;
try {
  await mkdir(join(directory, 'status'));
  await mkdir(join(directory, 'inbox'));
  const snapshot = initialUpdateSnapshot(
    { automatic: false, pin: null, current: { version: '1.0.0', schema: 15 } },
    new Date().toISOString(),
  );
  snapshot.checkedAt = snapshot.heartbeatAt;
  snapshot.latest = { version: '1.1.0', schema: 15, sha256: 'a'.repeat(64) };
  const save = () => writeFile(join(directory, 'status/snapshot.json'), JSON.stringify(snapshot));
  await save();
  const f = await setup({ after: (fn) => cleanup.push(fn) }, { updateControlDirectory: directory });
  browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const base = await f.listen();
  const signIn = async () => {
    await page.goto(base + '/console/');
    await chooseLanguage(page, 'en');
    await fillKey(page, f.headers.authorization.slice(7));
    await page.locator('#connect-submit').click();
  };
  const connect = async () => {
    await signIn();
    // The mark on the section says that something waits there; its first page is the update.
    const section = page.locator('[data-section=server]');
    await section.locator('.nav-notice').waitFor();
    await section.click();
    await page.locator('#updates-panel').waitFor();
  };
  await connect();
  assert.match(await page.locator('#update-notice').innerText(), /1.1.0/);
  assert.equal(await page.locator('#update-install').isEnabled(), true);
  await mkdir('test-results', { recursive: true });
  for (const width of [1440, 390])
    for (const theme of ['dark', 'light']) {
      await page.setViewportSize({ width, height: 1000 });
      await chooseTheme(page, theme);
      await chooseLanguage(page, width === 390 ? 'ru' : 'en');
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true,
      );
      await page.screenshot({ path: `test-results/updates-${width}-${theme}.png`, fullPage: true });
    }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await chooseLanguage(page, 'en');
  snapshot.revision++;
  await save();
  await page.locator('#update-check').click();
  await page.waitForFunction(
    () => document.querySelector('#updates-status').dataset.i18n === 'updateConflict',
  );
  await assert.rejects(readFile(join(directory, 'inbox/request.json')), { code: 'ENOENT' });
  await page.locator('#update-install').click();
  await page.locator('#update-confirm').waitFor();
  assert.match(await page.locator('#update-confirm-title').innerText(), /1.1.0/);
  await page.locator('#update-cancel').click();
  await assert.rejects(readFile(join(directory, 'inbox/request.json')), { code: 'ENOENT' });
  await page.locator('#update-install').click();
  await page.locator('#update-proceed').click();
  await page.waitForFunction(
    () => document.querySelector('#updates-status').dataset.i18n === 'updatePending',
  );
  const request = JSON.parse(await readFile(join(directory, 'inbox/request.json'), 'utf8'));
  assert.equal(request.kind, 'apply');
  assert.equal(request.sha256, snapshot.latest.sha256);
  assert.equal(await page.locator('#update-install').isDisabled(), true);
  await unlink(join(directory, 'inbox/request.json'));
  snapshot.revision++;
  snapshot.lastRequestId = request.id;
  snapshot.phase = 'failed';
  snapshot.error = 'maintenance_required';
  snapshot.latest.schema = 16;
  await save();
  await connect();
  assert.equal(await page.locator('#update-install').isDisabled(), true);
  assert.match(await page.locator('#updates-status').innerText(), /fresh verified backup/);
  // After a new check the schema change is installable again: the server backs up first.
  // Older updaters do not report the hub or the statistics question: no question, no page.
  assert.equal((await pagesOf(page)).includes('privacy'), false);
  assert.equal(await page.locator('#statistics-consent').isVisible(), false);
  // ADR 0092: an updater that reports nobody has answered gets the question from an administrator.
  snapshot.revision++;
  snapshot.phase = 'idle';
  snapshot.error = null;
  snapshot.statistics = false;
  snapshot.statisticsAsked = null;
  snapshot.channel = 'stable';
  await save();
  await signIn();
  const consent = page.locator('#statistics-consent');
  await consent.waitFor();
  assert.match(
    await page.locator('#statistics-consent-title').innerText(),
    /Help improve Arkvory\?/,
  );
  assert.match(
    await page.locator('#statistics-consent-body').innerText(),
    /Files, names and addresses/,
  );
  // Two equal answers: same class, neither preselected, and Escape is not a third one.
  const answers = await consent
    .locator('.consent-actions > button')
    .evaluateAll((buttons) =>
      buttons.map((button) => [button.className, button === document.activeElement]),
    );
  assert.deepEqual(answers, [
    ['secondary', false],
    ['secondary', false],
  ]);
  await page.keyboard.press('Escape');
  assert.equal(await consent.isVisible(), true);
  // Nothing is asked of the updater before the answer.
  await assert.rejects(readFile(join(directory, 'inbox/request.json')), { code: 'ENOENT' });
  await page.locator('#statistics-consent-no').click();
  await page.waitForFunction(() => !document.querySelector('#statistics-consent').open);
  await page.waitForFunction(
    () => document.querySelector('#privacy-status').dataset.i18n === 'updatePending',
  );
  const refusal = JSON.parse(await readFile(join(directory, 'inbox/request.json'), 'utf8'));
  assert.equal(refusal.kind, 'statistics');
  assert.equal(refusal.enabled, false);
  // The updater stores the refusal; the question is not asked again.
  await unlink(join(directory, 'inbox/request.json'));
  snapshot.revision++;
  snapshot.lastRequestId = refusal.id;
  snapshot.statisticsAsked = new Date().toISOString();
  await save();
  await connect();
  assert.equal(await consent.isVisible(), false);
  assert.equal(await page.locator('#update-install').isDisabled(), false);
  assert.match(await page.locator('#update-hub').innerText(), /stable/);
  assert.doesNotMatch(await page.locator('#update-hub').innerText(), /[Ss]tatistic/);
  // The switch lives on the Privacy page and acts at once, without a Save button.
  await openPage(page, 'privacy');
  await page.locator('#privacy-panel').waitFor();
  assert.equal(await page.locator('[data-nav][aria-current=page]').innerText(), 'Privacy');
  const toggle = page.locator('#privacy-statistics');
  assert.equal(await toggle.isChecked(), false);
  assert.equal(await toggle.getAttribute('role'), 'switch');
  await toggle.check();
  await page.waitForFunction(
    () => document.querySelector('#privacy-status').dataset.i18n === 'updatePending',
  );
  const yes = JSON.parse(await readFile(join(directory, 'inbox/request.json'), 'utf8'));
  assert.deepEqual([yes.kind, yes.enabled], ['statistics', true]);
  assert.equal(await toggle.isDisabled(), true, 'one answer at a time');
  await unlink(join(directory, 'inbox/request.json'));
  snapshot.revision++;
  snapshot.lastRequestId = yes.id;
  snapshot.statistics = true;
  await save();
  await connect();
  assert.match(await page.locator('#updates-status').innerText(), /captures and verifies a backup/);
  await page.locator('#update-automatic').check();
  await page.locator('#update-hour').selectOption('22');
  await page.locator('#update-save').click();
  await page.waitForFunction(
    () => document.querySelector('#updates-status').dataset.i18n === 'updatePending',
  );
  const policy = JSON.parse(await readFile(join(directory, 'inbox/request.json'), 'utf8'));
  assert.equal(policy.kind, 'configure');
  assert.equal(policy.automatic, true);
  assert.equal(policy.hourUTC, 22);
  assert.equal('statistics' in policy, false, 'update settings no longer carry statistics');
  await signOut(page);
  // Logout clears local state after the server has acknowledged session revocation.
  await page.waitForFunction(() => document.querySelector('#token').value === '');
  assert.equal((await pagesOf(page)).includes('updates'), false);
  assert.equal((await pagesOf(page)).includes('privacy'), false);
  assert.equal(await page.locator('#update-banner').isVisible(), false);
  assert.equal(await page.locator('#update-current').textContent(), '—');
  assert.equal(await page.locator('#update-automatic').isChecked(), false);
  await fillKey(page, f.readerHeaders.authorization.slice(7));
  await page.locator('#connect-submit').click();
  await signedIn(page);
  assert.equal((await pagesOf(page)).includes('updates'), false);
  assert.deepEqual(errors, []);
  // One server at a time has the test database: the next scenario starts its own.
  await page.close();
  for (const fn of cleanup.splice(0).reverse()) await fn();
  await exerciseInstallNumber(browser, cleanup);
  console.log(
    'Update notifications, confirmation, queued settings, statistics consent, the install number, permissions and responsive themes passed',
  );
} finally {
  await browser?.close();
  for (const fn of cleanup.reverse()) await fn();
  await removeTestDirectory(directory);
}

import { launchBrowser } from './launch.mjs';
import { fillKey } from './session.mjs';
// Browser gate: dedicated PostgreSQL and pinned Playwright Chromium.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { setup, create, base } from '../integration/fixture.mjs';
import { chooseLanguage } from './language.mjs';
import { chooseTheme, openPage, signedIn } from './shell.mjs';
const cleanup = [];
const browser = await launchBrowser();
try {
  const f = await setup(
    {
      after(fn) {
        cleanup.push(fn);
      },
    },
    { downloadBytesPerSecond: 4 * 1024 ** 2 },
  );
  const bytes = Buffer.alloc(17 * 1024 ** 2, 0x56),
    id = (await create(f, bytes)).json().id;
  assert.equal(
    (
      await f.app.inject({
        method: 'PUT',
        url: `${base}/uploads/${id}/content`,
        headers: { ...f.headers, 'content-type': 'application/octet-stream' },
        payload: bytes,
      })
    ).statusCode,
    200,
  );
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const address = await f.listen(),
    page = await context.newPage(),
    errors = [];
  for (const missing of ['picker', 'storage', 'locks']) {
    const touch = missing === 'storage';
    const unavailable = touch
      ? await browser.newPage({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
        })
      : await context.newPage();
    const activate = (button) => (touch ? button.tap() : button.press('Enter'));
    const requests = [];
    unavailable.on('request', (request) => {
      if (request.url().includes('/content')) requests.push(request.url());
    });
    await unavailable.addInitScript((missing) => {
      if (missing === 'picker')
        Object.defineProperty(window, 'showSaveFilePicker', { value: undefined });
      else Object.defineProperty(navigator, missing, { value: {} });
    }, missing);
    await unavailable.goto(`${address}/console/`);
    await chooseLanguage(unavailable, 'en');
    await fillKey(unavailable, f.headers.authorization.slice(7));
    await activate(unavailable.locator('#connect-submit'));
    await unavailable.locator('#artifacts button').first().waitFor();
    const hint = unavailable.locator('#catalog-panel [data-i18n=saveUnsupported]');
    assert.equal(await hint.isVisible(), true, missing);
    assert.match(await hint.innerText(), /arkvoryctl download/);
    assert.equal(
      await unavailable.locator('#artifacts [data-i18n=download]').first().isDisabled(),
      true,
    );
    await activate(unavailable.locator('#artifacts button').first());
    await unavailable.locator('#editor').waitFor();
    assert.equal(
      await unavailable.locator('#metadata-panel [data-i18n=saveUnsupported]').isVisible(),
      true,
    );
    assert.equal(await unavailable.locator('#download').isDisabled(), true);
    if (touch) {
      assert.equal(
        await unavailable.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await unavailable.evaluate(() => (location.hash = '#/downloads'));
      await unavailable.locator('#downloads-panel').waitFor();
    } else {
      await unavailable.locator('[data-section=transfers]').press('Enter');
      await unavailable.locator('[data-nav=downloads]').press('Enter');
    }
    assert.equal(
      await unavailable.locator('#downloads-panel [data-i18n=saveUnsupported]').isVisible(),
      true,
    );
    assert.equal(await unavailable.locator('#downloads-restore').isDisabled(), true);
    if (missing === 'picker') {
      await unavailable.evaluate(() => (document.documentElement.style.zoom = '200%'));
      assert.match(
        await unavailable.locator('#downloads-panel').ariaSnapshot(),
        /arkvoryctl download/,
      );
      assert.equal(
        await unavailable.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    assert.deepEqual(requests, []);
    await unavailable.close();
  }
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  // Use real OPFS handles for final destinations; bypass only the OS file picker.
  await page.addInitScript(() => {
    let sequence = 0;
    window.showSaveFilePicker = async () => {
      if (window.cancelSave) {
        window.cancelSave = false;
        throw new DOMException('Cancelled', 'AbortError');
      }
      const root = await navigator.storage.getDirectory();
      const file = await root.getFileHandle(`test-destination-${sequence++}`, { create: true });
      const writer = await file.createWritable();
      await writer.write('previous destination');
      await writer.close();
      return file;
    };
  });
  await page.goto(`${address}/console/`);
  await chooseLanguage(page, 'en');
  await fillKey(page, f.headers.authorization.slice(7));
  await page.locator('#connect-submit').click();
  await signedIn(page);
  await page.locator('#artifacts button').first().click();
  // Keyboard presses can target a hidden element while annotations and permissions load.
  await page.locator('#artifact-actions #download').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#download').isEnabled(), true);
  assert.equal(await page.locator('#editor [data-i18n=saveUnsupported]').isVisible(), false);
  await page.evaluate(() => (window.cancelSave = true));
  await page.locator('#download').press('Enter');
  await page.waitForFunction(() => window.cancelSave === false);
  assert.equal(await page.locator('#download-rows tr').count(), 0);
  assert.equal(await page.locator('#editor').isVisible(), true);
  // Limit this test origin's real OPFS quota below a segment, then release space and retry.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: address, quotaSize: 1024 ** 2 });
  await page.locator('#download').press('Enter');
  await page.locator('#download-rows [data-i18n=downloadDiskFull]').waitFor({ timeout: 15000 });
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: address });
  await cdp.detach();
  await page.locator('#download-rows button[data-i18n=downloadResume]').press('Enter');
  await page.getByRole('cell', { name: '8 MiB written', exact: true }).waitFor({ timeout: 15000 });
  await page
    .locator('#download-rows tr')
    .first()
    .getByRole('button', { name: 'Pause', exact: true })
    .click();
  await page.getByRole('cell', { name: 'Paused', exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() =>
      document.activeElement.matches('#download-rows button:not(:disabled)'),
    ),
    true,
    'Pausing a row preserves focus on an available action',
  );
  assert.equal(
    await page.evaluate(
      async () =>
        await (
          await (await navigator.storage.getDirectory()).getFileHandle('test-destination-0')
        )
          .getFile()
          .then((file) => file.text()),
    ),
    'previous destination',
  );
  const savedSession = await page.evaluate(() =>
    sessionStorage.getItem('arkvory.download.session'),
  );
  const receipts = await page.evaluate(async (session) => {
    const folder = await (
      await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle('arkvory-download-staging-v1')
    ).getDirectoryHandle(session);
    const values = [];
    for await (const [name, handle] of folder.entries())
      if (handle.kind === 'file' && name.endsWith('.json'))
        values.push(await (await handle.getFile()).text());
    return values.join('');
  }, savedSession);
  assert.equal(receipts.includes(f.headers.authorization.slice(7)), false);
  const ranges = [];
  page.on('request', (request) => {
    if (request.method() === 'GET' && request.url().includes('/content'))
      ranges.push(request.headers().range);
  });
  await page.reload();
  // Same browser storage must not disclose another principal's saved queue.
  await fillKey(page, f.readerHeaders.authorization.slice(7));
  await page.locator('#connect-submit').click();
  await signedIn(page);
  await openPage(page, 'downloads');
  await page.locator('#downloads-restore').click();
  await page.locator('#download-status[data-i18n=downloadRestoreEmpty]').waitFor();
  assert.equal(await page.locator('#download-rows tr').count(), 0);
  await fillKey(page, f.headers.authorization.slice(7));
  await page.locator('#connect-submit').click();
  await signedIn(page);
  // What the reload interrupted comes back by itself.
  await openPage(page, 'downloads');
  await page.locator('#download-status[data-i18n=downloadRestoreReady]').waitFor();
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem('arkvory.download.session')),
    savedSession,
  );
  assert.equal(await page.locator('#download-rows tr').count(), 1);
  await page.getByRole('cell', { name: '8 MiB written', exact: true }).waitFor();
  assert.equal(await page.locator('#downloads-resume').isDisabled(), true);
  await page
    .locator('#download-rows tr')
    .first()
    .getByRole('button', { name: 'Resume / retry', exact: true })
    .click();
  await page
    .getByRole('cell', { name: 'Verified and saved', exact: true })
    .waitFor({ timeout: 20000 });
  const actual = await page.evaluate(async () => {
    const file = await (
      await (await navigator.storage.getDirectory()).getFileHandle('test-destination-0')
    ).getFile();
    return {
      size: file.size,
      hash: [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join(''),
    };
  });
  assert.ok(ranges.some((range) => range === 'bytes=8388608-16777215'));
  assert.equal(actual.size, bytes.length);
  assert.equal(actual.hash, createHash('sha256').update(bytes).digest('hex'));
  await page.locator('#downloads-clear-finished').click();
  await page.locator('#download-empty').waitFor();
  assert.equal(
    await page.locator('#downloads-back').evaluate((node) => node === document.activeElement),
    true,
    'Clearing completed rows moves the focus to the way out of the empty queue',
  );
  // Reload an active transfer without pausing: only closed segments may be recovered.
  await openPage(page, 'catalog');
  await page.locator('#artifacts button').first().click();
  await page.locator('#download').click();
  await page.getByRole('cell', { name: '8 MiB written', exact: true }).waitFor({ timeout: 15000 });
  await page.reload();
  await fillKey(page, f.headers.authorization.slice(7));
  await page.locator('#connect-submit').click();
  await signedIn(page);
  // What the reload interrupted comes back by itself.
  await openPage(page, 'downloads');
  await page.locator('#download-status[data-i18n=downloadRestoreReady]').waitFor();
  await page.getByRole('cell', { name: '8 MiB written', exact: true }).waitFor();
  await page
    .locator('#download-rows tr')
    .first()
    .getByRole('button', { name: 'Resume / retry', exact: true })
    .click();
  await page
    .getByRole('cell', { name: 'Verified and saved', exact: true })
    .waitFor({ timeout: 20000 });
  const recoveredHash = await page.evaluate(async () => {
    const file = await (
      await (await navigator.storage.getDirectory()).getFileHandle('test-destination-0')
    ).getFile();
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  });
  assert.equal(recoveredHash, createHash('sha256').update(bytes).digest('hex'));
  // Who downloads again before looking at the queue finds the interrupted one in it as well.
  await openPage(page, 'catalog');
  await page.locator('#artifacts button').first().click();
  await page.locator('#download').click();
  await page.getByRole('cell', { name: '8 MiB written', exact: true }).waitFor({ timeout: 15000 });
  await openPage(page, 'catalog');
  await page.reload();
  await fillKey(page, f.headers.authorization.slice(7));
  await page.locator('#connect-submit').click();
  await signedIn(page);
  await page.locator('#artifacts button').first().click();
  await page.locator('#download').click();
  await page.locator('#download-rows [data-i18n=downloadRestored]').waitFor();
  assert.equal(await page.locator('#download-rows tr').count(), 2);
  await page
    .getByRole('cell', { name: 'Verified and saved', exact: true })
    .waitFor({ timeout: 20000 });
  await page.locator('#downloads-clear-waiting').click();
  await page.locator('#downloads-clear-waiting').waitFor({ state: 'hidden' });
  await page.locator('#downloads-clear-finished').click();
  await page.locator('#download-empty').waitFor();
  await openPage(page, 'catalog');
  // Hold a real annotation request until the user has left the catalog. A late response
  // should prepare the selection for Metadata without pulling focus out of Downloads.
  const release = Promise.withResolvers();
  await page.route(
    '**/annotations',
    async (route) => {
      await release.promise;
      await route.continue();
    },
    { times: 1 },
  );
  try {
    const loading = page.waitForRequest('**/annotations');
    await page.locator('#artifacts button').first().click();
    await loading;
    await openPage(page, 'downloads');
    await page.locator('.queue-settings > summary').click();
    await page.locator('#downloads-hold').focus();
  } finally {
    release.resolve();
  }
  await page.locator('#editor:not([hidden])').waitFor({ state: 'attached' });
  assert.equal(await page.evaluate(() => location.hash), '#/downloads');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'downloads-hold');
  // Hold an empty queue, enqueue two selected files, then cancel only waiting entries.
  await page.locator('#downloads-hold').click();
  await page.locator('#download-held').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'downloads-resume');
  const queued = (count) =>
    page.waitForFunction(
      (rows) => document.querySelectorAll('#download-rows tr').length === rows,
      count,
    );
  await openPage(page, 'metadata');
  await page.locator('#download').click();
  await page.locator('#downloads-panel').waitFor();
  await queued(1);
  // The queue opens by itself, but not over a page the person has gone to meanwhile.
  await openPage(page, 'metadata');
  await page.evaluate(() => {
    document.querySelector('#download').click();
    document.querySelector('[data-nav=history]').click();
  });
  await queued(2);
  assert.equal(await page.locator('#history-panel').isVisible(), true);
  await openPage(page, 'downloads');
  // New jobs respect the explicitly paused queue.
  assert.equal(await page.locator('#download-held').isVisible(), true);
  assert.equal(await page.locator('#downloads-pause').isVisible(), false);
  await page.waitForFunction(
    () => !document.querySelector('#download-rows')?.textContent.includes('Saving checkpoint'),
  );
  await page.locator('#downloads-clear-waiting').click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#download-rows tr')].every((row) =>
      row.textContent.includes('Cancelled'),
    ),
  );
  for (const theme of ['light', 'dark']) {
    await chooseTheme(page, theme);
    for (const language of ['en', 'ru']) {
      await chooseLanguage(page, language);
      await page.setViewportSize({ width: language === 'en' ? 1440 : 390, height: 1000 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
      await mkdir('test-results', { recursive: true });
      await page.screenshot({
        path: `test-results/downloads-${theme}-${language}.png`,
        fullPage: true,
      });
    }
  }
  const originalSession = await page.evaluate(async () => {
    const root = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle('arkvory-download-staging-v1');
    const names = [];
    for await (const [name] of root.entries()) names.push(name);
    const own = names[0],
      live = await root.getDirectoryHandle(own);
    const marker = await (
      await live.getFileHandle('live-marker', { create: true })
    ).createWritable();
    await marker.write('keep');
    await marker.close();
    await root.getDirectoryHandle('session-00000000-0000-0000-0000-000000000000', { create: true });
    return own;
  });
  const openOther = async () => {
    const other = await page.context().newPage();
    await other.addInitScript(() => {
      window.showSaveFilePicker = async () =>
        (await navigator.storage.getDirectory()).getFileHandle(`other-${crypto.randomUUID()}`, {
          create: true,
        });
    });
    await other.goto(`${address}/console/`);
    await chooseLanguage(other, 'en');
    await fillKey(other, f.headers.authorization.slice(7));
    await other.locator('#connect-submit').click();
    await other.locator('#artifacts button').first().click();
    await other.locator('#editor').waitFor();
    await openPage(other, 'downloads');
    await other.locator('.queue-settings > summary').click();
    await other.locator('#downloads-hold').click();
    await openPage(other, 'metadata');
    await other.locator('#download').click();
    await other.getByRole('cell', { name: 'Waiting', exact: true }).waitFor();
    return other;
  };
  const sessions = () =>
    page.evaluate(async () => {
      const root = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle('arkvory-download-staging-v1');
      const names = [];
      for await (const [name] of root.entries()) names.push(name);
      return names;
    });
  const other = await openOther(),
    active = await sessions();
  assert.equal(active.length, 2);
  assert.ok(active.includes(originalSession));
  assert.ok(!active.includes('session-00000000-0000-0000-0000-000000000000'));
  const abandoned = active.find((name) => name !== originalSession);
  await other.close();
  const next = await openOther(),
    reclaimed = await sessions();
  assert.equal(reclaimed.length, 3);
  assert.ok(reclaimed.includes(originalSession));
  assert.ok(reclaimed.includes(abandoned)); // Recent recoverable receipts survive the document/lock gap.
  await next.close();
  assert.deepEqual(errors, []);
  console.log(
    'PASS browser download: missing APIs, picker cancel, OPFS quota and retry, pause/reload, identity-isolated recovery, Range resume, verified commit, clearing waiting, RU/EN, light/dark, 390px/1440px',
  );
} finally {
  await browser.close();
  for (const close of cleanup.reverse()) await close();
}

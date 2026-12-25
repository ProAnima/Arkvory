import assert from 'node:assert/strict';
import { base } from '../integration/fixture.mjs';
import { chooseLanguage } from './language.mjs';
import { connectWithKey } from './session.mjs';
import { openPage, signedIn } from './shell.mjs';

/** Whether closing the tab now would ask first. */
const holdsTab = (page) =>
  page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });

const choose = (page, name, content) =>
  page
    .locator('#file')
    .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });

/** Drags a file of the computer over the page as a mouse would, and drops it when asked to. */
const drag = (page, name, { drop, own = false }) =>
  page.evaluate(
    ([file, release, ownPicture]) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['dropped'], file, { type: 'text/plain' }));
      const send = (type) =>
        document
          .querySelector('main')
          .dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
      // A picture of the page itself comes with a start and an end of its own.
      if (ownPicture) send('dragstart');
      send('dragover');
      if (release) send('drop');
      if (ownPicture) send('dragend');
      return dataTransfer.dropEffect;
    },
    [name, drop, own],
  );

/** A file may be dropped on any page: the console says where it goes and shows the upload. */
async function exerciseDropAnywhere(page, go) {
  await go('packages');
  const veil = page.locator('#drop-veil');
  assert.equal(await veil.isVisible(), false);
  await drag(page, 'arkvory.svg', { drop: true, own: true });
  assert.equal(await page.locator('#packages-panel').isVisible(), true, 'the logo is no upload');
  await drag(page, 'dropped.txt', { drop: false });
  await veil.waitFor();
  assert.match(await veil.innerText(), /releases/);
  await drag(page, 'dropped.txt', { drop: true });
  await page.locator('#upload-panel').waitFor();
  assert.equal(await veil.isVisible(), false);
  await page.locator('#upload-results li', { hasText: 'dropped.txt' }).waitFor();
  await page.waitForFunction(() => !document.querySelector('#logout').disabled);
}

/** Without the right to write nothing offers an upload, and a dropped file goes nowhere. */
export async function exerciseReadOnly(browser, origin, f) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  try {
    const sent = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET' && request.url().includes('/uploads'))
        sent.push(request.url());
    });
    await page.goto(`${origin}/console/`);
    await chooseLanguage(page, 'en');
    await connectWithKey(page, f.readerHeaders.authorization.slice(7));
    await signedIn(page);
    await openPage(page, 'catalog');
    await page.locator('#artifacts tr').first().waitFor();
    assert.equal(await page.locator('#heading-upload').isVisible(), false);
    await drag(page, 'refused.txt', { drop: false });
    assert.equal(await page.locator('#drop-veil').isVisible(), false);
    await drag(page, 'refused.txt', { drop: true });
    assert.equal(await page.locator('#catalog-panel').isVisible(), true);
    await openPage(page, 'upload');
    await page.locator('#upload-read-only').waitFor();
    assert.equal(await page.locator('#upload').isVisible(), false);
    assert.deepEqual(sent, []);
    console.log('PASS read-only access: no upload is offered and a dropped file is not sent');
  } finally {
    await page.close();
  }
}

/**
 * One action uploads a file: choosing it. A pause keeps what is needed to go on, "Continue" sends
 * the rest, and only a confirmed publication clears the form for the next file.
 */
export async function exerciseUpload(page, f, go) {
  await go('upload');
  // Delay the real request, without mocking its response, to inspect the in-flight UI.
  let releaseUpload;
  const uploadGate = new Promise((resolve) => {
    releaseUpload = resolve;
  });
  let finishInterception;
  const interceptionFinished = new Promise((resolve) => {
    finishInterception = resolve;
  });
  await page.route('**/uploads/*/parts/0', async (route) => {
    await uploadGate;
    await route.abort('aborted');
    finishInterception();
  });
  await Promise.all([
    page.waitForRequest(
      (request) => request.method() === 'PUT' && request.url().endsWith('/parts/0'),
    ),
    choose(page, 'ui-upload.txt', 'uploaded through console'),
  ]);
  // Neither the repository nor the account changes under a transfer that is running.
  assert.equal(await page.locator('#repository').isDisabled(), true);
  assert.equal(await page.locator('#repository-select').isDisabled(), true);
  assert.equal(await page.locator('#logout').isDisabled(), true);
  assert.equal(await page.locator('#cancel').isEnabled(), true);
  assert.equal(await page.locator('#upload-submit').isVisible(), false);
  assert.equal(await holdsTab(page), true, 'an active upload holds the tab');
  const pausedUpload = await page.locator('#upload-id').inputValue();
  await page.locator('#cancel').click();
  await page.locator('#transfer-status[data-i18n=paused][data-tone=info]').waitFor();
  assert.equal(await page.locator('#upload-id').inputValue(), pausedUpload);
  assert.notEqual(pausedUpload, '');
  releaseUpload();
  await interceptionFinished;
  await page.unroute('**/uploads/*/parts/0');
  // An urgent file goes past the paused one, which keeps its own upload and waits for a word.
  const results = page.locator('#upload-results li');
  await go('packages');
  await drag(page, 'urgent.txt', { drop: true });
  await results.filter({ hasText: 'urgent.txt' }).waitFor();
  await page.locator('#transfer-status[data-i18n=paused]').waitFor();
  assert.equal(await page.locator('#transfer-file').textContent(), 'ui-upload.txt');
  assert.equal(await page.locator('#upload-id').inputValue(), pausedUpload);
  assert.equal(await results.count(), 1);
  await page.waitForFunction(() => !document.querySelector('#logout').disabled);
  await page.locator('#upload-submit').click();
  await results.filter({ hasText: 'ui-upload.txt' }).waitFor();
  // Publication succeeds before the catalog refresh releases the connection controls.
  await page.waitForFunction(() => !document.querySelector('#logout').disabled);
  assert.equal(await page.locator('#repository').isDisabled(), false);
  assert.equal(await page.locator('#upload-id').inputValue(), '');
  assert.equal(await page.locator('#idempotency').inputValue(), '');
  const keys = new Set();
  const ids = new Set();
  for (const [name, content] of [
    ['A.txt', 'abc'],
    ['B.txt', 'xyz'],
    ['B.txt', 'XYZ'],
    ['empty.txt', ''],
  ]) {
    const [created] = await Promise.all([
      page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().endsWith('/uploads'),
      ),
      choose(page, name, content),
    ]);
    const { id } = await created.json();
    const key = await created.request().headerValue('idempotency-key');
    assert.ok(key && !keys.has(key));
    keys.add(key);
    assert.ok(id && !ids.has(id));
    ids.add(id);
    await page.waitForFunction(
      (count) =>
        !document.querySelector('#logout').disabled &&
        document.querySelectorAll('#upload-results li').length === count,
      ids.size + 2,
    );
    // The newest is first and opens the file it names.
    assert.equal(await results.first().locator('button').textContent(), name);
    assert.equal(await page.locator('#upload-id').inputValue(), '');
    assert.equal(await page.locator('#idempotency').inputValue(), '');
    const downloaded = await f.app.inject({
      method: 'GET',
      url: `${base}/artifacts/${id}/content`,
      headers: f.headers,
    });
    assert.equal(downloaded.statusCode, 200);
    assert.deepEqual(downloaded.rawPayload, Buffer.from(content));
  }
  // An upload ID with another file is refused; "New upload" forgets both.
  await page.locator('#upload .resume-settings summary').click();
  await page.locator('#upload-id').fill([...ids][0]);
  await choose(page, 'A.txt', 'xyz');
  await page.locator('#transfer-status[data-i18n=mismatch]').waitFor();
  await page.locator('#new-upload').click();
  assert.equal(await page.locator('#upload-id').inputValue(), '');
  await page.locator('#upload .resume-settings summary').click();
  assert.equal(await holdsTab(page), false, 'completed transfers do not trap navigation');
  await exerciseDropAnywhere(page, go);
  await results.filter({ hasText: 'ui-upload.txt' }).locator('button').click();
  await page.locator('#selected-name', { hasText: 'ui-upload.txt' }).waitFor();
  console.log(
    'PASS upload: starts by itself, pause and continue, several files, wrong file, dropped',
  );
}

import assert from 'node:assert/strict';
import { base } from '../integration/fixture.mjs';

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
  await page.locator('#upload-submit').click();
  const results = page.locator('#upload-results li');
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
      ids.size + 1,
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
  await results.last().locator('button').click();
  await page.locator('#selected-name', { hasText: 'ui-upload.txt' }).waitFor();
  console.log('PASS upload: starts by itself, pause and continue, several files, wrong file');
}

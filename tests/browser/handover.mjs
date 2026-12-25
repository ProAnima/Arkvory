// One browser, two people and two repositories: nothing of one person is left for the next, and
// what somebody has not finished waits for them wherever they look in between.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ArkvoryClient } from '@proanima/arkvory-sdk';
import { chooseLanguage } from './language.mjs';
import { connectWithKey } from './session.mjs';
import { fileRow, openPage, openSignIn, signedIn, signOut } from './shell.mjs';

const file = (name, content = name) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(content),
});
const PARTS = '**/uploads/*/parts/0';
const uploadedNames = (page) => page.locator('#upload-results button').allTextContents();

async function signIn(page, person) {
  await openSignIn(page);
  await page.locator('#login-name').fill(person.name);
  await page.locator('#login-password').fill(person.password);
  await page.locator('#login button.primary').click();
  await signedIn(page);
  await page.locator('#artifacts tr').first().waitFor();
}

/** Chosen together, files go one after another; a pause keeps the one on its way and the rest. */
async function exerciseSeveralFiles(page) {
  await openPage(page, 'upload');
  await page.locator('#file').setInputFiles([file('one.txt'), file('two.txt'), file('three.txt')]);
  await page.waitForFunction(() => document.querySelectorAll('#upload-results li').length === 3);
  await page.locator('#transfer').waitFor({ state: 'hidden' });
  assert.deepEqual(await uploadedNames(page), ['three.txt', 'two.txt', 'one.txt']);
  await page.waitForFunction(() => !document.querySelector('#logout').disabled);

  await page.route(PARTS, (route) => route.abort('connectionfailed'));
  const sent = page.waitForRequest((request) => request.url().endsWith('/parts/0'));
  await page.locator('#file').setInputFiles([file('four.txt'), file('five.txt')]);
  await sent;
  assert.equal(await page.locator('#transfer-file').textContent(), 'four.txt');
  assert.equal(await page.locator('#transfer-left').getAttribute('data-param-count'), '1');
  await page.locator('#cancel').click();
  await page.locator('#transfer-status[data-i18n=paused]').waitFor();
  await page.unroute(PARTS);
}

async function exerciseTwoPeople(page, client) {
  const people = [];
  const group = await client.createAccessGroup('ui-shift');
  await client.setGroupGrant(group.id, 'releases', 'write');
  for (const name of ['ui-morning', 'ui-evening']) {
    const password = randomUUID();
    const account = await client.createUser(name, password);
    await client.setGroupMember(group.id, account.id, true);
    people.push({ name, password });
  }
  const [morning, evening] = people;
  await signIn(page, morning);
  await exerciseSeveralFiles(page);
  await openPage(page, 'account');
  const typed = page.locator('#current-password');
  await typed.fill('typed-and-never-sent');
  await page
    .locator('#change-password .password-field', { has: typed })
    .getByRole('button', { name: 'Show the password' })
    .click();
  assert.equal(await typed.getAttribute('type'), 'text');
  await signOut(page);
  assert.equal(await typed.inputValue(), '', 'a typed password leaves with the person');
  assert.equal(await typed.getAttribute('type'), 'password');

  // The same person goes on where they stopped.
  await signIn(page, morning);
  await openPage(page, 'upload');
  assert.equal(await page.locator('#transfer-file').textContent(), 'four.txt');
  await page.locator('#upload-submit').click();
  await page.waitForFunction(() => document.querySelectorAll('#upload-results li').length === 5);
  assert.deepEqual((await uploadedNames(page)).slice(0, 2), ['five.txt', 'four.txt']);
  await page.waitForFunction(() => !document.querySelector('#logout').disabled);
  await signOut(page);

  await signIn(page, evening);
  await openPage(page, 'upload');
  assert.deepEqual(await uploadedNames(page), [], 'no names of files of another person');
  assert.equal(await page.locator('#transfer').isVisible(), false);
  assert.equal(await page.locator('#upload-id').inputValue(), '');
  await signOut(page);
}

/** What the pages offer follows the repository that is chosen, not the one before it. */
async function exerciseRightsFollow(page, client) {
  const group = await client.createAccessGroup('ui-mixed');
  await client.setGroupGrant(group.id, 'releases', 'write');
  await client.setGroupGrant(group.id, 'nightly', 'read');
  const person = { name: 'ui-both', password: randomUUID() };
  const account = await client.createUser(person.name, person.password);
  await client.setGroupMember(group.id, account.id, true);
  await signIn(page, person);
  const list = page.locator('#repository-select');
  const refused = page.locator('#upload-read-only');
  const form = page.locator('#upload');
  await openPage(page, 'upload');
  await form.waitFor();
  await list.selectOption('nightly');
  await refused.waitFor();
  assert.equal(await form.isVisible(), false);
  await list.selectOption('releases');
  await form.waitFor();
  assert.equal(await refused.isVisible(), false);

  // The history starts anew in another repository, and a path nobody has says so.
  await openPage(page, 'history');
  await page.locator('#history-path').fill('nobody-has-this');
  await page.locator('#history-files-note[data-i18n=historyNoPath]').waitFor();
  await list.selectOption('nightly');
  assert.equal(await page.locator('#history-path').inputValue(), '');
  await page.locator('#history-none').waitFor();
  assert.equal(await page.locator('#history-files-note').isVisible(), false);
  await list.selectOption('releases');
  await signOut(page);
}

async function exerciseTwoRepositories(page, f, client, id) {
  const { principal } = f.config.keys[0];
  const { repositories } = principal;
  principal.repositories = ['releases', 'nightly'];
  try {
    const other = await client.create('nightly', randomUUID(), {
      name: 'nightly.txt',
      size: '0',
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      labels: [],
      metadata: {},
    });
    await client.resume('nightly', other.id, new Blob([]));
    await connectWithKey(page, f.headers.authorization.slice(7));
    await signedIn(page);
    await fileRow(page, id).waitFor();

    // Unsaved words stay while the person looks at another page and comes back through the list.
    await fileRow(page, id).locator('button').first().click();
    await page.locator('#build-attachments').waitFor();
    const labels = page.locator('#labels');
    const before = await labels.inputValue();
    await labels.fill('not-saved-yet');
    await openPage(page, 'packages');
    await openPage(page, 'catalog');
    await fileRow(page, id).locator('button').first().click();
    await page.locator('#metadata-panel').waitFor();
    assert.equal(await labels.inputValue(), 'not-saved-yet');
    // Nothing unsaved: the file is read again.
    await labels.fill(before);
    await openPage(page, 'catalog');
    const read = page.waitForResponse((response) => response.url().endsWith('/annotations'));
    await fileRow(page, id).locator('button').first().click();
    await read;
    await page.locator('#build-attachments').waitFor();

    await openPage(page, 'upload');
    await page.locator('#file').setInputFiles(file('at-home.txt'));
    const uploaded = page.locator('#upload-results button', { hasText: 'at-home.txt' });
    await uploaded.waitFor();
    await page.waitForFunction(() => !document.querySelector('#repository-select').disabled);
    // The arrows go through the repositories one after another: the list keeps the focus.
    const list = page.locator('#repository-select');
    await list.focus();
    await list.selectOption('nightly');
    assert.equal(await page.locator('#repository').inputValue(), 'nightly');
    assert.equal(await list.evaluate((node) => node === document.activeElement), true);
    // An uploaded file opens from the repository it went to, whatever is chosen by now.
    await uploaded.click();
    await page.locator('#selected-name', { hasText: 'at-home.txt' }).waitFor();
    assert.equal(await page.locator('#repository').inputValue(), 'releases');

    // A dead link into another repository says so over the files of that repository.
    await page.evaluate(
      (missing) => (location.hash = `#/artifact/nightly/${missing}`),
      randomUUID(),
    );
    await page.locator('#artifacts tr', { hasText: 'nightly.txt' }).waitFor();
    await page.locator('#status[data-i18n=routeArtifactMissing][data-tone=error]').waitFor();
    assert.equal(await page.locator('#catalog-panel').isVisible(), true);
    await signOut(page);
  } finally {
    principal.repositories = repositories;
  }
}

export async function exerciseHandover(browser, origin, f, id) {
  const client = new ArkvoryClient(origin, () => f.headers.authorization.slice(7));
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/console/`);
    await chooseLanguage(page, 'en');
    await exerciseTwoPeople(page, client);
    await exerciseRightsFollow(page, client);
    await exerciseTwoRepositories(page, f, client, id);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
  console.log(
    'PASS handover: several files in turn, nothing of one person for the next, unsaved words stay, two repositories',
  );
}

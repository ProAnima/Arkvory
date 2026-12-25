// An answer that comes after the person went on: it must not reach the screen of another artifact,
// another repository or another person.
import assert from 'node:assert/strict';
import {
  assertCleared,
  listing,
  openConsole,
  openRow,
  press,
  requests,
  signIn,
  type,
  view,
} from './console-probe.mjs';

const releases = 'repositories/releases';
const value = (page, id) => page.locator(`#${id}`).inputValue();
const status = (page) => page.locator('#status').getAttribute('data-i18n');

/** Alpha is being read when the person opens beta; every point where alpha may be waited for. */
async function lateArtifact(browser, { origin, editor, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  await signIn(console_, editor);
  await console_.after(view('packages'));
  const listed = openRow('alpha');
  const packaged = () => press(page.locator('#package-rows button').first());
  // The operations of the repository are read to their end before the console looks again.
  const operations = ['GET operations?repository=releases&after&limit=100'];
  for (const [late, open, rest = []] of [
    [`GET ${releases}/artifacts/alpha`, packaged], // its name
    [`GET ${releases}/artifacts/alpha/annotations`, listed, operations],
    [`GET operations?repository=releases&limit=100`, listed, operations],
    [`GET operations?repository=releases&after=*`, listed],
    [`GET ${releases}/artifacts/alpha`, listed], // its summary
    [`GET ${releases}/artifacts/alpha/attachments`, listed],
  ]) {
    const letGo = await console_.hold(late);
    await console_.after(open);
    await console_.after(openRow('beta'));
    assert.deepEqual(requests(await letGo()), rest, late);
    assert.equal(await value(page, 'selected'), names.beta, late);
    assert.equal(await page.locator('#selected-name').textContent(), 'beta.upack', late);
    // The deletion panel remembers the artifact it was opened for.
    const inspected = await console_.after(() => press(page.locator('#deletion-inspect')));
    assert.deepEqual(requests(inspected), [`GET ${releases}/artifacts/beta/deletion`], late);
  }
  // The repository or the person changes instead: the artifact stays off the cleared page.
  for (const [field, text] of [
    ['repository', 'nightly'],
    ['token', 'another'],
  ]) {
    await page.locator('#repository').evaluate((node) => (node.value = 'releases'));
    await signIn(console_, editor);
    const letGo = await console_.hold('GET operations?repository=releases&after=*');
    await console_.after(listed);
    await console_.after(type(field, text));
    assert.deepEqual(requests(await letGo()), [], field);
    await assertCleared(page, field);
  }
  await console_.close();
}

/** Two searches at once, and a search that outlives its repository. */
async function lateList(browser, { origin, editor, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  const busy = () => page.locator('#catalog-panel').getAttribute('aria-busy');
  const search = (text) => async () => {
    await page.locator('#query').fill(text);
    // The button waits for the first answer; the form itself does not.
    await page.locator('#search').evaluate((form) => form.requestSubmit());
  };
  await signIn(console_, editor);
  const first = await console_.hold(`GET ${releases}/search?q=alpha*`);
  const second = await console_.hold(`GET ${releases}/search?q=beta*`);
  await console_.after(search('alpha'));
  await console_.after(search('beta'));
  await first();
  assert.equal(await busy(), 'true', 'the newer search is still under way');
  assert.equal(await page.locator('#artifacts tr').count(), 3);
  await second();
  assert.equal(await busy(), null);
  assert.deepEqual(await page.locator('.artifact-name').allTextContents(), ['beta.upack']);

  // The rows, or what the credential may do with them, come after the repository was left.
  for (const answer of [`GET ${releases}/search?q=alpha*`, listing('releases')[1]]) {
    await page.locator('#repository').evaluate((field) => (field.value = 'releases'));
    await signIn(console_, editor);
    const late = await console_.hold(answer);
    await console_.after(search('alpha'));
    await console_.after(type('repository', 'nightly'));
    await assertCleared(page);
    assert.deepEqual(requests(await late()), []);
    await assertCleared(page);
  }

  // A search that fails is told about while it is the one awaited, not after that.
  for (const awaited of [true, false]) {
    await page.locator('#repository').evaluate((field) => (field.value = 'releases'));
    await signIn(console_, editor);
    const lost = await console_.hold(`GET ${releases}/search?q=alpha*`);
    await console_.after(search('alpha'));
    if (!awaited) await console_.after(type('repository', 'nightly'));
    const before = await status(page);
    await lost('lost');
    assert.equal((await status(page)) !== before, awaited);
    assert.equal(await busy(), null);
  }
  await console_.close();
}

/** A repository chosen on another page answers after another person or repository took the card. */
async function lateChoice(browser, { origin, administrator, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  for (const late of ['GET repositories/nightly/mirror', 'GET repositories/nightly/search*'])
    for (const [field, text] of [
      ['token', 'another'],
      ['repository', 'releases'],
    ]) {
      await signIn(console_, administrator);
      await console_.after(view('mirrors'));
      const letGo = await console_.hold(late);
      const asked = await console_.after(() =>
        press(page.locator('#mirrors-rows button', { hasText: 'nightly' })),
      );
      const searched = requests(asked).some((step) => step.includes('/search'));
      assert.equal(searched, late.includes('/search'), 'the list waits for the panels');
      await console_.after(type(field, text));
      const steps = await letGo();
      assert.deepEqual(requests(steps), [], `${late}, another ${field}`);
      assert.equal(steps.includes('dom page-title'), false);
      assert.equal(await page.locator('#mirror-state').getAttribute('hidden'), '');
      // Another repository is still the same person: only the files have to go.
      const entry = await page.locator('#admin-nav').getAttribute('hidden');
      assert.equal(entry, field === 'token' ? '' : null, `${late}, another ${field}`);
    }
  await console_.close();
}

/** The credential changes while the server still says whose it was, or the form is sent again. */
async function lateSignIn(browser, { origin, administrator, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  const letGo = await console_.hold('GET auth/me');
  await signIn(console_, administrator);
  const submit = page.locator('#connect-submit');
  assert.equal(await submit.isDisabled(), true);
  await console_.after(type('token', 'another'));
  assert.equal(await submit.isDisabled(), false, 'a corrected key can be sent at once');
  assert.deepEqual(requests(await letGo()), []);
  assert.equal(await page.locator('html').getAttribute('data-session'), 'none');
  assert.equal(await page.locator('#admin-nav').getAttribute('hidden'), '');

  const earlier = await console_.hold('GET auth/me');
  await signIn(console_, administrator);
  assert.deepEqual(requests(await console_.after(() => press(submit))), [], 'one press is enough');
  await console_.after(type('token', administrator));
  const again = await console_.after(() => press(submit));
  assert.equal(requests(again).filter((step) => step.includes('/search')).length, 1);
  assert.deepEqual(requests(await earlier()), []);
  await console_.close();
}

/** Labels are saved while the person goes on to beta, then while the page is cleared. */
async function lateSave(browser, { origin, editor, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  const save = page.locator('#annotation-save');
  await signIn(console_, editor);
  for (const next of [openRow('beta'), type('repository', 'nightly')]) {
    await console_.after(openRow('alpha'));
    const letGo = await console_.hold(`PUT ${releases}/artifacts/alpha/annotations`);
    await console_.after(() => press(save));
    assert.equal(await save.isDisabled(), true);
    await console_.after(next);
    const before = [await status(page), await save.isDisabled()];
    await letGo();
    assert.deepEqual([await status(page), await save.isDisabled()], before);
  }
  await console_.close();
}

/** An upload in flight: no other repository can be chosen, and Disconnect pauses it. */
async function runningUpload(browser, { origin, editor, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  // A chosen file starts by itself.
  const upload = (name) =>
    page
      .locator('#file')
      .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(name) });
  await signIn(console_, editor);
  const published = requests(await console_.after(() => upload('delta.txt')));
  const again = [...listing('releases'), `GET ${releases}/mirror`];
  assert.deepEqual(published.slice(-again.length), again, 'the list is read again');
  const results = page.locator('#upload-results button');
  assert.deepEqual(await results.allTextContents(), ['delta.txt']);

  await console_.after(view('repositories'));
  const letGo = await console_.hold(`PUT ${releases}/uploads/*`);
  await console_.after(() => upload('epsilon.txt'));
  const chosen = await console_.after(() =>
    press(page.locator('[data-repository-id=nightly] button[data-i18n=repositoryOpen]')),
  );
  assert.deepEqual(requests(chosen), []);
  assert.equal(await value(page, 'repository'), 'releases');
  // The button is off during an upload; the console stops the transfer all the same.
  await page.locator('#logout').evaluate((button) => (button.disabled = false));
  await console_.after(() => press(page.locator('#logout')));
  await letGo();
  assert.equal(await page.locator('#transfer-status').getAttribute('data-i18n'), 'paused');
  await console_.close();
}

/** A deleted and a moved artifact leave the page, and the list is read again. */
async function goneArtifacts(browser, { origin, editor, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  const list = [...listing('releases'), `GET ${releases}/mirror`];
  const left = async () => {
    assert.equal(await value(page, 'selected'), '');
    assert.equal(await page.locator('#catalog-panel').isVisible(), true);
  };
  await signIn(console_, editor);
  await console_.after(openRow('spare'));
  await console_.after(() => press(page.locator('#deletion-inspect')));
  await page.locator('#deletion-confirm').evaluate((field, id) => {
    field.value = id;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }, names.spare);
  const deleted = await console_.after(() => press(page.locator('#deletion-submit')));
  assert.deepEqual(requests(deleted).slice(1), list);
  assert.equal(await status(page), 'deletionDone');
  await left();

  await console_.after(openRow('beta'));
  await page.locator('#promote-move').evaluate((box) => (box.checked = true));
  const moved = await console_.after(() =>
    press(page.locator('#promote-form button[data-i18n=promoteSubmit]')),
  );
  assert.deepEqual(requests(moved).slice(1), list);
  await left();
  await console_.close();
}

export async function exerciseLateAnswers(browser, data) {
  await lateArtifact(browser, data);
  await lateList(browser, data);
  await lateChoice(browser, data);
  await lateSignIn(browser, data);
  await lateSave(browser, data);
  await runningUpload(browser, data);
  // Last: artifacts of the other scenarios leave the repository.
  await goneArtifacts(browser, data);
}

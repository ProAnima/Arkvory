// The order in which the console makes its parts, asks the server and clears the screens, and what
// a late answer may still change (docs/APPLICATION_CONTRACT.md, step V2.3). Real API and database;
// the page only gets the answers one at a time, see console-probe.mjs.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { serviceActions } from '@proanima/arkvory-domain';
import { ArkvoryClient } from '@proanima/arkvory-sdk';
import { setup } from '../integration/fixture.mjs';
import { exerciseLateAnswers } from './console-late.mjs';
import { exerciseRights } from './console-rights.mjs';
import {
  assertCleared,
  assertOrder,
  listing,
  openConsole,
  openRow,
  press,
  requests,
  signIn,
  type,
  view,
} from './console-probe.mjs';
import { launchBrowser } from './launch.mjs';

/** Two repositories (`nightly` also imports from elsewhere), four artifacts and two keys. */
async function prepare(t) {
  const f = await setup(t, {
    mirrors: [
      {
        repository: 'nightly',
        upstream: 'https://source.example',
        sourceRepository: 'builds',
        stages: ['release'],
      },
    ],
  });
  Object.assign(f.config.keys[0].principal, {
    repositories: ['releases', 'nightly'],
    serviceAdministrator: true,
  });
  const origin = await f.listen();
  const administrator = f.headers.authorization.slice(7);
  const client = new ArkvoryClient(origin, () => administrator);
  const publish = async (repository, name) => {
    const bytes = Buffer.from(name);
    const { id } = await client.create(repository, randomUUID(), {
      name: `${name}.upack`,
      size: String(bytes.length),
      sha256: createHash('sha256').update(bytes).digest('hex'),
      labels: [],
      metadata: { channel: name },
    });
    const put = await f.app.inject({
      method: 'PUT',
      url: `/api/v1/repositories/${repository}/uploads/${id}/content`,
      headers: { ...f.headers, 'content-type': 'application/octet-stream' },
      payload: bytes,
    });
    assert.equal(put.statusCode, 200, put.body);
    return id;
  };
  const names = {
    alpha: await publish('releases', 'alpha'),
    beta: await publish('releases', 'beta'),
    spare: await publish('releases', 'spare'),
    gamma: await publish('nightly', 'gamma'),
  };
  await client.setAsset('releases', 'latest.upack', names.alpha, 0);
  const manifest = { group: 'Tools', name: 'Example', version: '1.0.0' };
  await f.catalog.pool.query(
    `INSERT INTO arkvory_packages(repository,package_group,name,version,artifact_id,manifest)
     VALUES('releases','Tools','Example','1.0.0',$1,$2)`,
    [names.alpha, manifest],
  );
  const issueKey = async (name, actions) => {
    const bindings = ['releases', 'nightly'].map((id) => ({
      resource: { kind: 'repository', id },
      actions,
    }));
    const account = await client.createServiceAccount(name, bindings);
    const issued = await client.issueServiceKey(account.id, name, { name, bindings });
    await new ArkvoryClient(origin, () => issued.secret).activateServiceKey();
    names[name] = (await client.serviceKeys(account.id)).items[0].id;
    return issued.secret;
  };
  // Everything a repository allows, without administration: what the page of an artifact offers.
  const editor = await issueKey('editor', serviceActions);
  return { client, origin, names, administrator, editor, publish, issueKey };
}

/** Nothing is made and nothing is asked before the page knows its language. */
async function exerciseLanguageFirst(browser, { origin }) {
  const dictionary = 'GET /console/locales/de.json';
  const console_ = await openConsole(browser, `${origin}/console/`, {
    held: [dictionary],
    locale: 'de-DE',
  });
  const before = await console_.steps();
  assert.deepEqual(requests(before), [dictionary]);
  assert.equal(before.at(-1), dictionary);
  const after = await console_.letGo(0);
  assert.deepEqual(requests(after), ['GET auth/options']);
  assert.ok(after.includes('part connect'));
  await console_.close();
}

/** One element of every part, in the order the parts are made. */
const parts = [
  'listen token', // guides, with the shell
  'listen repository',
  'part language',
  'part storage-panel',
  'part cleanup-panel',
  'part mirror-state',
  'part updates-nav',
  'part mirrors-nav',
  'part fleet-nav',
  'part modules-nav',
  'part capacity-nav',
  'part report-dialog',
  'part settings-language',
  'part paywall',
  'part tour-next',
  'part download-link',
  'part download-status',
  'listen token',
  'part metadata-fields',
  'part build-attachments',
  'part artifact-deletion',
  'part upload-id',
  'listen repository', // the right to upload is forgotten with the repository and the key
  'listen token',
  'part backups-nav',
  'part artifact-summary',
  'part promotion-panel',
  // The console clears its screens first; only then do the next two parts see the changed field.
  'listen repository',
  'listen token',
  'part asset-history',
  'listen repository',
  'listen token',
  'part history-files',
  'listen repository',
  'part package-rows',
  'listen repository',
  'listen token',
  'part admin-nav',
  'part personal-tokens',
  'part toggle-register', // sign-in
  'GET auth/options',
  'part search-clear',
  'part edit',
  'part register-package',
  'part asset',
  'part repository-select', // the list beside the tabs shows what the others have settled on
  'listen repository',
];

async function exerciseStart(browser, { origin }) {
  const console_ = await openConsole(browser, `${origin}/console/`);
  assertOrder(await console_.steps(), parts, 'the parts are made in this order');
  await console_.close();
}

/** What another repository removes from the page, in this order: everything about its files. */
const files = [
  'dom artifacts',
  'dom catalog-count',
  'dom storage-panel',
  'dom cleanup-panel',
  'dom mirror-state',
  'dom artifact-summary',
  'dom promotion-panel',
  'dom artifact-deletion',
  'dom build-attachments',
  'dom metadata-fields',
  'dom selected-name',
  'value selected',
  'dom editor',
  'dom package-rows',
];
/** What another credential removes besides: the pages of the role. */
const role = [
  'dom admin-nav',
  'dom updates-nav',
  'dom mirrors-nav',
  'dom fleet-nav',
  'dom modules-nav',
  'dom capacity-nav',
  'dom report-open',
  'dom settings-licence-state',
  'dom repositories-nav',
  'dom backups-nav',
  'dom change-password',
];
const history = 'dom asset-history';

/** Everything a person may have open at once: an artifact, packages and the history of a path. */
async function fill(console_) {
  const { page } = console_;
  await openRow('alpha')(page);
  await view('packages')(page);
  await page.locator('#package-rows button').first().waitFor();
  await view('history')(page);
  await page.locator('#history-path').fill('latest.upack');
  await press(page.locator('#history button[data-i18n=historyLoad]'));
  await page.locator('#asset-history tr').waitFor();
  await console_.steps();
}

const signedIn = [
  'GET auth/me',
  'GET repositories?limit=100',
  'GET /health/ready',
  'GET system/updates',
  'GET mirrors',
  'GET repositories?limit=100',
  'GET auth/permissions',
  'GET capabilities',
  'GET operations?surface=administration&limit=100',
  ...listing('releases'),
  'GET auth/permissions',
  'GET auth/permissions',
  'GET repositories/releases/mirror',
];

async function exerciseClearing(browser, { origin, administrator, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  assert.deepEqual(requests(await signIn(console_, administrator)), signedIn);

  await fill(console_);
  const repository = await console_.after(type('repository', 'nightly'));
  assertOrder(repository, [...files, history], 'another repository');
  assert.equal(
    repository.some((step) => role.includes(step)),
    false,
    'the person stays, and so do the pages of the role',
  );
  assert.deepEqual(requests(repository), []);
  await assertCleared(page, 'another repository');
  // The address of the artifact is forgotten with it.
  await view('metadata')(page);
  assert.equal(await page.evaluate(() => location.hash), '#/metadata');

  await page.locator('#repository').evaluate((field) => (field.value = 'releases'));
  await signIn(console_, administrator);
  await fill(console_);
  const person = await console_.after(type('token', 'another'));
  assertOrder(
    person,
    ['dom account-name', 'dom repository-options', ...files, ...role, history],
    'another credential',
  );
  assert.deepEqual(requests(person), []);
  await assertCleared(page, 'another credential');

  await signIn(console_, administrator);
  await fill(console_);
  const left = await console_.after(() => press(page.locator('#logout')));
  assertOrder(
    left,
    [
      'POST auth/logout',
      'value token',
      'dom personal-tokens',
      'dom repository-options',
      ...files,
      ...role,
      history,
      'dom account-name',
    ],
    'Disconnect',
  );
  assert.deepEqual(requests(left), ['POST auth/logout']);
  await assertCleared(page, 'Disconnect');

  // Administration is left with the credential. A repository typed in stays, also when unknown.
  await signIn(console_, administrator);
  await console_.after(view('administration'));
  assert.equal(await page.locator('#catalog-panel').isVisible(), false);
  await console_.after(type('repository', 'elsewhere'));
  assert.equal(await page.locator('#administration-panel').isVisible(), true);
  await console_.after(type('token', 'another'));
  assert.equal(await page.locator('html').getAttribute('data-screen'), 'catalog');
  await signIn(console_, administrator);
  assert.equal(await page.locator('#repository').inputValue(), 'elsewhere');
  await console_.close();
}

/** The panels of an artifact, in the order they are filled. */
const panels = [
  'value selected',
  'dom metadata-fields',
  'dom download-link',
  'dom metadata-panel',
  'dom promotion-panel',
  'dom summary-sha',
  'dom attachment-count',
  'dom artifact-deletion',
];
const details = (repository, name) => [
  `GET repositories/${repository}/artifacts/${name}/annotations`,
  `GET operations?repository=${repository}&limit=100`,
  `GET operations?repository=${repository}&after&limit=100`,
  `GET repositories/${repository}/artifacts/${name}/stages`,
  `GET repositories/${repository}/artifacts/${name}`,
  `GET repositories/${repository}/artifacts/${name}/promotions`,
  `GET repositories/${repository}/artifacts/${name}/attachments`,
  'GET repositories',
];

async function exerciseOpening(browser, { origin, editor, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  await signIn(console_, editor);

  // From the list the name is known; the panels follow one another.
  const listed = await console_.after(openRow('alpha'));
  assert.deepEqual(requests(listed), details('releases', 'alpha'));
  assertOrder(listed.slice(listed.indexOf('value selected')), panels, 'the panels of an artifact');

  // Back to the artifact that is still open: shown again, not read again.
  await console_.after(view('catalog'));
  assert.deepEqual(requests(await console_.after(() => page.goBack())), []);
  assert.equal(await page.locator('#metadata-panel').isVisible(), true);

  // From the packages and from the history of a path: the name is asked for only by the former.
  await console_.after(view('packages'));
  const packaged = await console_.after(() => press(page.locator('#package-rows button').first()));
  assert.deepEqual(requests(packaged), [
    'GET repositories/releases/artifacts/alpha',
    ...details('releases', 'alpha'),
  ]);
  await view('history')(page);
  await page.locator('#history-path').fill('latest.upack');
  await press(page.locator('#history button[data-i18n=historyLoad]'));
  await page.locator('#asset-history tr').waitFor();
  const restored = await console_.after(() => press(page.locator('#asset-history button').first()));
  assert.deepEqual(requests(restored), details('releases', 'alpha'));
  assert.equal(await page.locator('#selected-name').textContent(), 'latest.upack');

  // A link into another repository changes to it and opens the artifact; the person stays, and
  // the list is read once somebody goes back to it.
  const linked = await console_.after(() =>
    page.evaluate((id) => (location.hash = `#/artifact/nightly/${id}`), names.gamma),
  );
  assert.deepEqual(requests(linked), [
    'GET auth/permissions',
    'GET auth/permissions',
    'GET repositories/nightly/mirror',
    'GET repositories/nightly/artifacts/gamma',
    ...details('nightly', 'gamma'),
  ]);
  assert.equal(await page.locator('#selected-name').textContent(), 'gamma.upack');
  const back = await console_.after(() => press(page.locator('#artifact-back')));
  assert.deepEqual(requests(back).slice(0, 2), listing('nightly'));
  assert.deepEqual(await page.locator('.artifact-name').allTextContents(), ['gamma.upack']);
  await console_.close();
}

/**
 * A link to a page of one's own role waits until the server said whether its entry shows: the
 * list of mirrors, and the second reading of the repositories for their storage.
 */
async function exerciseLinkedPages(browser, { origin, administrator, editor, names }) {
  for (const [name, held] of [
    ['mirrors', ['GET mirrors']],
    ['capacity', ['GET repositories?limit=100', 'GET repositories?limit=100']],
  ]) {
    const console_ = await openConsole(browser, `${origin}/console/#/${name}`, { names, held });
    const { page } = console_;
    const shown = () => page.locator(`#${name}-panel`).isVisible();
    await signIn(console_, editor);
    if (held.length > 1) await console_.letGo(0);
    assert.equal(await shown(), false, name);
    assert.notEqual(await page.locator('#status').getAttribute('data-i18n'), 'routeUnavailable');
    await console_.letGo(held.length - 1);
    assert.equal(await shown(), true, name);
    await console_.close();
  }
  // The role alone shows mirrors to an administrator: the page says how to set the first one up.
  const held = ['GET mirrors'];
  const console_ = await openConsole(browser, `${origin}/console/`, { names, held });
  await signIn(console_, administrator);
  assert.equal(await console_.page.locator('#mirrors-nav').getAttribute('hidden'), null);
  await console_.close();
}

/** The next page of the list comes after the rows that are there; the server has just one here. */
async function exercisePaging(browser, { origin, editor, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  await page.route('**/search?**', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('after')) {
      url.searchParams.delete('after');
      await route.continue({ url: url.href });
      return;
    }
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), next: 'second' } });
  });
  const next = 'GET repositories/releases/search?q=&label=&after';
  const more = page.locator('#more');
  await signIn(console_, editor);
  assert.equal(await page.locator('#artifacts tr').count(), 3);
  assert.equal(await more.isDisabled(), false);
  await console_.after(type('repository', 'nightly'));
  await assertCleared(page, 'with a next page');
  await page.locator('#repository').evaluate((field) => (field.value = 'releases'));
  await signIn(console_, editor);

  // A page that did not come can be asked for again.
  const letGo = await console_.hold('GET repositories/releases/search?q=&label=&after=*');
  await console_.after(() => press(more));
  assert.equal(await more.isDisabled(), true);
  await letGo('lost');
  assert.equal(await more.isDisabled(), false);
  const read = await console_.after(() => press(more));
  assert.deepEqual(requests(read), [next, 'GET repositories/releases/mirror']);
  assert.equal(await page.locator('#artifacts tr').count(), 6);
  assert.equal(await more.isDisabled(), true);
  await console_.close();
}

/** Choosing a repository on another page: only its own data is asked for, the role stays. */
async function exerciseChoosing(browser, { origin, administrator, editor, names }) {
  const console_ = await openConsole(browser, `${origin}/console/`, { names });
  const { page } = console_;
  const connected = (repository) => [
    'GET auth/permissions',
    'GET auth/permissions',
    `GET repositories/${repository}/mirror`,
    `GET repositories/${repository}/mirror`,
  ];
  const listed = (repository) => [...listing(repository), `GET repositories/${repository}/mirror`];
  const shown = async (repository, panel, administers) => {
    assert.equal(await page.locator('#repository-select').inputValue(), repository);
    assert.equal(await page.locator(`#${panel}-panel`).isVisible(), true);
    const entry = await page.locator('#admin-nav').getAttribute('hidden');
    assert.equal(entry === null, administers);
  };
  const card = page.locator('[data-repository-id=releases]');

  await signIn(console_, administrator);
  await console_.after(view('mirrors'));
  const mirrored = page.locator('#mirrors-rows button', { hasText: 'nightly' });
  const imported = await console_.after(() => press(mirrored));
  assert.deepEqual(requests(imported), [...connected('nightly'), ...listed('nightly')]);
  await shown('nightly', 'catalog', true);

  await console_.after(view('repositories'));
  const opened = await console_.after(() => press(card.locator('[data-open=files]')));
  assert.deepEqual(requests(opened), [...connected('releases'), ...listed('releases')]);
  await shown('releases', 'catalog', true);
  assert.equal(await page.locator('#artifacts tr').count(), 3);
  assert.equal(await page.locator('#storage-panel').evaluate((panel) => panel.open), false);

  // The list beside the tabs changes the repository under the page that is open.
  const select = page.locator('#repository-select');
  const switched = await console_.after(() => select.selectOption('nightly'));
  assert.deepEqual(
    requests(switched).toSorted(),
    [...connected('nightly'), ...listing('nightly')].toSorted(),
  );
  await shown('nightly', 'catalog', true);
  assert.equal(await page.locator('#artifacts tr').count(), 1);

  // Its storage is asked for instead of its list; without administration nothing of it returns.
  // From another page the list of repositories, which is above the storage, is read as well.
  for (const [from, button, list] of [
    ['repositories', card.locator('[data-i18n=repositoryStorage]'), []],
    [
      'capacity',
      page.locator('#capacity-rows button', { hasText: 'releases' }),
      ['GET repositories?limit=50'],
    ],
  ]) {
    await signIn(console_, editor);
    await console_.after(view(from));
    const stored = await console_.after(() => press(button));
    const own = requests(stored).filter((step) => !/storage|repository=releases/.test(step));
    assert.deepEqual(own, [...connected('releases'), ...list], from);
    await card.waitFor();
    await shown('releases', 'repositories', false);
    assert.equal(await page.locator('#artifacts tr').count(), 0);
    assert.equal(await page.locator('#storage-panel').evaluate((panel) => panel.open), true);
  }
  await console_.close();
}

const cleanup = [];
const browser = await launchBrowser();
try {
  const data = await prepare({ after: (fn) => cleanup.push(fn) });
  await exerciseLanguageFirst(browser, data);
  await exerciseStart(browser, data);
  await exerciseClearing(browser, data);
  await exerciseOpening(browser, data);
  await exerciseLinkedPages(browser, data);
  await exercisePaging(browser, data);
  await exerciseChoosing(browser, data);
  await exerciseLateAnswers(browser, data);
  await exerciseRights(browser, data);
  console.log(
    'PASS console order: language first, parts, sign-in, artifact, link, chosen repository and clearing in their order; late answers change nothing; actions follow the rights',
  );
} finally {
  await browser.close();
  for (const close of cleanup.reverse()) await close();
}

// People and groups against the real API: a new person with access in one form, everything about
// one person or one group in one window, and a question before anything is taken away.
import assert from 'node:assert/strict';
import { ArkvoryClient } from '@proanima/arkvory-sdk';
import { nextFrame } from './frames.mjs';

const focused = (locator) => locator.evaluate((node) => node === document.activeElement);

/** Opening the page asks the server once for the accounts and once for the groups. */
export async function exerciseAdministrationLoading(page, go) {
  const counts = { '/api/v1/users': 0, '/api/v1/access-groups': 0 };
  const observe = (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET' && path in counts) counts[path]++;
  };
  page.on('request', observe);
  await go('administration');
  await page.locator('#user-rows-empty').waitFor();
  await page.locator('#group-rows-empty').waitFor();
  await nextFrame(page);
  page.off('request', observe);
  assert.deepEqual(counts, { '/api/v1/users': 1, '/api/v1/access-groups': 1 });
}

const personRow = (page, name) => page.locator('#user-rows tr').filter({ hasText: name });
const groupRow = (page, name) =>
  page.locator('#group-rows tr').filter({ has: page.getByText(name, { exact: true }) });

const userId = async (client, name) => (await client.users()).find((user) => user.name === name).id;

async function newPerson(page, name, access) {
  await page.locator('#user-dialog-open').click();
  // Nothing of the person before is left in the form.
  for (const id of ['new-user-name', 'new-user-password', 'new-user-access'])
    assert.equal(await page.locator(`#${id}`).inputValue(), '', id);
  await page.locator('#new-user-name').fill(name);
  await page.locator('#new-user-password').fill('ten-digits');
  await page.locator('#new-user-access').selectOption(access);
  await page.locator('#create-user button.primary').click();
  await page.locator('#user-dialog').waitFor({ state: 'hidden' });
  await personRow(page, name).waitFor();
}

/**
 * One form makes the account, its group and the right to the repository, with a password of ten
 * characters; the next person with the same choice joins that group instead of getting another.
 */
export async function exerciseNewPerson(page, f) {
  const client = new ArkvoryClient(new URL(page.url()).origin, () =>
    f.headers.authorization.slice(7),
  );
  await newPerson(page, 'ui-reviewer', 'read:releases');
  assert.match(await personRow(page, 'ui-reviewer').textContent(), /releases-read/);
  const [group, ...others] = await client.accessGroups();
  assert.equal(others.length, 0);
  assert.equal(group.name, 'releases-read');
  assert.deepEqual(group.grants, [{ repository: 'releases', access: 'read' }]);
  // The same access is now offered as the group that gives it.
  await newPerson(page, 'ui-second', `group:${group.id}`);
  const [after, ...more] = await client.accessGroups();
  assert.equal(more.length, 0, 'no second group with the same access');
  const members = [await userId(client, 'ui-reviewer'), await userId(client, 'ui-second')];
  assert.deepEqual([...after.members].sort(), members.sort());

  // Administration opens no files: the row says so, and the window offers the groups all the same.
  await newPerson(page, 'ui-boss', 'administrator');
  const boss = personRow(page, 'ui-boss');
  await boss.locator('[data-i18n=administrator]').waitFor();
  assert.doesNotMatch(await boss.textContent(), /releases-read/);
  await boss.locator('button').click();
  await page.locator('#person-groups').getByRole('switch', { name: 'releases-read' }).click();
  await boss.filter({ hasText: 'releases-read' }).waitFor({ state: 'attached' });
  await page.locator('#person-dialog [data-close]').click();
  assert.equal(
    (await client.accessGroups())[0].members.includes(await userId(client, 'ui-boss')),
    true,
  );
  console.log('PASS new person: account, group and access from one form, the group is shared');
}

async function answer(page, accept) {
  const question = page.locator('#action-confirm');
  await question.waitFor();
  assert.equal(await focused(page.locator('#action-confirm-cancel')), true);
  await page.locator(accept ? '#action-confirm-proceed' : '#action-confirm-cancel').click();
  await question.waitFor({ state: 'hidden' });
}

/** Turning a person off, taking them out of a group and removing a right all ask first. */
export async function exerciseAdminConfirmations(page) {
  const person = personRow(page, 'ui-reviewer');
  await person.locator('button').click();
  const toggle = page.locator('#person-toggle');
  await toggle.click();
  await answer(page, false);
  assert.equal(await toggle.getAttribute('data-i18n'), 'disableUser');
  await toggle.click();
  assert.match(await page.locator('#action-confirm-text').textContent(), /ui-reviewer/);
  await answer(page, true);
  await page.locator('#person-toggle[data-i18n=enableUser]').waitFor();
  await person.locator('[data-i18n=disabled]').waitFor({ state: 'attached' });
  await toggle.click();
  await page.locator('#person-toggle[data-i18n=disableUser]').waitFor();
  await person.locator('[data-i18n=disabled]').waitFor({ state: 'detached' });

  // Out of the group, from the window of the person: "No" puts the switch back.
  const membership = page.locator('#person-groups').getByRole('switch', { name: 'releases-read' });
  await membership.click();
  await answer(page, false);
  await page.waitForFunction(() => document.querySelector('#person-groups input').checked);
  await membership.click();
  await answer(page, true);
  await page.locator('#person-status[data-i18n=accessSaved]').waitFor();
  assert.equal(await membership.isChecked(), false);
  await page.locator('#person-dialog [data-close]').click();
  // Back to the row it opened from; the browser tells about a closed window a moment later.
  await page.waitForFunction(
    (id) =>
      document.activeElement === document.getElementById(id)?.closest('tr').querySelector('button'),
    await person.locator('[id^=person-]').getAttribute('id'),
  );
  assert.doesNotMatch(await person.textContent(), /releases-read/);

  // A new group opens at once: who is in it and what it may do are the next questions.
  await page.locator('#new-group-dialog-open').click();
  await page.locator('#new-group-name').fill('ui-confirm');
  let made = 0;
  const count = (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/access-groups')) made++;
  };
  page.on('request', count);
  await page.locator('#create-group button.primary').dblclick();
  await page.locator('#group-dialog').waitFor();
  page.off('request', count);
  assert.equal(made, 1, 'a second press asks for nothing');
  assert.equal(await page.locator('#group-title').textContent(), 'ui-confirm');
  const group = groupRow(page, 'ui-confirm');
  // Everybody can be a member, an administrator too: the role alone opens no files.
  await page.locator('#group-members').getByRole('switch', { name: 'ui-boss' }).waitFor();
  // The server took the change, only reading the tables again failed: the switch tells the truth.
  await page.route('**/api/v1/users', (route) => route.abort('connectionfailed'));
  const reviewer = page.locator('#group-members').getByRole('switch', { name: 'ui-reviewer' });
  await reviewer.click();
  await page.locator('#group-status[data-tone=error]').waitFor();
  assert.equal(await reviewer.isChecked(), true);
  await page.unroute('**/api/v1/users');
  const second = page.locator('#group-members').getByRole('switch', { name: 'ui-second' });
  await second.click();
  await group.filter({ hasText: 'ui-second' }).waitFor({ state: 'attached' });
  assert.match(await group.textContent(), /ui-reviewer/);
  await page.locator('#grant-repository').fill('releases');
  await page.locator('#group-grant button').click();
  await group.locator('[data-i18n=grantRepository]').waitFor({ state: 'attached' });
  const remove = page.locator('#group-grants button');
  await remove.click();
  assert.match(await page.locator('#action-confirm-text').textContent(), /releases/);
  await answer(page, false);
  assert.equal(await remove.count(), 1);
  await remove.click();
  await answer(page, true);
  await group.locator('[data-i18n=grantRepository]').waitFor({ state: 'detached' });
  await page.locator('#group-dialog [data-close]').click();
  console.log(
    'PASS access windows: turning a person off, leaving a group and removing a right ask first',
  );
}

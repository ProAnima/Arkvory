import assert from 'node:assert/strict';
import test from 'node:test';
import { giveAccess, groupNameFor, readAccessChoice } from '../apps/web/dist/admin-person.js';

const grant = (repository, access) => ({ repository, access });
const group = (id, name, ...grants) => ({ id, name, grants, members: [] });
const account = { id: 'person', name: 'maria' };
const signedIn = () => true;

/** Writes down what the server was asked to do, in order. */
function recorder() {
  const calls = [];
  return {
    calls,
    client: {
      createAccessGroup: (name) => {
        calls.push(['create', name]);
        return Promise.resolve({ id: `id:${name}`, name, grants: [], members: [] });
      },
      setGroupGrant: (...args) => Promise.resolve(void calls.push(['grant', ...args])),
      setGroupMember: (...args) => Promise.resolve(void calls.push(['member', ...args])),
    },
  };
}

test('the chosen access is read back from the list, anything else is no choice', () => {
  assert.deepEqual(readAccessChoice('none'), { kind: 'none' });
  assert.deepEqual(readAccessChoice('administrator'), { kind: 'administrator' });
  assert.deepEqual(readAccessChoice('group:42'), { kind: 'group', group: '42' });
  assert.deepEqual(readAccessChoice('write:releases'), {
    kind: 'repository',
    repository: 'releases',
    access: 'write',
  });
  for (const value of ['', 'read:', ':releases', 'group:', 'owner:releases', 'read'])
    assert.equal(readAccessChoice(value), undefined, value);
});

test('a group for a repository gets a free name within the limit', () => {
  assert.equal(groupNameFor([], 'releases', 'read'), 'releases-read');
  assert.equal(groupNameFor(['releases-read'], 'releases', 'read'), 'releases-read-2');
  assert.equal(
    groupNameFor(['releases-write', 'releases-write-2'], 'releases', 'write'),
    'releases-write-3',
  );
  const long = 'r'.repeat(100);
  const first = groupNameFor([], long, 'write');
  const second = groupNameFor([first], long, 'write');
  assert.equal(first.length, 64);
  assert.equal(second.length, 64);
  assert.notEqual(first, second);
  assert.ok(second.endsWith('-write-2'));
});

test('a person joins the group that gives exactly the chosen access', async () => {
  const groups = [
    group('wide', 'everyone', grant('releases', 'read'), grant('nightly', 'read')),
    group('more', 'publishers', grant('releases', 'write')),
    group('exact', 'readers', grant('releases', 'read')),
  ];
  const { client, calls } = recorder();
  await giveAccess(client, groups, account, readAccessChoice('read:releases'), signedIn);
  assert.deepEqual(calls, [['member', 'exact', 'person', true]]);
});

test('without such a group one is made; the person joins it after it has its right', async () => {
  const groups = [group('other', 'nightly-write', grant('releases', 'read'))];
  const { client, calls } = recorder();
  await giveAccess(client, groups, account, readAccessChoice('write:nightly'), signedIn);
  assert.deepEqual(calls, [
    ['create', 'nightly-write-2'],
    ['grant', 'id:nightly-write-2', 'nightly', 'write'],
    ['member', 'id:nightly-write-2', 'person', true],
  ]);
});

test('a chosen group is joined as it is; an administrator and nothing need no group', async () => {
  const { client, calls } = recorder();
  await giveAccess(client, [], account, readAccessChoice('group:42'), signedIn);
  assert.deepEqual(calls.splice(0), [['member', '42', 'person', true]]);
  for (const choice of ['administrator', 'none'])
    await giveAccess(client, [], account, readAccessChoice(choice), signedIn);
  assert.deepEqual(calls, []);
});

test('nothing more is asked for once the administrator has signed out', async () => {
  for (const steps of [0, 1, 2]) {
    const { client, calls } = recorder();
    const choice = readAccessChoice('read:releases');
    await giveAccess(client, [], account, choice, () => calls.length < steps);
    assert.equal(calls.length, steps, `stopped after ${steps}`);
  }
});

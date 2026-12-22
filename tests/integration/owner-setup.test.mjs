import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { setup } from './fixture.mjs';

/** The recovery key of an installation: unmanaged, administrator and service administrator. */
function withRecoveryKey() {
  const recovery = 'rk-' + randomUUID() + randomUUID();
  const key = {
    sha256: createHash('sha256').update(recovery).digest('hex'),
    principal: {
      id: 'bootstrap-owner',
      repositories: ['releases'],
      permissions: ['read', 'write'],
      administrator: true,
      serviceAdministrator: true,
    },
  };
  return { recovery: { authorization: `Bearer ${recovery}` }, key };
}

async function installation(t) {
  const { recovery, key } = withRecoveryKey();
  const f = await setup(t);
  f.config.keys.push(key);
  await f.restart();
  const call = (method, url, headers = {}, payload) =>
    f.app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
  return { f, call, recovery };
}

test('the recovery key issues one live code; the code makes the first owner once and signs it in (ADR 0098)', async (t) => {
  const { f, call, recovery } = await installation(t);
  // An administrator key without service administration may not issue a code.
  const refused = await call('POST', '/api/v1/setup/owner-code', f.headers);
  assert.equal(refused.statusCode, 403, refused.body);
  const first = await call('POST', '/api/v1/setup/owner-code', recovery);
  assert.equal(first.statusCode, 201, first.body);
  const issued = await call('POST', '/api/v1/setup/owner-code', recovery);
  const { code, expiresAt } = issued.json();
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
  const hours = (Date.parse(expiresAt) - Date.now()) / 3_600_000;
  assert.ok(hours > 23.9 && hours <= 24, String(hours));
  // A new code replaces the one before it.
  const stale = await call(
    'POST',
    '/api/v1/setup/owner',
    {},
    {
      code: first.json().code,
      name: 'owner',
      password: 'a long enough password',
    },
  );
  assert.equal(stale.statusCode, 401, stale.body);
  assert.equal(stale.json().reason, 'setup_code_invalid');
  // Validation names the field and spends no code.
  const short = await call('POST', '/api/v1/setup/owner', {}, { code, name: 'o', password: 'x' });
  assert.equal(short.statusCode, 400, short.body);
  const claimed = await call(
    'POST',
    '/api/v1/setup/owner',
    {},
    {
      code: code.toLowerCase().replaceAll('-', ' '),
      name: 'owner',
      password: 'a long enough password',
    },
  );
  assert.equal(claimed.statusCode, 201, claimed.body);
  const session = claimed.json();
  assert.equal(session.account.name, 'owner');
  assert.equal(session.account.administrator, true);
  const bearer = { authorization: `Bearer ${session.token}` };
  const me = await call('GET', '/api/v1/auth/me', bearer);
  assert.equal(me.statusCode, 200, me.body);
  // The owner writes releases through the access group the installers always made.
  const groups = (await call('GET', '/api/v1/access-groups', bearer)).json().items;
  const owners = groups.find((group) => group.name === 'arkvory-owners');
  assert.deepEqual(owners.grants, [{ repository: 'releases', access: 'write' }]);
  assert.deepEqual(owners.members, [session.account.id]);
  // Used once; and once an account exists, no code is issued again.
  const again = await call(
    'POST',
    '/api/v1/setup/owner',
    {},
    {
      code,
      name: 'thief',
      password: 'a long enough password',
    },
  );
  assert.equal(again.statusCode, 409, again.body);
  assert.equal(again.json().reason, 'owner_exists');
  const late = await call('POST', '/api/v1/setup/owner-code', recovery);
  assert.equal(late.statusCode, 409, late.body);
  // Issue, refusal and claim are in the security audit; no code or password is.
  const audit = await call('GET', '/api/v1/security/audit?limit=50', bearer);
  assert.equal(audit.statusCode, 200, audit.body);
  const actions = audit.json().items.map((item) => `${item.action}:${item.outcome}`);
  for (const expected of [
    'owner.setup.issue:success',
    'owner.setup.claim:failure',
    'owner.setup.claim:success',
    'user.create:success',
  ])
    assert.ok(actions.includes(expected), `${expected} in ${actions.join(', ')}`);
  assert.doesNotMatch(audit.body, new RegExp(code.replaceAll('-', '.?'), 'i'));
  assert.doesNotMatch(audit.body, /a long enough password/);
});

test('two claims with one code make one owner; an expired code is refused', async (t) => {
  const { f, call, recovery } = await installation(t);
  const { code } = (await call('POST', '/api/v1/setup/owner-code', recovery)).json();
  const answers = await Promise.all(
    ['first', 'second'].map((name) =>
      call('POST', '/api/v1/setup/owner', {}, { code, name, password: 'a long enough password' }),
    ),
  );
  assert.deepEqual(answers.map((answer) => answer.statusCode).sort(), [201, 409]);
  const users = await f.catalog.pool.query('SELECT name FROM arkvory_users');
  assert.equal(users.rowCount, 1);
  // A code past its time: the row stays, the claim is refused like an unknown code.
  await f.catalog.pool.query('DELETE FROM arkvory_users');
  const fresh = (await call('POST', '/api/v1/setup/owner-code', recovery)).json();
  await f.catalog.pool.query(
    "UPDATE arkvory_owner_setup_codes SET expires_at = now() - interval '1 second'",
  );
  const expired = await call(
    'POST',
    '/api/v1/setup/owner',
    {},
    {
      code: fresh.code,
      name: 'late',
      password: 'a long enough password',
    },
  );
  assert.equal(expired.statusCode, 401, expired.body);
  assert.equal(expired.json().reason, 'setup_code_invalid');
});

test('setup attempts are throttled per address before the body is read', async (t) => {
  const { call } = await installation(t);
  const statuses = [];
  for (let attempt = 0; attempt < 6; attempt++)
    statuses.push(
      (
        await call(
          'POST',
          '/api/v1/setup/owner',
          {},
          {
            code: 'AAAAA-AAAAA-AAAAA-AAAAA',
            name: 'owner',
            password: 'a long enough password',
          },
        )
      ).statusCode,
    );
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429]);
});

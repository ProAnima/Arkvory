import test from 'node:test';
import assert from 'node:assert/strict';
import { OwnerSetupService, normalSetupCode } from '@proanima/arkvory-application';
import { AuthThrottle } from '../apps/api/dist/auth-throttle.js';

const recovery = {
  id: 'bootstrap-owner',
  repositories: [],
  permissions: [],
  administrator: true,
  serviceAdministrator: true,
};

function harness() {
  const calls = [];
  const store = {
    async issue(expiresAt, actor) {
      calls.push({ action: 'issue', expiresAt, actor });
      return { code: 'ABCDE-FGHJK-MNPQR-STVWX', expiresAt: expiresAt.toISOString() };
    },
    async claim(code, name, password, actor) {
      calls.push({ action: 'claim', code, name, password, actor });
      return { id: 'user-owner', name, administrator: true, enabled: true };
    },
  };
  const sessions = {
    async login(name, password, actor) {
      calls.push({ action: 'login', name, actor });
      return { token: 'dps_session', expiresAt: '2026-12-21T12:00:00.000Z', account: { name } };
    },
  };
  const service = new OwnerSetupService(store, sessions, {
    now: () => new Date('2026-12-21T00:00:00.000Z'),
    lifetimeMs: 24 * 60 * 60 * 1000,
  });
  return { service, calls };
}

test('only the unmanaged recovery key issues a code, valid for the configured lifetime', async () => {
  const { service, calls } = harness();
  for (const principal of [
    { ...recovery, serviceAdministrator: false },
    { ...recovery, managed: true },
    { ...recovery, credential: 'session', serviceAdministrator: undefined },
  ])
    await assert.rejects(service.issue(principal, '203.0.113.7'), {
      code: 'forbidden',
      reason: 'permission_missing',
    });
  assert.equal(calls.length, 0, 'a refused caller never reaches the store');
  const issued = await service.issue(recovery, '203.0.113.7');
  assert.equal(issued.expiresAt, '2026-12-22T00:00:00.000Z');
  assert.equal(calls[0].actor.clientIp, '203.0.113.7');
});

test('a claim validates every field before the store, then signs the owner in', async () => {
  const { service, calls } = harness();
  const password = 'a long enough password';
  for (const [code, name, secret, field] of [
    [42, 'owner', password, '/code'],
    ['ABCDE-FGHJK-MNPQR-STVW', 'owner', password, '/code'],
    ['ABCDE-FGHJK-MNPQR-STVWI', 'owner', password, '/code'],
    ['ABCDE-FGHJK-MNPQR-STVWX', 'o', password, '/name'],
    ['ABCDE-FGHJK-MNPQR-STVWX', 'owner', '9-letters', '/password'],
  ])
    await assert.rejects(service.claim(code, name, secret, null), (error) => {
      assert.equal(error.code, 'invalid_input');
      assert.equal(error.details[0].field, field);
      return true;
    });
  assert.equal(calls.length, 0);
  const session = await service.claim('abcde fghjk-mnpqr stvwx', 'owner', password, null, 'r-1');
  assert.equal(session.token, 'dps_session');
  assert.deepEqual(
    calls.map((call) => call.action),
    ['claim', 'login'],
  );
  assert.equal(calls[0].code, 'ABCDEFGHJKMNPQRSTVWX');
  assert.equal(normalSetupCode('ab-cd ef'), 'ABCDEF');
});

test('setup attempts are limited per address and in total, and refill with time', () => {
  let clock = 0;
  const throttle = new AuthThrottle(() => clock);
  for (let attempt = 0; attempt < 5; attempt++) assert.equal(throttle.admitSetup('x'), 0);
  assert.ok(throttle.admitSetup('x') > 0);
  let admitted = 5;
  for (let address = 0; address < 40; address++)
    if (throttle.admitSetup(`a${address}`) === 0) admitted++;
  assert.equal(admitted, 20, 'attempts from many addresses share one global budget');
  clock += 60_000;
  assert.equal(throttle.admitSetup('x'), 0);
});

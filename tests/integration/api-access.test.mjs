// How the API tells who is asking, before any route runs: which paths take a key as Basic, in what
// form each of them refuses, and which refusal comes first. The protocols beside /api/v1 are told
// by their path before the common rule. The forms are written out here and not read from the
// product: Docker, git-lfs and npm depend on every header and member of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { serviceActions } from '@proanima/arkvory-domain';
import { createServer } from '../../apps/api/dist/index.js';
import { RequestDrain } from '../../apps/api/dist/drain.js';
import { PostgresCatalog } from '@proanima/arkvory-infrastructure';
import { publish } from './backup-fixture.mjs';
import { base, setup } from './fixture.mjs';
import { bearer, fileKeys, managedKey, signIn } from './route-probe.mjs';

const share = { slots: 2, slot: 0, bytesPerSecond: 131072, perPrincipalBytesPerSecond: 131072 };
const basicChallenge = 'Basic realm="Arkvory", charset="UTF-8"';
const json = 'application/json; charset=utf-8';
const lfsMedia = 'application/vnd.git-lfs+json; charset=utf-8';
const lfsJson = { 'content-type': 'application/vnd.git-lfs+json' };
const oid = 'a'.repeat(64);

/** The error document of Arkvory; a refusal that says why carries `reason`. */
const native = ({ code, message, reason, retry }) => ({
  body: {
    code,
    message,
    requestId: '<id>',
    ...(reason ? { reason } : {}),
    ...(retry ? { retryAfterSeconds: retry } : {}),
  },
  headers: { 'content-type': json, ...(retry ? { 'retry-after': String(retry) } : {}) },
});
const ociCodes = {
  unauthorized: 'UNAUTHORIZED',
  forbidden: 'DENIED',
  busy: 'TOOMANYREQUESTS',
  unavailable: 'UNAVAILABLE',
};

/** One read, one change and the form of a refusal for every way into the server. */
const areas = {
  api: {
    read: { url: `${base}/stages` },
    write: { method: 'POST', url: `${base}/uploads`, payload: {} },
    challenge: { 'www-authenticate': 'Bearer' },
    form: native,
  },
  raw: {
    read: { url: `${base}/raw/tool.bin` },
    write: { method: 'PUT', url: `${base}/raw/tool.bin`, payload: 'x' },
    challenge: { 'www-authenticate': 'Bearer' },
    form: native,
  },
  lfs: {
    read: { url: '/lfs/releases/locks' },
    write: { method: 'POST', url: '/lfs/releases/locks', headers: lfsJson, payload: '{}' },
    challenge: { 'www-authenticate': basicChallenge, 'lfs-authenticate': basicChallenge },
    takesBasic: true,
    form: ({ message }) => ({
      body: { message, request_id: '<id>' },
      headers: { 'content-type': lfsMedia },
    }),
  },
  npm: {
    read: { url: '/npm/releases/tool' },
    write: { method: 'PUT', url: '/npm/releases/tool', payload: '{}' },
    // npm and Unity send their configured token without being asked for one.
    challenge: {},
    takesBasic: true,
    form: ({ code, message }) => ({
      body: { error: message, code, request_id: '<id>' },
      headers: { 'content-type': json },
    }),
  },
  oci: {
    read: { url: '/v2/' },
    write: { method: 'POST', url: '/v2/releases/tool/blobs/uploads/' },
    challenge: { 'www-authenticate': basicChallenge },
    takesBasic: true,
    form: ({ code, message }) => ({
      body: { errors: [{ code: ociCodes[code], message, detail: { requestId: '<id>' } }] },
      headers: { 'content-type': json, 'docker-distribution-api-version': 'registry/2.0' },
    }),
  },
};
const told = [
  'allow',
  'connection',
  'content-type',
  'docker-distribution-api-version',
  'lfs-authenticate',
  'retry-after',
  'www-authenticate',
];

const send = (app, request, headers = {}) =>
  app.inject({ method: 'GET', ...request, headers: { ...request.headers, ...headers } });

/** The status, every header a client acts on and the whole body, with the request ID hidden. */
function answerOf(response) {
  const id = response.headers['x-request-id'];
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(response.headers['cache-control'], 'private, no-store');
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  return {
    status: response.statusCode,
    headers: Object.fromEntries(
      told
        .filter((name) => response.headers[name] !== undefined)
        .map((name) => [name, response.headers[name]]),
    ),
    body: JSON.parse(response.body.replaceAll(id, '<id>')),
  };
}

function assertRefused(response, area, status, failure, extra = {}) {
  const { body, headers } = area.form(failure);
  assert.deepEqual(answerOf(response), {
    status,
    headers: { connection: 'keep-alive', ...headers, ...extra },
    body,
  });
}
const readOnly = { code: 'read_only', message: 'Read gateway does not accept mutations' };
const readToken = {
  code: 'forbidden',
  message: 'Read-only personal access token',
  reason: 'read_only_token',
};
const fleetKey = {
  code: 'forbidden',
  message: 'A fleet key may not call this route',
  reason: 'permission_missing',
};

async function fixture(t, overrides = {}, lifecycle = {}) {
  const keys = fileKeys();
  const f = await setup(
    t,
    {
      keys: Object.values(keys).map((key) => key.entry),
      maxRequests: 1000,
      logLevel: 'error',
      ...overrides,
    },
    lifecycle,
  );
  const token = keys.administrator.token;
  const admin = bearer(token);
  const ok = async (request, headers) => {
    const response = await send(f.app, { method: 'POST', ...request }, headers);
    assert.ok(response.statusCode < 300, `${request.url}: ${response.body}`);
    return response.json();
  };
  return {
    f,
    token,
    admin,
    /** A personal token of a person without grants: what refuses it is its scope alone. */
    async personal(scope) {
      const session = await signIn(f.app, admin);
      const expiresAt = new Date(Date.now() + 864e5).toISOString();
      const payload = { name: scope, scope, expiresAt };
      return bearer((await ok({ url: '/api/v1/auth/tokens', payload }, session)).token);
    },
    async fleet() {
      const { code } = await ok({ url: '/api/v1/system/fleet/pairings' }, admin);
      const payload = { code, name: 'Main' };
      return bearer((await ok({ url: '/api/v1/system/fleet/enrollment', payload })).key);
    },
  };
}

test('every way into the server takes a key its own way and refuses one in its own form', async (t) => {
  const { f, token, admin } = await fixture(t);
  const basic = (text) => ({ authorization: `Basic ${Buffer.from(text).toString('base64')}` });
  for (const [name, area] of Object.entries(areas)) {
    const refusal = async (what, headers, reason, request = area.read) => {
      const failure = { code: 'unauthorized', message: 'Valid service key required', reason };
      const response = await send(f.app, request, headers);
      await t.test(`${name}: ${what}`, () => {
        assertRefused(response, area, 401, failure, area.challenge);
      });
    };
    const accepted = async (what, headers) => {
      const response = await send(f.app, area.read, headers);
      await t.test(`${name}: ${what}`, () => {
        assert.ok([200, 404].includes(response.statusCode), response.body);
        for (const header of ['www-authenticate', 'lfs-authenticate'])
          assert.equal(response.headers[header], undefined, header);
      });
    };
    await refusal('no key', {}, 'credential_missing');
    await refusal('no key for a change', {}, 'credential_missing', area.write);
    await refusal('an unknown key', bearer('w'.repeat(40)), 'credential_invalid');
    await refusal('a short key', bearer('short'), 'credential_invalid');
    await refusal(
      'an unknown service key',
      bearer(`arkvory_${'w'.repeat(40)}`),
      'credential_invalid',
    );
    await refusal('another scheme', { authorization: `Digest ${token}` }, 'credential_missing');
    await refusal('Basic without a colon', basic(token), 'credential_missing');
    await accepted('the key as Bearer', admin);
    // docker login, git's credential helper and npm's `_auth` send it so; /api/v1 never took it.
    if (area.takesBasic) {
      await accepted('the key as the password of any user', basic(`anyone:${token}`));
      await refusal('an unknown password', basic(`anyone:${'w'.repeat(40)}`), 'credential_invalid');
    } else await refusal('the key as a password', basic(`anyone:${token}`), 'credential_missing');
  }
});

test('a known key is refused for its kind in the form of the path it asked for', async (t) => {
  const { f, admin, personal, fleet } = await fixture(t);
  const [read, controller] = [await personal('read'), await fleet()];
  for (const [name, area] of Object.entries(areas)) {
    const write = await send(f.app, area.write, read);
    const probe = await send(f.app, area.read, controller);
    await t.test(name, () => {
      assertRefused(write, area, 403, readToken);
      assertRefused(probe, area, 403, fleetKey);
    });
  }
  // A Git LFS batch is a POST for downloads too: the scope of the token does not refuse it, the
  // missing grant does. Signing out is the other change a read token may make.
  const payload = JSON.stringify({ operation: 'download', objects: [{ oid, size: 1 }] });
  const batch = { method: 'POST', url: '/lfs/releases/objects/batch', headers: lfsJson, payload };
  const denied = { code: 'forbidden', message: 'Repository access denied' };
  assertRefused(await send(f.app, batch, read), areas.lfs, 403, denied);
  assert.equal((await send(f.app, batch, admin)).statusCode, 200);
  const signedOut = await send(f.app, { method: 'POST', url: '/api/v1/auth/logout' }, read);
  assert.notEqual(signedOut.statusCode, 403, signedOut.body);
  // The routes a fleet key was made for stay open to it.
  const topology = await send(f.app, { url: '/api/v1/system/topology' }, controller);
  assert.equal(topology.statusCode, 200, topology.body);
});

test('a read gateway asks for the key, then for its kind, and only then refuses a change', async (t) => {
  const { f, admin, personal, fleet } = await fixture(t, { sharedDownloads: share });
  const [read, controller] = [await personal('read'), await fleet()];
  const reader = await createServer({
    ...f.config,
    role: 'reader',
    sharedDownloads: { ...share, slot: 1 },
  });
  t.after(() => reader.close());
  const allow = { allow: 'GET, HEAD' };
  for (const name of ['raw', 'lfs', 'npm']) {
    const area = areas[name];
    const missing = { code: 'unauthorized', message: 'Valid service key required' };
    const [nobody, person, site, administrator] = await Promise.all(
      [{}, read, controller, admin].map((headers) => send(reader, area.write, headers)),
    );
    await t.test(name, () => {
      const failure = { ...missing, reason: 'credential_missing' };
      assertRefused(nobody, area, 401, failure, area.challenge);
      assertRefused(site, area, 403, fleetKey);
      assertRefused(person, area, 405, readOnly, allow);
      assertRefused(administrator, area, 405, readOnly, allow);
    });
  }
  // The image registry registers no change on a read gateway: everybody gets one answer.
  for (const headers of [{}, read, controller, admin])
    assertRefused(await send(reader, areas.oci.write, headers), areas.api, 405, readOnly, allow);
  for (const [name, area] of Object.entries(areas)) {
    const answer = await send(reader, area.read, admin);
    assert.ok([200, 404].includes(answer.statusCode), `${name}: ${answer.body}`);
  }
});

test('a stop, lost ownership and a full server come before the key', async (t) => {
  const drain = new RequestDrain();
  const { f, admin } = await fixture(t, { maxRequests: 1 }, { drain });
  const everywhere = async (failure, extra) => {
    for (const [name, area] of Object.entries(areas))
      for (const headers of [{}, admin]) {
        const response = await send(f.app, area.read, headers);
        // Only Arkvory's own document announces when to come back.
        const retry = area.form === native ? 2 : undefined;
        await t.test(`${name}: ${failure.message}`, () => {
          assertRefused(response, area, 503, { ...failure, retry }, extra);
        });
      }
    // A download link takes a place like a key does, so it cannot get past a full server.
    const link = `${base}/artifacts/${randomUUID()}/content?token=dtl_${'A'.repeat(43)}`;
    const response = await send(f.app, { url: link });
    await t.test(`link: ${failure.message}`, () => {
      assertRefused(response, areas.api, 503, { ...failure, retry: 2 }, extra);
    });
  };
  await f.app.listen({ host: '127.0.0.1', port: 0 });
  // One request that never ends its body takes the only place.
  const slow = request({
    host: '127.0.0.1',
    port: f.app.server.address().port,
    method: 'PUT',
    path: `${base}/raw/slow.bin`,
    headers: { ...admin, 'content-length': '10', 'content-type': 'application/octet-stream' },
  });
  slow.on('error', () => undefined);
  slow.write('x');
  // Between the looks nothing else asks for the place, so the slow request gets it.
  do await delay(50);
  while ((await send(f.app, areas.api.read, admin)).statusCode !== 503);
  await everywhere({
    code: 'busy',
    message: 'Request capacity exceeded',
    reason: 'request_limit',
  });
  slow.destroy();

  const active = Object.getOwnPropertyDescriptor(PostgresCatalog.prototype, 'active');
  Object.defineProperty(PostgresCatalog.prototype, 'active', { ...active, get: () => false });
  try {
    await everywhere({
      code: 'unavailable',
      message: 'Gateway ownership or download lease lost; restart the service',
    });
  } finally {
    Object.defineProperty(PostgresCatalog.prototype, 'active', active);
  }
  drain.begin();
  await everywhere(
    { code: 'busy', message: 'Server is draining; retry later' },
    { connection: 'close' },
  );
});

test('a download link is asked for before the key and answers in its own words', async (t) => {
  const { f, admin } = await fixture(t);
  const issuer = await managedKey(f.app, admin, 'issuer', serviceActions);
  const artifact = await publish({ ...f, app: f.app, headers: admin });
  const url = `${base}/artifacts/${artifact.id}`;
  const made = await send(f.app, { method: 'POST', url: `${url}/links`, payload: {} }, issuer);
  assert.equal(made.statusCode, 201, made.body);
  // The next process knows the holder from the link alone, and its share of the bandwidth too.
  await f.restart();
  const wrong = `${url}/content?token=dtl_${'A'.repeat(43)}`;
  const missing = { code: 'unauthorized', message: 'Valid download link required' };
  const invalid = { ...missing, reason: 'credential_invalid' };
  for (const method of ['GET', 'HEAD']) {
    assert.equal((await send(f.app, { method, url: made.json().url })).statusCode, 200);
    // No challenge: a browser that opened a link must not ask its person for a password.
    const refused = await send(f.app, { method, url: wrong });
    assert.equal(refused.statusCode, 401);
    assert.equal(refused.headers['www-authenticate'], undefined);
    if (method === 'GET') assertRefused(refused, areas.api, 401, invalid);
  }
  // Any Authorization header, even a useless one, wins over the link.
  const useless = await send(f.app, { url: made.json().url }, { authorization: 'Digest x' });
  const required = { code: 'unauthorized', message: 'Valid service key required' };
  assertRefused(
    useless,
    areas.api,
    401,
    { ...required, reason: 'credential_missing' },
    areas.api.challenge,
  );
  // Elsewhere the parameter is not a credential.
  const { token } = made.json();
  for (const [name, area] of Object.entries(areas)) {
    const elsewhere = await send(f.app, { url: `${area.read.url}?token=${token}` });
    assert.equal(elsewhere.statusCode, 401, name);
    assert.match(elsewhere.body, /Valid service key required/, name);
  }
});

test('a mirrored repository refuses every change, whatever the key may do there', async (t) => {
  const mirror = {
    repository: 'elsewhere',
    upstream: 'http://127.0.0.1:9',
    sourceRepository: 'releases',
    tokenFile: 'unused',
  };
  const { f, admin } = await fixture(t, { mirrors: [mirror] });
  // The key has the same rights in both repositories.
  const writer = await managedKey(f.app, admin, 'writer', serviceActions);
  const changes = (repository) => ({
    raw: { method: 'PUT', url: `/api/v1/repositories/${repository}/raw/a.txt`, payload: 'a' },
    oci: { method: 'POST', url: `/v2/${repository}/tool/blobs/uploads/` },
  });
  for (const [name, change] of Object.entries(changes('releases'))) {
    const response = await send(f.app, change, { ...writer, 'content-type': 'text/plain' });
    assert.ok(response.statusCode < 300, `${name}: ${response.body}`);
  }
  for (const [name, change] of Object.entries(changes('elsewhere'))) {
    const response = await send(f.app, change, { ...writer, 'content-type': 'text/plain' });
    assert.equal(response.statusCode, 409, `${name}: ${response.body}`);
  }
  const looked = await send(f.app, { url: '/api/v1/repositories/elsewhere' }, writer);
  assert.equal(looked.statusCode, 200, looked.body);
});

test('a refused request is written down for the people of the repository it named', async (t) => {
  const { f, admin } = await fixture(t);
  const reader = await managedKey(f.app, admin, 'reader', serviceActions);
  const url = `${base}/artifacts/${randomUUID()}`;
  // Whoever is not of the repository leaves nothing there.
  const stranger = await send(f.app, { url }, bearer('x'.repeat(43)));
  assert.equal(stranger.statusCode, 401);
  const refused = await send(f.app, { url }, reader);
  assert.equal(refused.statusCode, 404, refused.body);
  const events = async () => {
    const response = await send(f.app, { url: `${base}/storage/events` }, reader);
    assert.equal(response.statusCode, 200, response.body);
    return response.json().items.filter(({ code }) => /not_found|unauthorized/.test(code));
  };
  // The server writes them once a second, beside its answers.
  const deadline = Date.now() + 10_000;
  while ((await events()).length === 0) {
    assert.ok(Date.now() < deadline, 'no event');
    await delay(100);
  }
  assert.deepEqual(
    (await events()).map(({ code, details }) => [code, details.status, details.requestId]),
    [['not_found', 404, refused.json().requestId]],
  );
});

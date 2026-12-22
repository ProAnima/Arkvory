import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HubReleases, reportUpdated } from '../apps/deploy/dist/hub.js';
import {
  defaultHub,
  hubSettings,
  hubUrl,
  licenceInstallId,
  parseHubSettings,
  recordStatistics,
  saveHubSettings,
} from '../apps/deploy/dist/hub-settings.js';
import { ReleaseHttpError } from '../apps/deploy/dist/release-http.js';
import { signRelease } from '../apps/deploy/dist/release-signature.js';
import { chooseRelease, hubClient } from '../apps/deploy/dist/staging.js';
import { initialUpdateSnapshot, monitorUpdates } from '../apps/deploy/dist/update-monitor.js';
import { removeTestDirectory } from './helpers.mjs';
import { testKey } from './release-test-key.mjs';

const archive = Buffer.from('runtime archive bytes');
const current = {
  format: 1,
  version: '1.0.0',
  commit: 'a'.repeat(40),
  schema: 28,
  archiveSha256: 'b'.repeat(64),
  setupSha256: 'c'.repeat(64),
};
const next = {
  ...current,
  version: '1.1.0',
  archiveSha256: createHash('sha256').update(archive).digest('hex'),
};

const now = '2026-12-10T09:00:00.000Z';
const uuid = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';

/** The hub's app API on loopback; downloads redirect to a separate "GitHub" path. */
async function fakeHub(t, key, { offer = '1.1.0', manifest = next } = {}) {
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  const files = {
    'arkvory-release.json': manifestBytes,
    'arkvory-release.json.sig': Buffer.from(
      signRelease(manifestBytes, key.pem, key.id, 'timestamp:1\tfile:arkvory-release.json'),
    ),
    'arkvory-runtime.zip': archive,
  };
  const seen = [];
  const offers = new Map([
    ['stable', offer],
    ['beta', offer],
  ]);
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://hub');
    seen.push({ path: url.pathname, query: url.search, headers: request.headers });
    const update = /^\/v1\/arkvory\/update\/[^/]+\/[^/]+\/([^/]+)$/.exec(url.pathname);
    const download = /^\/v1\/arkvory\/download\/1\.1\.0\/([^/]+)$/.exec(url.pathname);
    const file = /^\/github\/([^/]+)$/.exec(url.pathname);
    const version = offers.get(url.searchParams.get('channel'));
    if (update && version && update[1] !== version) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ version, platforms: {} }));
    } else if (update) response.writeHead(204).end();
    else if (download) response.writeHead(302, { location: `/github/${download[1]}` }).end();
    else if (file && files[file[1]]) response.writeHead(200).end(files[file[1]]);
    else response.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = `http://127.0.0.1:${String(server.address().port)}`;
  return { url, seen, files, offers };
}
const statisticsOn = (id) => ({ enabled: true, asked: '2026-12-01T10:00:00.000Z', installId: id });
const client = (url, id = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b') => ({
  settings: { ...defaultHub, url, statistics: id ? statisticsOn(id) : defaultHub.statistics },
  installId: id,
});

test('the hub offers a version; its signed manifest and the archive are verified', async (t) => {
  const key = testKey();
  const hub = await fakeHub(t, key);
  const releases = new HubReleases(client(hub.url), undefined, key.trusted);
  const selected = await releases.resolve(null, current);
  assert.deepEqual(selected.release, next);
  const check = hub.seen.find((entry) => entry.path.includes('/update/'));
  assert.equal(check.query, '?channel=stable');
  assert.equal(check.headers['x-install-id'], '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b');
  assert.match(check.path, /\/1\.0\.0$/);
  for (const entry of hub.seen) assert.equal(entry.headers.authorization, undefined);
  const directory = await mkdtemp(join(tmpdir(), 'arkvory-hub-'));
  t.after(() => removeTestDirectory(directory));
  await releases.download(selected.archiveUrl, join(directory, 'a.zip'), next.archiveSha256);
  assert.deepEqual(await readFile(join(directory, 'a.zip')), archive);
  await assert.rejects(
    releases.download(selected.archiveUrl, join(directory, 'b.zip'), 'd'.repeat(64)),
    /checksum/,
  );
  // Without statistics the install sends no id: the hub then offers only full rollouts.
  hub.seen.length = 0;
  await new HubReleases(client(hub.url, null), undefined, key.trusted).resolve(null, current);
  assert.equal(hub.seen[0].headers['x-install-id'], undefined);
});

const beforeWindow = '2026-12-10T02:55:00.000Z';
const inWindow = '2026-12-10T03:01:00.000Z';

/** Real channel settings, approval requests and signed manifests. Never start a deployment. */
async function monitoredHub(t) {
  const key = testKey();
  const hub = await fakeHub(t, key);
  const root = await mkdtemp(join(tmpdir(), 'arkvory-hub-monitor-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'config'));
  const state = { current, automatic: true, pin: null };
  const initial = initialUpdateSnapshot(state, beforeWindow);
  const applied = [];
  const phases = [];
  const channel = (name) => saveHubSettings(root, { ...defaultHub, url: hub.url, channel: name });
  const poll = async (previous, at, request = null) => {
    const connection = await hubClient(root);
    const releases = new HubReleases(connection, undefined, key.trusted);
    return monitorUpdates(
      state,
      previous,
      request,
      at,
      {
        save: async (snapshot) => phases.push(snapshot.phase),
        resolve: async () => (await releases.resolve(null, current))?.release ?? current,
        apply: async (...approval) => {
          applied.push(approval);
          return { ...state, current: next };
        },
      },
      { channel: connection.settings.channel, statistics: false, statisticsAsked: null },
    );
  };
  const checks = () => hub.seen.filter((r) => r.path.includes('/update/')).map((r) => r.query);
  return { hub, initial, applied, phases, channel, poll, checks };
}

const applyOffer = (snapshot) => ({
  kind: 'apply',
  id: uuid,
  expectedRevision: snapshot.revision,
  version: snapshot.latest.version,
  sha256: snapshot.latest.sha256,
});

test('a hub withdrawal (204) revokes a recent signed offer for the timer and the console', async (t) => {
  const f = await monitoredHub(t);
  await f.channel('stable');
  const offered = await f.poll(f.initial, beforeWindow);
  assert.deepEqual(offered.latest, {
    version: next.version,
    schema: next.schema,
    sha256: next.archiveSha256,
  });
  f.hub.offers.delete('stable');
  const timed = await f.poll(offered, inWindow);
  assert.equal(timed.latest.version, current.version);
  assert.equal(timed.checkedAt, inWindow);
  const manual = await f.poll(offered, inWindow, applyOffer(offered));
  assert.equal(manual.error, 'update_failed');
  assert.equal(manual.latest.version, current.version);
  assert.deepEqual(f.checks(), Array(3).fill('?channel=stable'));
  assert.deepEqual(f.applied, []);
  assert.ok(!f.phases.includes('updating'));
});

test('switching from beta to stable discards the queued beta approval and polls stable immediately', async (t) => {
  const f = await monitoredHub(t);
  f.hub.offers.delete('stable');
  await f.channel('beta');
  const beta = await f.poll(f.initial, beforeWindow);
  assert.equal(beta.latest.version, next.version);
  await f.channel('stable');
  const stale = await f.poll(beta, '2026-12-10T02:56:00.000Z', applyOffer(beta));
  assert.equal(stale.error, 'conflict');
  assert.equal(stale.latest, null);
  assert.equal(stale.checkedAt, null);
  const stable = await f.poll(stale, '2026-12-10T02:57:00.000Z');
  assert.equal(stable.channel, 'stable');
  assert.equal(stable.latest.version, current.version);
  await f.poll(stable, inWindow);
  assert.deepEqual(f.checks(), ['?channel=beta', '?channel=stable']);
  assert.deepEqual(f.applied, []);
  assert.ok(!f.phases.includes('updating'));
});

test('nothing newer, a foreign signature or a mismatched manifest install nothing', async (t) => {
  const key = testKey();
  const quiet = await fakeHub(t, key, { offer: null });
  assert.equal(
    await new HubReleases(client(quiet.url), undefined, key.trusted).resolve(null, current),
    null,
  );
  const hub = await fakeHub(t, key);
  await assert.rejects(
    new HubReleases(client(hub.url), undefined, testKey().trusted).resolve(null, current),
    /unknown key/,
  );
  const lying = await fakeHub(t, key, { manifest: { ...next, version: '1.2.0' } });
  await assert.rejects(
    new HubReleases(client(lying.url), undefined, key.trusted).resolve(null, current),
    /does not match/,
  );
  // An explicit version skips the decision but not the signature.
  const pinned = await new HubReleases(client(hub.url), undefined, key.trusted).resolve(
    '1.1.0',
    current,
  );
  assert.equal(pinned.release.version, '1.1.0');
  assert.ok(!hub.seen.some((entry) => entry.path.includes('/update/') && entry.query === ''));
});

test('GitHub replaces the hub only when the hub cannot be reached', async () => {
  const github = { resolve: async () => ({ release: next, archiveUrl: 'github' }) };
  const failing = (error) => ({
    resolve: async () => {
      throw error;
    },
  });
  for (const error of [
    new ReleaseHttpError(503),
    new TypeError('fetch failed'),
    Object.assign(new Error('timed out'), { name: 'TimeoutError' }),
  ]) {
    const chosen = await chooseRelease(failing(error), async () => github, null, current);
    assert.equal(chosen.from, github, error.message);
  }
  for (const error of [new ReleaseHttpError(404), new Error('Release signature is not valid')]) {
    let asked = false;
    await assert.rejects(
      chooseRelease(
        failing(error),
        async () => {
          asked = true;
          return github;
        },
        null,
        current,
      ),
      (thrown) => thrown === error,
    );
    assert.equal(asked, false, error.message);
  }
  const quiet = { resolve: async () => null };
  assert.equal((await chooseRelease(quiet, async () => github, null, current)).selected, null);
  assert.equal((await chooseRelease(null, async () => github, null, current)).from, github);
});

test('hub settings default to the studio hub, ask before statistics and validate every field', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-hub-settings-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'config'));
  assert.deepEqual(await hubSettings(root), defaultHub);
  assert.deepEqual(defaultHub.statistics, { enabled: false, asked: null, installId: null });
  await saveHubSettings(root, { ...defaultHub, url: null, channel: 'beta' });
  assert.deepEqual(await hubSettings(root), { ...defaultHub, url: null, channel: 'beta' });
  // The brand's shared keys, the same in every product (set-keys).
  const stored = JSON.parse(await readFile(join(root, 'config', 'hub.json'), 'utf8'));
  assert.equal(stored.format, 2);
  assert.equal(stored['statistics.enabled'], false);
  assert.equal(stored['statistics.asked'], null);
  assert.equal(stored.install_id, null);
  assert.equal(hubUrl('https://hub.example/'), 'https://hub.example');
  assert.equal(hubUrl('http://127.0.0.1:8090'), 'http://127.0.0.1:8090');
  for (const bad of ['http://hub.example', 'https://u:p@hub.example', 'https://hub.example/?a=1'])
    assert.throws(() => hubUrl(bad), /https origin/, bad);
  const base = { format: 2, url: defaultHub.url, project: 'arkvory', channel: 'stable' };
  const answer = { 'statistics.enabled': false, 'statistics.asked': null, install_id: null };
  for (const bad of [
    { ...base, ...answer, channel: 'nightly' },
    { ...base, ...answer, project: 'A B' },
    { ...base, ...answer, format: 3 },
    { ...base },
    { ...base, ...answer, 'statistics.asked': 'yesterday' },
    { ...base, ...answer, install_id: 'host-name' },
    { ...base, format: 1 },
  ])
    assert.throws(() => parseHubSettings(bad, now));
  // A yes without its time or id was not given by an administrator: the question stays open.
  for (const half of [
    { 'statistics.enabled': true, 'statistics.asked': null, install_id: uuid },
    { 'statistics.enabled': true, 'statistics.asked': now, install_id: null },
  ])
    assert.deepEqual(parseHubSettings({ ...base, ...half }, now).statistics, defaultHub.statistics);
  const id = await licenceInstallId(root);
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(await licenceInstallId(root), id, 'made once and kept');
});

test('the old default is no answer, an old refusal stays a refusal', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-hub-migrate-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'config'));
  const old = { format: 1, url: defaultHub.url, project: 'arkvory', channel: 'beta' };
  assert.deepEqual(parseHubSettings({ ...old, statistics: true }, now).statistics, {
    enabled: false,
    asked: null,
    installId: null,
  });
  assert.deepEqual(parseHubSettings({ ...old, statistics: false }, now).statistics, {
    enabled: false,
    asked: now,
    installId: null,
  });
  // The file is rewritten once, so the refusal keeps the time it was first read.
  const path = join(root, 'config', 'hub.json');
  await writeFile(path, JSON.stringify({ ...old, statistics: false }));
  // A read outside the installation lock never rewrites the file.
  assert.equal((await hubSettings(root, false)).statistics.enabled, false);
  assert.equal(JSON.parse(await readFile(path, 'utf8')).format, 1);
  const first = await hubSettings(root);
  assert.equal(first.channel, 'beta');
  assert.equal(first.statistics.enabled, false);
  assert.notEqual(first.statistics.asked, null);
  assert.equal(JSON.parse(await readFile(path, 'utf8')).format, 2);
  assert.deepEqual(await hubSettings(root), first);
  await writeFile(path, JSON.stringify({ ...old, statistics: true }));
  assert.equal((await hubSettings(root)).statistics.asked, null);
});

test('a yes gets an id, an off forgets it and the next yes starts a new one', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-hub-answer-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'config'));
  const licence = await licenceInstallId(root);
  const yes = await recordStatistics(root, true);
  assert.equal(yes.statistics.enabled, true);
  assert.match(yes.statistics.installId, /^[0-9a-f-]{36}$/);
  assert.notEqual(yes.statistics.installId, licence, 'statistics never use the licence id');
  assert.equal((await recordStatistics(root, true)).statistics.installId, yes.statistics.installId);
  const no = await recordStatistics(root, false);
  assert.deepEqual({ ...no.statistics, asked: null }, defaultHub.statistics);
  assert.notEqual(no.statistics.asked, null);
  const again = await recordStatistics(root, true);
  assert.notEqual(again.statistics.installId, yes.statistics.installId);
  assert.equal(await licenceInstallId(root), licence, 'the licence id is never replaced');
});

/** A hub that records every request: update checks and statistics events. */
async function recordingHub(t) {
  const received = [];
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      received.push({
        method: request.method,
        path: request.url,
        installId: request.headers['x-install-id'],
        body: body ? JSON.parse(body) : null,
      });
      if (request.method === 'POST') response.writeHead(202).end('{"accepted":1}');
      else response.writeHead(204).end();
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return { url: `http://127.0.0.1:${String(server.address().port)}`, received };
}

test('no statistics reach the hub before an answer or after a refusal', async (t) => {
  const hub = await recordingHub(t);
  const root = await mkdtemp(join(tmpdir(), 'arkvory-hub-gate-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'config'));
  await saveHubSettings(root, { ...defaultHub, url: hub.url });
  /** One update check and one installed update, as the updater does them. */
  const cycle = async () => {
    const connection = await hubClient(root);
    await new HubReleases(connection, undefined, testKey().trusted).approved(current);
    await reportUpdated(connection, next);
    return hub.received.splice(0);
  };
  const anonymous = (requests, label) => {
    assert.deepEqual(
      requests.map((request) => request.method),
      ['GET'],
      `${label}: only the update check, no event`,
    );
    assert.equal(requests[0].installId, undefined, `${label}: no install id`);
  };
  anonymous(await cycle(), 'before an answer');
  await recordStatistics(root, false);
  anonymous(await cycle(), 'after a refusal');
  const { statistics } = await recordStatistics(root, true);
  const sent = await cycle();
  assert.deepEqual(
    sent.map((request) => request.method),
    ['GET', 'POST'],
  );
  assert.equal(sent[0].installId, statistics.installId);
  assert.equal(sent[1].body.install_id, statistics.installId);
  assert.deepEqual(sent[1].body.events, [{ kind: 'updated' }]);
  await recordStatistics(root, false);
  anonymous(await cycle(), 'after turning it off');
  // With the hub off nothing at all goes to the studio.
  await saveHubSettings(root, { ...(await hubSettings(root)), url: null });
  assert.equal(await hubClient(root), null);
});

test('an updated event is sent with statistics on and never otherwise', async (t) => {
  const hub = await recordingHub(t);
  const url = hub.url;
  await reportUpdated(client(url), next);
  await reportUpdated({ ...client(url), settings: { ...defaultHub, url } }, next);
  await reportUpdated(client(url, null), next);
  const received = hub.received;
  assert.equal(received.length, 1);
  assert.equal(received[0].path, '/v1/arkvory/events');
  assert.equal(received[0].body.version, '1.1.0');
  assert.deepEqual(received[0].body.events, [{ kind: 'updated' }]);
  // A hub that cannot be reached is not an error of the update.
  await reportUpdated(client('http://127.0.0.1:9'), next);
});

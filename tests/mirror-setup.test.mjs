import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { SdkMirrorSource } from '../apps/worker/dist/mirror-source.js';
import { readCatalogChangePage } from '@proanima/arkvory-contracts';
import { configureMirror, fetchProbe, upstreamOrigin } from '../apps/deploy/dist/mirror-setup.js';
import { removeTestDirectory } from './helpers.mjs';

/** Compose files are owned by the container user; a test that is not root can only use its own. */
const containerUser = process.getuid?.() ?? 1000;
import { selfSignedCertificate } from './tls-certificate.mjs';

const release = { version: '1.0.0', commit: 'c', schema: 28, archiveSha256: 'a', setupSha256: 's' };
const key = 'arkvory_' + 'k'.repeat(40);

async function installation(t, mode = 'systemd') {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-mirror-setup-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'config'));
  await writeFile(join(root, 'config/runtime.json'), JSON.stringify({ ARKVORY_PORT: '8080' }));
  const tokenFile = join(root, 'source.key');
  await writeFile(tokenFile, key + '\n');
  return { root, tokenFile, state: { mode, current: release } };
}

function services(fail = 0) {
  const calls = [];
  let ready = 0;
  return {
    calls,
    stop: async () => calls.push('stop'),
    start: async () => calls.push('start'),
    healthy: async () => {
      calls.push('healthy');
      if (++ready === fail) throw new Error('readiness failed');
    },
  };
}

const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const attach = (tokenFile) => ({
  repository: 'releases',
  upstream: 'https://arkvory.example',
  tokenFile,
});

test('attaching checks the source with the key, writes the mirror and restarts', async (t) => {
  const { root, tokenFile, state } = await installation(t);
  const probes = [];
  const control = services();
  const outcome = await configureMirror(
    root,
    state,
    attach(tokenFile),
    control,
    async (...args) => {
      probes.push(args);
    },
  );
  assert.deepEqual(outcome, { kind: 'attached', stages: undefined });
  assert.deepEqual(probes, [['https://arkvory.example', 'releases', key]]);
  const mirrorsFile = join(root, 'config/mirrors/mirrors.json');
  assert.equal((await json(join(root, 'config/runtime.json'))).ARKVORY_MIRRORS_FILE, mirrorsFile);
  assert.deepEqual((await json(mirrorsFile)).mirrors, [
    {
      repository: 'releases',
      upstream: 'https://arkvory.example',
      sourceRepository: 'releases',
      tokenFile: join(root, 'config/mirrors/releases.token'),
    },
  ]);
  assert.equal((await readFile(join(root, 'config/mirrors/releases.token'), 'utf8')).trim(), key);
  assert.deepEqual(control.calls, ['stop', 'start', 'healthy']);
  // Detaching keeps the data and removes the setting, the key and the variable.
  assert.deepEqual(await configureMirror(root, state, { detach: 'releases' }, services()), {
    kind: 'detached',
  });
  assert.equal((await json(join(root, 'config/runtime.json'))).ARKVORY_MIRRORS_FILE, undefined);
  await assert.rejects(readFile(join(root, 'config/mirrors/releases.token')), { code: 'ENOENT' });
});

test('import mode keeps its stages and refuses invalid ones before any request', async (t) => {
  const { root, tokenFile, state } = await installation(t);
  await configureMirror(
    root,
    state,
    { ...attach(tokenFile), stages: ['release', 'hotfix'] },
    services(),
    async () => undefined,
  );
  const mirrors = await json(join(root, 'config/mirrors/mirrors.json'));
  assert.deepEqual(mirrors.mirrors[0].stages, ['release', 'hotfix']);
  for (const stages of [['Release'], [], ['a', 'a']])
    await assert.rejects(
      configureMirror(root, state, { ...attach(tokenFile), stages }, services(), async () =>
        assert.fail('no request'),
      ),
      /--mirror-stages/,
    );
});

test('Compose sees the files inside the containers through a generated mount', async (t) => {
  const { root, tokenFile, state } = await installation(t, 'compose');
  await configureMirror(
    root,
    state,
    attach(tokenFile),
    services(),
    async () => undefined,
    containerUser,
  );
  const runtime = await json(join(root, 'config/runtime.json'));
  assert.equal(runtime.ARKVORY_MIRRORS_FILE, '/run/arkvory/mirrors/mirrors.json');
  // The token is a secret: only the container user reads it.
  if (process.platform !== 'win32') {
    const token = await stat(join(root, 'config/mirrors/releases.token'));
    assert.equal(token.mode & 0o777, 0o600);
    assert.equal(token.uid, containerUser);
  }
  const mirrors = await json(join(root, 'config/mirrors/mirrors.json'));
  assert.equal(mirrors.mirrors[0].tokenFile, '/run/arkvory/mirrors/releases.token');
  const override = await readFile(join(root, 'config/compose.mirrors.yml'), 'utf8');
  assert.match(override, /\.\/config\/mirrors:\/run\/arkvory\/mirrors:ro/);
});

test('a refused source or a failed restart changes nothing', async (t) => {
  const { root, tokenFile, state } = await installation(t);
  const before = await readFile(join(root, 'config/runtime.json'), 'utf8');
  const untouched = services();
  await assert.rejects(
    configureMirror(root, state, attach(tokenFile), untouched, async () => {
      throw new Error('The source refused /api/v1/capabilities (401)');
    }),
    /refused/,
  );
  assert.deepEqual(untouched.calls, [], 'nothing restarts before the source is verified');
  const failing = services(1);
  await assert.rejects(
    configureMirror(root, state, attach(tokenFile), failing, async () => undefined),
    /previous configuration is restored \(readiness failed\)/,
  );
  assert.equal(await readFile(join(root, 'config/runtime.json'), 'utf8'), before);
  await assert.rejects(readFile(join(root, 'config/mirrors/mirrors.json')), { code: 'ENOENT' });
  assert.deepEqual(failing.calls, ['stop', 'start', 'healthy', 'stop', 'start', 'healthy']);
});

test('inputs are refused before any request: origin, repository, key file and source', async (t) => {
  const { root, tokenFile, state } = await installation(t);
  const never = async () => assert.fail('no request');
  for (const upstream of [
    'http://arkvory.example',
    'https://a.example/api',
    'https://u:p@a.example',
  ])
    assert.throws(() => upstreamOrigin(upstream), /origin/);
  assert.equal(upstreamOrigin('http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  await assert.rejects(
    configureMirror(root, state, { ...attach(tokenFile), repository: 'Bad' }, services(), never),
    /--mirror/,
  );
  await assert.rejects(
    configureMirror(root, state, { ...attach('relative.key') }, services(), never),
    /absolute path/,
  );
  await assert.rejects(
    configureMirror(root, state, { detach: 'releases' }, services()),
    /not a mirrored/,
  );
  await configureMirror(root, state, attach(tokenFile), services(), async () => undefined);
  await assert.rejects(
    configureMirror(
      root,
      state,
      { ...attach(tokenFile), sourceRepository: 'other' },
      services(),
      never,
    ),
    /another source; detach it first/,
  );
  // The same source repository into a second repository: its versions would all be skipped.
  await assert.rejects(
    configureMirror(
      root,
      state,
      { ...attach(tokenFile), repository: 'prod', sourceRepository: 'releases' },
      services(),
      never,
    ),
    /releases already takes releases from this source/,
  );
});

test('the probe asks the source for the mirror feed with the key and never echoes the key', async (t) => {
  let mode = 'ok';
  const seen = [];
  const server = createServer((request, response) => {
    seen.push([request.url, request.headers.authorization]);
    if (mode === 'refused') return response.writeHead(401).end('{}');
    response.writeHead(200, { 'content-type': 'application/json' });
    if (request.url === '/api/v1/capabilities')
      return response.end(JSON.stringify({ features: mode === 'old' ? {} : { mirrorFeed: true } }));
    response.end(
      JSON.stringify({
        items: [],
        head: '0',
        next: null,
        epoch: mode === 'legacy' ? undefined : randomUUID(),
      }),
    );
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => server.close(done)));
  const origin = `http://127.0.0.1:${String(server.address().port)}`;
  await fetchProbe(origin, 'releases', key);
  assert.deepEqual(seen, [
    ['/api/v1/capabilities', `Bearer ${key}`],
    ['/api/v1/repositories/releases/changes?limit=1', `Bearer ${key}`],
  ]);
  mode = 'refused';
  await assert.rejects(fetchProbe(origin, 'releases', key), (error) => {
    assert.match(error.message, /does not accept this key/);
    assert.ok(!error.message.includes(key));
    return true;
  });
  mode = 'old';
  await assert.rejects(fetchProbe(origin, 'releases', key), /without the mirror change feed/);
  mode = 'legacy';
  const legacy = { items: [], head: '0', next: null };
  assert.deepEqual(readCatalogChangePage(legacy), legacy);
  assert.throws(() => readCatalogChangePage({ ...legacy, epoch: 'bad' }), /epoch/);
  await assert.rejects(fetchProbe(origin, 'releases', key), /epoch/);
  const source = new SdkMirrorSource(origin, 'releases', () => key, new AbortController().signal);
  await assert.rejects(source.changes('0', { throwIfAborted() {} }), {
    code: 'mirror_epoch_required',
  });
});

test('a source with a self-signed certificate is reached only with its authority', async (t) => {
  const { root, tokenFile, state } = await installation(t);
  const certificate = selfSignedCertificate();
  const source = createHttpsServer(certificate, (request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify(
        request.url?.startsWith('/api/v1/capabilities')
          ? { features: { mirrorFeed: true } }
          : { items: [], head: '0', next: null, epoch: randomUUID() },
      ),
    );
  });
  source.listen(0, '127.0.0.1');
  await once(source, 'listening');
  t.after(() => source.close());
  const upstream = `https://localhost:${String(source.address().port)}`;
  const change = (caFile) => ({ repository: 'releases', upstream, tokenFile, caFile });
  // Without the authority the probe refuses before any change; TLS is never relaxed.
  const untouched = services();
  await assert.rejects(
    configureMirror(root, state, change(undefined), untouched),
    /cannot be reached over verified TLS/,
  );
  assert.deepEqual(untouched.calls, []);
  const garbage = join(root, 'garbage.pem');
  await writeFile(garbage, 'not a certificate');
  await assert.rejects(configureMirror(root, state, change(garbage), services()), /1 to 64/);
  const expired = join(root, 'expired.pem');
  const day = 24 * 60 * 60 * 1000;
  await writeFile(
    expired,
    selfSignedCertificate({ notBefore: new Date(Date.now() - 3 * day), days: 1 }).cert,
  );
  await assert.rejects(configureMirror(root, state, change(expired), services()), /expired/);
  await assert.rejects(readFile(join(root, 'config/mirrors/ca.pem')), { code: 'ENOENT' });

  const authority = join(root, 'source-ca.pem');
  await writeFile(authority, certificate.cert);
  assert.equal(
    (await configureMirror(root, state, change(authority), services())).kind,
    'attached',
  );
  const stored = join(root, 'config/mirrors/ca.pem');
  assert.equal((await json(join(root, 'config/runtime.json'))).ARKVORY_MIRRORS_CA_FILE, stored);
  assert.equal(await readFile(stored, 'utf8'), certificate.cert);
  // A second mirror's authority is added: the first mirror keeps trusting its own source.
  const other = selfSignedCertificate();
  const both = join(root, 'other-ca.pem');
  await writeFile(both, other.cert + certificate.cert);
  const second = { ...change(both), repository: 'builds' };
  assert.equal((await configureMirror(root, state, second, services())).kind, 'attached');
  const bundle = await readFile(stored, 'utf8');
  assert.equal(bundle.split('-----BEGIN CERTIFICATE-----').length - 1, 2, 'each one once');
  assert.ok(bundle.includes(certificate.cert.trim()) && bundle.includes(other.cert.trim()));
  // The authorities go with the last mirror.
  assert.equal(
    (await configureMirror(root, state, { detach: 'releases' }, services())).kind,
    'detached',
  );
  assert.equal(await readFile(stored, 'utf8'), bundle);
  assert.equal(
    (await configureMirror(root, state, { detach: 'builds' }, services())).kind,
    'detached',
  );
  assert.equal((await json(join(root, 'config/runtime.json'))).ARKVORY_MIRRORS_CA_FILE, undefined);
  await assert.rejects(readFile(stored), { code: 'ENOENT' });
});

test('a new key needs only the repository: source and stages stay, the mode never changes', async (t) => {
  const { root, tokenFile, state } = await installation(t);
  const ok = async () => undefined;
  await configureMirror(root, state, { ...attach(tokenFile), stages: ['release'] }, services(), ok);
  const rotated = join(root, 'rotated.key');
  await writeFile(rotated, 'arkvory_' + 'r'.repeat(40));
  const probes = [];
  const result = await configureMirror(
    root,
    state,
    { repository: 'releases', tokenFile: rotated },
    services(),
    async (...args) => {
      probes.push(args);
    },
  );
  assert.deepEqual(result, { kind: 'attached', stages: ['release'] });
  assert.deepEqual(probes, [['https://arkvory.example', 'releases', 'arkvory_' + 'r'.repeat(40)]]);
  const [entry] = (await json(join(root, 'config/mirrors/mirrors.json'))).mirrors;
  assert.deepEqual(entry.stages, ['release'], 'still an import, not a read-only mirror');
  assert.equal(
    (await readFile(join(root, 'config/mirrors/releases.token'), 'utf8')).trim(),
    'arkvory_' + 'r'.repeat(40),
  );
  // A mirror never becomes an import by a re-run.
  await configureMirror(root, state, { ...attach(tokenFile), repository: 'other' }, services(), ok);
  await assert.rejects(
    configureMirror(
      root,
      state,
      { repository: 'other', tokenFile, stages: ['release'] },
      services(),
      ok,
    ),
    /read-only mirror; an import needs a repository of its own/,
  );
});

test('several repositories or all are detached with one restart', async (t) => {
  const { root, tokenFile, state } = await installation(t);
  const ok = async () => undefined;
  for (const repository of ['a', 'b', 'c'])
    await configureMirror(
      root,
      state,
      { ...attach(tokenFile), repository, sourceRepository: repository },
      services(),
      ok,
    );
  const control = services();
  assert.equal((await configureMirror(root, state, { detach: 'a, b' }, control)).kind, 'detached');
  assert.deepEqual(control.calls, ['stop', 'start', 'healthy']);
  assert.deepEqual(
    (await json(join(root, 'config/mirrors/mirrors.json'))).mirrors.map((m) => m.repository),
    ['c'],
  );
  await assert.rejects(configureMirror(root, state, { detach: 'c,x' }, services()), /x is not/);
  assert.equal(
    (await configureMirror(root, state, { detach: 'all' }, services())).kind,
    'detached',
  );
  assert.equal((await json(join(root, 'config/runtime.json'))).ARKVORY_MIRRORS_FILE, undefined);
  for (const repository of ['a', 'b', 'c'])
    await assert.rejects(readFile(join(root, `config/mirrors/${repository}.token`)), {
      code: 'ENOENT',
    });
});

test('a refusal of the source says what to do: revoked key, missing grant, missing repository', async (t) => {
  for (const [status, expected] of [
    [401, /does not accept this key/],
    [403, /may not read releases on the source: grant it read access/],
    [404, /has no repository releases/],
  ]) {
    const server = createServer((request, response) => {
      if (request.url === '/api/v1/capabilities') {
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify({ features: { mirrorFeed: true } }));
      } else {
        response.statusCode = status;
        response.end('{}');
      }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    const { port } = server.address();
    await assert.rejects(fetchProbe(`http://127.0.0.1:${String(port)}`, 'releases', key), expected);
  }
});

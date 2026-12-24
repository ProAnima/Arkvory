// How the API is put together: the order in which routes, hooks and metrics are registered, what
// one round of maintenance does, which objects its parts share and in what order they close.
// Clients see little of it at once, so it is held here, where a moved part would change it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { OciRegistry, ScopedCatalog, StorageService } from '@proanima/arkvory-application';
import {
  DiagnosticLogger,
  FileRawStaging,
  ModuleHostServices,
  ModuleRuntime,
  PostgresCatalog,
  PostgresContentPins,
  PostgresSecurityAudit,
  PostgresServices,
  PostgresStoragePolicy,
  parseModuleSelections,
} from '@proanima/arkvory-infrastructure';
import { createServer } from '../../apps/api/dist/index.js';
import { moduleInstallation } from '../module-fixtures.mjs';
import { echoRoutesPackage } from '../module-route-fixtures.mjs';
import { publish } from './backup-fixture.mjs';
import { base, setup } from './fixture.mjs';

/** Calls `note` before a method of every object of the type, until the test ends. */
function before(t, type, name, note) {
  const original = type.prototype[name];
  assert.equal(typeof original, 'function', `${type.name}.${name}`);
  type.prototype[name] = function (...values) {
    note.apply(this, values);
    return original.apply(this, values);
  };
  t.after(() => {
    type.prototype[name] = original;
  });
}

/** Everything `start` registers in Fastify, in order; `refuse` breaks the start at one route. */
async function assembled(start, { refuse } = {}) {
  const steps = [];
  const scopes = [];
  const listener = ({ fastify }) => {
    const scope = (instance) => {
      if (!scopes.includes(instance)) scopes.push(instance);
      return scopes.indexOf(instance);
    };
    scope(fastify);
    fastify.addHook('onRoute', function ({ method, url }) {
      if (url === refuse) throw new Error(`Controlled failure at ${url}`);
      const automatic = [method].flat().join() === 'HEAD';
      if (!automatic) steps.push(`${scope(this)} ${[method].flat().join('|')} ${url}`);
    });
    for (const name of ['addHook', 'setErrorHandler', 'setNotFoundHandler', 'register']) {
      const original = fastify[name];
      fastify[name] = function (...values) {
        steps.push(`${scope(this)} ${name === 'addHook' ? values[0] : name}`);
        return original.apply(this, values);
      };
    }
  };
  subscribe('fastify.initialization', listener);
  try {
    const app = await start();
    await app.ready();
    return { app, steps };
  } finally {
    unsubscribe('fastify.initialization', listener);
  }
}

const mirrors = ['copies', 'images'].map((repository) => ({
  repository,
  upstream: 'http://127.0.0.1:9',
  sourceRepository: 'releases',
  tokenFile: 'unused',
}));

/** The first route of every part of the API, in the order of the registration. */
const landmarks = [
  '0 GET /health/metrics',
  '0 GET /health/live',
  '0 GET /api/v1/system/updates',
  '0 GET /api/v1/system/downloads/settings',
  '0 GET /api/v1/system/changes',
  '0 GET /api/v1/fleet/overview',
  '0 POST /api/v1/system/fleet/pairings',
  '0 GET /api/v1/system/topology',
  '0 GET /api/v1/events',
  '0 GET /api/v1/system/modules',
  '0 GET /api/ext/openapi.json',
  '0 GET /api/v1/system/license',
  '0 POST /api/v1/feedback',
  '0 GET /api/v1/operations',
  '0 GET /api/v1/auth/options',
  '0 GET /api/v1/capabilities',
  '0 GET /api/v1/repositories',
  '0 GET /api/v1/repositories/:repository/artifacts/:id',
  '0 GET /api/v1/repositories/:repository/artifacts/:id/tree',
  '0 POST /api/v1/repositories/:repository/artifacts/:id/links',
  '0 GET|HEAD /api/v1/repositories/:repository/artifacts/:id/content',
  '0 GET|HEAD /api/v1/repositories/:repository/asset/content',
  // The scopes of raw files, Git LFS, npm and images: their own routes follow at the end.
  '0 register',
  '0 register',
  '0 register',
  '0 register',
  // A module: its routes, then the scope of the ones that take a stream.
  '0 GET|HEAD /api/ext/echo/v1/info/:word',
  '0 register',
  '0 GET /api/v1/repositories/:repository/storage/policy',
  '0 GET /api/v1/repositories/:repository/storage/cleanup',
  '0 GET /api/v1/repositories/:repository/storage/placement',
  '0 GET /api/v1/repositories/:repository/artifacts/:id/deletion',
  '0 GET /api/v1/backup/status',
  '0 GET /api/v1/mirrors',
  '0 GET /api/v1/repositories/:repository/artifacts/:id/attachments',
  '0 POST /api/v1/repositories/:repository/uploads',
  '0 GET /api/v1/repositories/:repository/artifacts/:id/annotations',
  '0 GET /api/v1/search',
  '0 GET /api/v1/repositories/:repository/artifacts/:id/stages',
  '0 GET /console/',
  '1 PUT /api/v1/repositories/:repository/raw/*',
  '2 POST /lfs/:repository/objects/batch',
  '3 GET|HEAD|PUT|DELETE /npm/:repository/*',
  '4 GET|HEAD|POST|PUT|PATCH|DELETE /v2/*',
  '5 POST /api/ext/echo/v1/repositories/:repository/echo',
];

test('routes, hooks and metrics are registered in one order, every time', async (t) => {
  const host = await moduleInstallation(t);
  await host.install(echoRoutesPackage(host.keys.module));
  const f = await setup(t, {
    mirrors,
    installedModules: host.source(),
    modules: parseModuleSelections({ format: 1, modules: { echo: { enabled: true } } }),
  });
  await f.app.close();
  const { app, steps } = await assembled(() => createServer(f.config));
  try {
    const known = new Set(landmarks);
    await t.test('routes', () => {
      assert.deepEqual(
        steps.filter((step) => known.has(step)),
        landmarks,
      );
    });
    await t.test('hooks', () => {
      assert.deepEqual(
        steps.filter((step) => !step.includes('/') && step !== '0 register'),
        [
          // The stop and the close of the process, the guard of the contract, the unknown paths.
          ...['0 preClose', '0 onClose', '0 onRoute', '0 onReady', '0 onRoute'],
          '0 setNotFoundHandler',
          // Metrics see a request before the check of the key can refuse it.
          ...['0 onRequest', '0 onRequest', '0 onReady', '0 onResponse'],
          ...['0 preValidation', '0 onRequest', '0 setErrorHandler'],
          // Git LFS, npm and images answer errors in their own documents.
          ...['2 setErrorHandler', '3 setErrorHandler', '4 setErrorHandler', '4 onSend'],
        ],
      );
    });
    await t.test('metrics', async () => {
      const { body } = await app.inject({ url: '/health/metrics', headers: f.headers });
      const families = [...body.matchAll(/^# TYPE arkvory_([a-z]+)/gm)].map(([, name]) => name);
      const parts = families.filter((name, i) => name !== families[i - 1]);
      assert.deepEqual(parts.slice(parts.indexOf('database')), [
        ...['database', 'backup', 'mirror', 'fleet', 'webhook', 'events', 'module', 'storage'],
        'metrics',
      ]);
    });
    await t.test('mirrors in the report of the installation', async () => {
      const url = '/api/v1/system/topology';
      const report = await app.inject({ url, headers: f.headers });
      assert.equal(report.statusCode, 200, report.body);
      assert.deepEqual(
        report.json().mirrors.map(({ repository }) => repository),
        ['copies', 'images'],
      );
    });
  } finally {
    await app.close();
  }
});

/** The timers of the server by their period; the test runs a round when it wants one. */
async function withTimers(start) {
  const { setInterval: original } = globalThis;
  const rounds = [];
  globalThis.setInterval = (run, every, ...rest) => {
    rounds.push({ every, run });
    return original(run, every, ...rest);
  };
  try {
    const app = await start();
    await app.ready();
    return { app, rounds };
  } finally {
    globalThis.setInterval = original;
  }
}

async function eventually(check, what) {
  const deadline = Date.now() + 10_000;
  while (!check()) {
    assert.ok(Date.now() < deadline, what);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

test('a round of maintenance keeps its order, and a failed policy does not stop the rest', async (t) => {
  const f = await setup(t, { mirrors, logLevel: 'error' });
  await f.app.close();
  const steps = [];
  const principals = [];
  let fail = false;
  let owned = true;
  before(t, PostgresStoragePolicy, 'monitorCapacities', () => {
    steps.push('capacities');
    if (fail) throw new Error('Controlled failure of the policies');
  });
  before(t, PostgresSecurityAudit, 'prune', () => steps.push('journal'));
  before(t, OciRegistry, 'expireUploads', () => steps.push('image uploads'));
  before(t, FileRawStaging, 'prune', (seconds) => steps.push(`staged files ${String(seconds)}`));
  before(t, DiagnosticLogger, 'write', ({ code }) => {
    if (code === 'maintenance.unavailable') steps.push(code);
  });
  // Two policies are due, by a key that may clean both repositories. One of them became a mirror,
  // and only the synchronization deletes there.
  const { due, run } = PostgresStoragePolicy.prototype;
  const { principalForKey } = PostgresServices.prototype;
  t.after(() => {
    Object.assign(PostgresStoragePolicy.prototype, { due, run });
    PostgresServices.prototype.principalForKey = principalForKey;
  });
  PostgresStoragePolicy.prototype.due = () => {
    steps.push('due');
    const policy = { authorizer_key_id: 'key', revision: '1' };
    return Promise.resolve(['copies', 'releases'].map((repository) => ({ repository, ...policy })));
  };
  PostgresServices.prototype.principalForKey = (key) => {
    principals.push(key);
    const actions = ['storage.manage', 'artifact.delete'];
    const bindings = ['copies', 'releases'].map((id) => ({
      resource: { kind: 'repository', id },
      actions,
    }));
    const managed = { account: 'policy', bindings };
    return Promise.resolve({ id: 'policy', repositories: [], permissions: [], managed });
  };
  PostgresStoragePolicy.prototype.run = ({ repository }) => {
    steps.push(`${repository} cleaned`);
    return Promise.resolve();
  };
  before(t, PostgresStoragePolicy, 'monitor', (repository, _revision, code) => {
    steps.push(`${repository} ${code}`);
    owned = !steps.includes('stop owning');
  });
  const active = Object.getOwnPropertyDescriptor(PostgresCatalog.prototype, 'active');
  Object.defineProperty(PostgresCatalog.prototype, 'active', {
    ...active,
    get() {
      return owned && active.get.call(this);
    },
  });
  t.after(() => Object.defineProperty(PostgresCatalog.prototype, 'active', active));

  const { app, rounds } = await withTimers(() => createServer(f.config));
  try {
    assert.deepEqual(
      rounds.map(({ every }) => every),
      [5000, 30000, 10000, 60000, 30000, 1000],
    );
    const maintain = rounds.find(({ every }) => every === 60000).run;
    const round = async (last) => {
      steps.length = 0;
      maintain();
      await eventually(() => steps.includes(last), `${last}: ${steps.join(', ')}`);
      return steps.slice();
    };
    const after = ['journal', 'image uploads', 'staged files 86400'];
    assert.deepEqual(await round('staged files 86400'), [
      ...['capacities', 'due', 'copies conflict', 'releases cleaned'],
      ...after,
    ]);
    assert.deepEqual(principals, ['key', 'key']);
    await new Promise((resolve) => setTimeout(resolve, 100));
    fail = true;
    assert.deepEqual(await round('maintenance.unavailable'), [
      'capacities',
      ...after,
      'maintenance.unavailable',
    ]);
    // A process that lost its storage during the round leaves the rest to the new owner.
    fail = false;
    steps.length = 0;
    await new Promise((resolve) => setTimeout(resolve, 100));
    maintain();
    steps.push('stop owning');
    await eventually(() => steps.includes('copies conflict'), steps.join(', '));
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.deepEqual(
      steps.filter((step) => ['releases cleaned', ...after].includes(step)),
      [],
    );
  } finally {
    owned = true;
    await app.close();
  }
});

test('a stop waits for the round of maintenance that runs', async (t) => {
  const f = await setup(t);
  await f.app.close();
  const steps = [];
  let finish;
  const { prune } = FileRawStaging.prototype;
  t.after(() => {
    FileRawStaging.prototype.prune = prune;
  });
  // The last step of the round, held until the stop had every chance to go on without it.
  FileRawStaging.prototype.prune = async () => {
    steps.push('round');
    await new Promise((resolve) => {
      finish = resolve;
    });
    steps.push('round ends');
  };
  before(t, ModuleRuntime, 'shutdown', () => steps.push('modules'));
  before(t, PostgresCatalog, 'close', () => steps.push('catalog'));
  const { app, rounds } = await withTimers(() => createServer(f.config));
  rounds.find(({ every }) => every === 60000).run();
  await eventually(() => steps.length > 0, 'the round runs');
  const closed = app.close();
  await new Promise((resolve) => setTimeout(resolve, 300));
  finish();
  await closed;
  assert.deepEqual(steps, ['round', 'round ends', 'modules', 'catalog']);
});

test('the parts of the API share one storage service, one set of pins and one staging place', async (t) => {
  const seen = { storage: new Set(), pins: new Set(), closed: [], staged: new Set() };
  const f = await setup(t);
  await f.app.close();
  for (const name of Object.getOwnPropertyNames(StorageService.prototype)) {
    const { value } = Object.getOwnPropertyDescriptor(StorageService.prototype, name);
    if (name !== 'constructor' && typeof value === 'function')
      before(t, StorageService, name, function () {
        seen.storage.add(this);
      });
  }
  before(t, PostgresContentPins, 'acquire', function () {
    seen.pins.add(this);
  });
  before(t, PostgresContentPins, 'close', function () {
    seen.closed.push(this);
  });
  for (const name of ['stage', 'prune'])
    before(t, FileRawStaging, name, function () {
      seen.staged.add(this);
    });
  const { app, rounds } = await withTimers(() => createServer(f.config));
  try {
    const live = { ...f, app };
    const artifact = await publish(live);
    const ask = async (url, options = {}) => {
      const response = await app.inject({
        url,
        ...options,
        headers: { ...f.headers, ...options.headers },
      });
      assert.ok(response.statusCode < 500, `${url}: ${response.body}`);
      return response;
    };
    assert.equal((await ask(`${base}/artifacts/${artifact.id}`)).statusCode, 200);
    assert.equal((await ask(`${base}/artifacts/${artifact.id}/content`)).statusCode, 200);
    assert.equal(seen.pins.size, 1, 'a download pins its content');
    // The inspection of a package reads the content through the catalogue.
    await ask(`${base}/artifacts/${artifact.id}/package`, { method: 'POST' });
    assert.equal(seen.pins.size, 1, 'and so does an inspection, with the same pins');
    const raw = { method: 'PUT', payload: 'raw', headers: { 'content-type': 'text/plain' } };
    assert.ok((await ask(`${base}/raw/a.txt`, raw)).statusCode < 300);
    assert.equal((await ask(`${base}/raw/a.txt`)).body, 'raw');
    await ask('/npm/releases/tool');
    await ask('/v2/releases/tool/tags/list');
    const payload = JSON.stringify({
      operation: 'download',
      objects: [{ oid: 'a'.repeat(64), size: 1 }],
    });
    const headers = { 'content-type': 'application/vnd.git-lfs+json' };
    await ask('/lfs/releases/objects/batch', { method: 'POST', headers, payload });
    assert.equal(seen.storage.size, 1, 'every part reads and writes through one service');
    rounds.find(({ every }) => every === 60000).run();
    await eventually(() => seen.staged.size > 0, 'maintenance prunes the staged files');
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(seen.staged.size, 1, 'maintenance looks where uploads are staged');
  } finally {
    await app.close();
  }
  const [pins] = seen.pins;
  assert.equal(seen.closed.filter((one) => one === pins).length, 1, 'closed with the process');
});

test('modules read the catalogue through the objects of the process, built once one asks', async (t) => {
  const f = await setup(t);
  await f.app.close();
  let host;
  const pinned = [];
  const closed = [];
  before(t, ModuleHostServices, 'for', function () {
    host = this;
  });
  before(t, PostgresContentPins, 'acquire', function () {
    pinned.push(this);
  });
  before(t, PostgresContentPins, 'close', function () {
    closed.push(this);
  });
  const app = await createServer(f.config);
  try {
    const { id, bytes } = await publish({ ...f, app });
    pinned.length = 0;
    const url = `${base}/artifacts/${id}/content`;
    const download = await app.inject({ url, headers: f.headers });
    assert.deepEqual(download.rawPayload, bytes);
    assert.equal(host.scoped, undefined, 'nothing is built before a module asks');
    const catalog = host.sources.catalog();
    assert.ok(catalog instanceof ScopedCatalog);
    assert.notEqual(host.sources.catalog(), catalog, 'the host keeps the one it built');
    // The database, the storage and the pins are those a client's download went through.
    const reader = { id: 'probe', repositories: ['releases'], permissions: ['read'] };
    const content = await catalog.content([reader], 'releases', id);
    const chunks = [];
    for await (const chunk of content.read()) chunks.push(chunk);
    await content.pin.release();
    assert.deepEqual(Buffer.concat(chunks), bytes);
    assert.equal(pinned.length, 2);
    assert.equal(pinned[0], pinned[1]);
    const stranger = { ...reader, repositories: ['elsewhere'] };
    assert.equal(await catalog.artifact([reader, stranger], 'releases', id), null);
  } finally {
    await app.close();
  }
  assert.equal(closed.filter((pins) => pins === pinned[0]).length, 1, 'closed with the process');
});

test('a stop and a failed start close the same things in the same order', async (t) => {
  const f = await setup(t);
  await f.app.close();
  const steps = [];
  let pins = 0;
  before(t, PostgresCatalog, 'claimStorage', () => {
    pins = 0;
    steps.push('owns the storage');
  });
  before(t, ModuleRuntime, 'shutdown', () => steps.push('modules'));
  before(t, ModuleHostServices, 'close', () => steps.push('services of modules'));
  before(t, PostgresContentPins, 'close', () => steps.push(`pins ${String(++pins)}`));
  before(t, PostgresCatalog, 'close', () => steps.push('catalog'));
  const order = ['modules', 'services of modules', 'pins 1', 'pins 2', 'catalog'];
  const { app } = await assembled(() => createServer(f.config));
  assert.deepEqual(steps.splice(0), ['owns the storage']);
  await app.close();
  assert.deepEqual(steps.splice(0), order);
  // One route of every part that is registered at the root, and the last of all.
  for (const refuse of [
    '/api/v1/repositories/:repository/artifacts/:id/links',
    '/api/v1/repositories/:repository/storage/policy',
    '/api/v1/repositories/:repository/packages/resolve',
    '/console/',
  ])
    await t.test(`a failure at ${refuse}`, async () => {
      await assert.rejects(
        assembled(() => createServer(f.config), { refuse }),
        /Controlled failure at/,
      );
      assert.deepEqual(steps.splice(0), ['owns the storage', ...order]);
    });
  // Nothing is left behind: the next start owns the storage again.
  await f.restart();
  assert.equal((await f.app.inject({ url: '/health/ready', headers: f.headers })).statusCode, 200);
});

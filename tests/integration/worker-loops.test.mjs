// How the production worker starts its loops, outlives the failure of one and stops, and what it
// gives its modules to read the catalogue with. The process is the real one; a probe loaded
// before it notes the order of its steps and, on request, breaks a loop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { PostgresWebhookState } from '@proanima/arkvory-infrastructure';
import { removeTestDirectory } from '../helpers.mjs';
import { publish } from './mirror-fixture.mjs';
import { setup } from './fixture.mjs';

/**
 * Writes the noted steps and what modules get to a file when the process exits. Input on stdin
 * asks it to stop as a service manager does: Windows has no signal another process could send.
 */
const probe = (file, broken) => `
  import { writeFileSync } from 'node:fs';
  import { TreeIndexer } from ${JSON.stringify(import.meta.resolve('@proanima/arkvory-application'))};
  import {
    DiagnosticLogger, ModuleHostServices, ModuleRuntime, PostgresCatalog, PostgresContentPins,
    PostgresEventLog, PostgresMirrorState, PostgresWebhookState,
  } from ${JSON.stringify(import.meta.resolve('@proanima/arkvory-infrastructure'))};
  const steps = [];
  let modules;
  const before = (type, name, note) => {
    const original = type.prototype[name];
    type.prototype[name] = function (...values) {
      note.apply(this, values);
      return original.apply(this, values);
    };
  };
  const first = (type, name, step) => {
    before(type, name, () => {
      if (!steps.includes(step)) steps.push(step);
    });
  };
  first(PostgresMirrorState, 'markDetached', 'mirrors begin');
  first(PostgresWebhookState, 'prune', 'webhooks begin');
  first(PostgresEventLog, 'sequence', 'events begin');
  // The moves between storages first take a session for their lock.
  before(PostgresCatalog, 'claimStorage', function () {
    const { sessions } = this;
    const { connect } = sessions;
    sessions.connect = (...values) => {
      if (steps.includes('worker.started') && !steps.includes('moves begin'))
        steps.push('moves begin');
      return connect.apply(sessions, values);
    };
  });
  before(ModuleRuntime, 'shutdown', () => steps.push('modules close'));
  before(PostgresCatalog, 'close', () => steps.push('catalog closes'));
  before(ModuleHostServices, 'for', function () {
    modules ??= { sources: this.sources };
  });
  // The pins of the process itself are those the catalogue for modules was built with.
  before(PostgresContentPins, 'close', function () {
    if (!modules) return;
    modules.scoped ??= modules.sources.catalog();
    if (this === modules.scoped.pins) steps.push('pins close');
  });
  const broken = ${broken};
  if (broken) TreeIndexer.prototype.pass = () => Promise.reject(new Error('no pass'));
  first(TreeIndexer, 'pass', 'indexing begins');
  // A loop reports what it meets itself; it ends early only when even the report fails.
  before(DiagnosticLogger, 'write', ({ code, level, component }) => {
    if (broken && code === 'mirror.started') throw new TypeError('mirror loop');
    if (broken && code === 'tree.pass_failed' && level === 'warning')
      throw new RangeError('tree loop');
    if (component === 'worker' || /[.](started|stopped)$/.test(code)) steps.push(code);
  });
  process.stdin.once('data', () => {
    process.stdin.destroy();
    process.emit('SIGTERM', 'SIGTERM');
  });
  process.on('exit', () => {
    const { sources, scoped } = modules;
    const { catalog, blobs } = scoped.storage;
    writeFileSync(${JSON.stringify(file)}, JSON.stringify({
      steps,
      modules: {
        type: scoped.constructor.name,
        builtWhenAsked: sources.catalog() !== scoped,
        catalog: catalog.constructor.name,
        sameCatalog: catalog.sessions === sources.dataPool,
        sameBlobs: blobs === sources.storage.backends,
      },
    }));
  });`;

async function receiver(t) {
  const requests = [];
  const server = createServer((request, response) => {
    request.resume().on('end', () => {
      requests.push(request.url);
      response.writeHead(204).end();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { requests, url: `http://127.0.0.1:${server.address().port}/hook` };
}

/** The worker of the fixture's installation with one mirror, whose source is away, and `hook`. */
async function worker(t, f, hook, broken = false) {
  const directory = await mkdtemp(join(tmpdir(), 'arkvory-worker-loops-'));
  let child;
  let ended;
  t.after(async () => {
    if (ended && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await ended;
    }
    await removeTestDirectory(directory);
  });
  const write = async (name, content) => {
    const file = join(directory, name);
    await writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
    return file;
  };
  const report = join(directory, 'report.json');
  const mirror = {
    repository: 'copies',
    upstream: 'http://127.0.0.1:9',
    sourceRepository: 'releases',
    tokenFile: await write('source.key', 'a-key-of-the-source-that-is-away'),
  };
  const webhook = {
    id: 'ci',
    repository: 'releases',
    url: hook.url,
    secretFile: await write('hook.secret', 'worker-loops-signing-secret-01'),
  };
  const keys = f.config.keys.map((key) => ({ ...key.principal, sha256: key.sha256 }));
  const preload = `--import=data:text/javascript,${encodeURIComponent(probe(report, broken))}`;
  child = spawn(process.execPath, [preload, 'apps/worker/dist/main.js'], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ARKVORY_DATABASE_URL: f.config.databaseUrl,
      ARKVORY_DATA_DIR: f.directory,
      ARKVORY_KEYS_FILE: await write('keys.json', keys),
      ARKVORY_MIRRORS_FILE: await write('mirrors.json', { mirrors: [mirror] }),
      ARKVORY_WEBHOOKS_FILE: await write('webhooks.json', { webhooks: [webhook] }),
    },
  });
  ended = once(child, 'exit');
  const handle = { child, output: '' };
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => (handle.output += chunk));
  handle.records = () =>
    handle.output
      .split('\n')
      .filter((line) => line.startsWith('{') && line.endsWith('}'))
      .map((line) => JSON.parse(line));
  handle.stop = async () => {
    child.stdin.write('stop');
    const [code] = await ended;
    return { code, ...JSON.parse(await readFile(report, 'utf8')) };
  };
  return handle;
}

async function until(condition, what, running) {
  const deadline = performance.now() + 60_000;
  while (!(await condition())) {
    if (running.child.exitCode !== null) throw new Error(`The worker ended\n${running.output}`);
    if (performance.now() > deadline)
      throw new Error(`Timed out waiting for ${what}\n${running.output.slice(-4000)}`);
    await delay(50);
  }
}

test('the loops begin once the worker has started, and end before anything they use is closed', async (t) => {
  const f = await setup(t);
  const running = await worker(t, f, await receiver(t));
  const logged = (code) => running.records().some((record) => record.code === code);
  await until(
    () => ['mirror.started', 'webhook.started', 'mirror.step_failed'].every(logged),
    'the loops',
    running,
  );
  const { code, steps, modules } = await running.stop();
  assert.equal(code, 0, running.output);
  const begin = steps.indexOf('worker.started');
  const calls = steps.filter((step) => step.endsWith(' begin') || step.endsWith(' begins'));
  assert.deepEqual(calls, [
    'mirrors begin',
    'webhooks begin',
    'moves begin',
    'indexing begins',
    'events begin',
  ]);
  assert.ok(begin !== -1 && begin < steps.indexOf(calls[0]), steps.join(', '));

  const end = steps.slice(steps.indexOf('worker.stopping'));
  assert.deepEqual(end.slice(1, 3).sort(), ['mirror.stopped', 'webhook.stopped']);
  assert.deepEqual(end.slice(3), [
    'modules close',
    'pins close',
    'catalog closes',
    'worker.stopped',
  ]);
  const [stopping] = running.records().filter((record) => record.code === 'worker.stopping');
  assert.equal(stopping.signal, 'SIGTERM');
  assert.deepEqual(modules, {
    type: 'ScopedCatalog',
    builtWhenAsked: true,
    catalog: 'PostgresCatalog',
    sameCatalog: true,
    sameBlobs: true,
  });
});

test('a mirror loop and an indexing loop that fail are reported, and the worker works on', async (t) => {
  const f = await setup(t);
  const hook = await receiver(t);
  const running = await worker(t, f, hook, true);
  const failures = () => running.records().filter((record) => record.level === 'error');
  await until(() => failures().length === 2, 'both failures', running);
  const common = ({ component, code, errorCode, errorName }) => [
    component,
    code,
    errorCode,
    errorName,
  ];
  assert.deepEqual(failures().map(common).sort(), [
    ['mirror', 'mirror.step_failed', 'mirror_failed', 'TypeError'],
    ['tree', 'tree.pass_failed', 'internal', 'RangeError'],
  ]);

  // The subscription starts at the head of the feed: what is published after that is delivered.
  const states = new PostgresWebhookState(f.catalog.pool);
  await until(async () => (await states.load('ci')) !== null, 'the subscription', running);
  await publish(f, Buffer.from('after the failures'));
  await until(() => hook.requests.length === 1, 'the delivery', running);
  const { code, steps } = await running.stop();
  assert.equal(code, 0, running.output);
  assert.equal(failures().length, 2, 'the failures are not repeated at the stop');
  assert.deepEqual(steps.slice(-4), [
    'modules close',
    'pins close',
    'catalog closes',
    'worker.stopped',
  ]);
});

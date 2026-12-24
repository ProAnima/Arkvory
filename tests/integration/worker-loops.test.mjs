// How the production worker starts its loops, outlives the failure of one and waits for each at
// the stop, and what it gives its modules to read the catalogue with. The process is the real
// one; a probe loaded before it notes the order of its steps and, on request, breaks two loops
// or lets one end last.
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

/** Every loop beside the jobs, in the order of the start: its file, its function and a name. */
const loops = {
  'mirror-loop.js': ['runMirrors', 'mirrors'],
  'webhook-loop.js': ['runWebhooks', 'webhooks'],
  'rehome-loop.js': ['runRehome', 'moves'],
  'tree-loop.js': ['runTreeIndexing', 'indexing'],
  'event-loop.js': ['runEventSequencer', 'events'],
  'license-loop.js': ['runLicences', 'licences'],
};

/**
 * Writes the noted steps and what modules get to a file when the process exits. Input on stdin
 * asks it to stop as a service manager does: Windows has no signal another process could send.
 */
const probe = (file, { broken = false, last = null }) => `
  import { writeFileSync } from 'node:fs';
  import { registerHooks } from 'node:module';
  import { setImmediate as turn } from 'node:timers/promises';
  import { TreeIndexer } from ${JSON.stringify(import.meta.resolve('@proanima/arkvory-application'))};
  import {
    DiagnosticLogger, ModuleHostServices, ModuleRuntime, PostgresCatalog, PostgresContentPins,
    PostgresEventLog, PostgresJobs, PostgresMirrorState, PostgresWebhookState,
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
  // Whoever imports a loop gets it through here. The loop named by \`last\` has done its work like
  // the others, but its promise stays open until all of them are through and one more turn has
  // passed: a worker that does not wait for it closes what it used within that turn.
  const working = new Set();
  globalThis.throughProbe = async (name, work) => {
    working.add(name);
    try {
      return await work;
    } finally {
      working.delete(name);
      if (name === ${JSON.stringify(last)}) {
        while (working.size > 0) await turn();
        await turn();
        steps.push(name + ' end');
      }
    }
  };
  const loops = ${JSON.stringify(loops)};
  const mark = '?through-probe';
  registerHooks({
    resolve(specifier, context, next) {
      const found = next(specifier, context);
      const isLoop = specifier.startsWith('./') && specifier.slice(2) in loops;
      return isLoop && !context.parentURL.endsWith(mark)
        ? { ...found, url: found.url + mark }
        : found;
    },
    load(url, context, next) {
      if (!url.endsWith(mark)) return next(url, context);
      const file = url.slice(url.lastIndexOf('/') + 1, -mark.length);
      const [run, name] = loops[file];
      const source =
        'import { ' + run + ' as run } from "./' + file + '"; export * from "./' + file + '";' +
        'export const ' + run + ' = (options) => throughProbe("' + name + '", run(options));';
      return { format: 'module', shortCircuit: true, source };
    },
  });
  // The stop comes while the worker sleeps between two looks for a job, so the jobs end at once
  // and only the loops are left to wait for.
  let asked = false;
  const { take } = PostgresJobs.prototype;
  PostgresJobs.prototype.take = async function (...values) {
    const job = await take.apply(this, values);
    if (asked) setImmediate(() => process.emit('SIGTERM', 'SIGTERM'));
    return job;
  };
  process.stdin.once('data', () => {
    process.stdin.destroy();
    asked = true;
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
async function worker(t, f, hook, faults = {}) {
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
  const preload = `--import=data:text/javascript,${encodeURIComponent(probe(report, faults))}`;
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

const logged = (running) => (code) => running.records().some((record) => record.code === code);
const closing = ['modules close', 'pins close', 'catalog closes', 'worker.stopped'];

test('the loops begin in their order once the worker has started, and modules get its catalogue', async (t) => {
  const f = await setup(t);
  const running = await worker(t, f, await receiver(t));
  await until(
    () => ['mirror.started', 'webhook.started', 'mirror.step_failed'].every(logged(running)),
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
  assert.deepEqual(end.slice(3), closing);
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

test('whichever loop ends last, the worker closes nothing before it', async (t) => {
  const f = await setup(t);
  const hook = await receiver(t);
  // One after another: only one worker at a time holds the lock of the database.
  for (const [, last] of Object.values(loops)) {
    const running = await worker(t, f, hook, { last });
    await until(
      () => ['mirror.started', 'webhook.started'].every(logged(running)),
      'the loops',
      running,
    );
    const { code, steps } = await running.stop();
    assert.equal(code, 0, running.output);
    assert.deepEqual(steps.slice(-5), [`${last} end`, ...closing], steps.join(', '));
  }
});

test('a mirror loop and an indexing loop that fail are reported, and the worker works on', async (t) => {
  const f = await setup(t);
  const hook = await receiver(t);
  const running = await worker(t, f, hook, { broken: true });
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
  assert.deepEqual(steps.slice(-4), closing);
});

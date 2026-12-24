// The order in which the worker reads its settings, and what they decide before it takes its lock.
// The real process runs; no database answers it, so whatever is refused with a reason of its own
// was refused before the first connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rootCertificates } from 'node:tls';
import { pathToFileURL } from 'node:url';
import { removeTestDirectory } from './helpers.mjs';

// Port 9 (discard) is closed on test hosts: the connection is refused without a server.
const databaseUrl = 'postgresql://arkvory@127.0.0.1:9/arkvory';
const pg = pathToFileURL(createRequire(import.meta.url).resolve('pg')).href;

/**
 * Loaded before the worker: prints a line for every settings file it reads, for every look at
 * the certificate authorities of the process and their change, and for the size of every pool.
 */
const probe = `
  import { writeSync } from 'node:fs';
  import files from 'node:fs/promises';
  import { syncBuiltinESMExports } from 'node:module';
  import { basename } from 'node:path';
  import tls from 'node:tls';
  import pg from ${JSON.stringify(pg)};
  const print = (step) => writeSync(1, JSON.stringify({ step }) + '\\n');
  const { readFile } = files;
  files.readFile = (path, ...rest) => {
    if (/(mirror|webhook)/.test(basename(String(path)))) print('read ' + basename(String(path)));
    return readFile(path, ...rest);
  };
  for (const name of ['getCACertificates', 'setDefaultCACertificates']) {
    const original = tls[name];
    tls[name] = (...values) => {
      print(name);
      return original(...values);
    };
  }
  syncBuiltinESMExports();
  pg.Pool = class extends pg.Pool {
    constructor(options) {
      super(options);
      print('pool of ' + options.max);
    }
  };`;

/** Runs the worker until it refuses to start: its exit code, the reason and the printed steps. */
function start(env) {
  const preload = `--import=data:text/javascript,${encodeURIComponent(probe)}`;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [preload, 'apps/worker/dist/main.js'], {
      windowsHide: true,
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`The start did not fail within 30 s\n${output}`));
    }, 30_000);
    child.once('close', (code) => {
      clearTimeout(timer);
      const records = output
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .map((line) => JSON.parse(line));
      const failure = records.find((record) => record.code === 'worker.unavailable');
      const steps = records.flatMap((record) => record.step ?? []);
      resolve({ code, reason: failure?.reason, steps, output });
    });
  });
}

const mirror = (root, number) => ({
  repository: `copy-${number}`,
  upstream: 'http://127.0.0.1:9',
  sourceRepository: `source-${number}`,
  tokenFile: join(root, 'source.key'),
});

/** The files of a worker with `mirrors` mirrors, a subscription and an authority for each. */
async function installation(t, mirrors) {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-worker-startup-'));
  t.after(() => removeTestDirectory(root));
  const write = async (name, content) => {
    const file = join(root, name);
    await writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
    return file;
  };
  const subscription = {
    id: 'ci',
    repository: 'releases',
    url: 'http://127.0.0.1:9/hook',
    secretFile: join(root, 'hook.secret'),
  };
  return {
    write,
    base: {
      ARKVORY_DATABASE_URL: databaseUrl,
      ARKVORY_DATA_DIR: root,
      ARKVORY_KEYS_FILE: await write('keys.json', []),
    },
    registry: {
      ARKVORY_MIRRORS_FILE: await write('mirrors.json', {
        mirrors: Array.from({ length: mirrors }, (_, number) => mirror(root, number)),
      }),
      ARKVORY_MIRRORS_CA_FILE: await write('mirror-ca.pem', rootCertificates[0]),
      ARKVORY_WEBHOOKS_FILE: await write('webhooks.json', { webhooks: [subscription] }),
      ARKVORY_WEBHOOKS_CA_FILE: await write('webhook-ca.pem', rootCertificates[1]),
    },
  };
}

test('invalid settings are refused one after another, all before the database is asked', async (t) => {
  const { base, registry, write } = await installation(t, 1);
  const broken = await write('broken.json', '[]');
  // In the order of the start: the setting, a value it refuses, the reason, a value it takes.
  const ladder = [
    ['ARKVORY_KEYS_FILE', '', 'ARKVORY_KEYS_FILE is required', base.ARKVORY_KEYS_FILE],
    ['ARKVORY_MIRRORS_FILE', broken, 'Invalid ARKVORY_MIRRORS_FILE: document'],
    ['ARKVORY_MIRRORS_CA_FILE', broken, 'ARKVORY_MIRRORS_CA_FILE holds no certificates'],
    ['ARKVORY_WEBHOOKS_FILE', broken, 'Invalid ARKVORY_WEBHOOKS_FILE: document'],
    ['ARKVORY_WEBHOOKS_ALLOW_PRIVATE', 'any', 'Invalid ARKVORY_WEBHOOKS_ALLOW_PRIVATE', ''],
    ['ARKVORY_WEBHOOKS_CA_FILE', broken, 'ARKVORY_WEBHOOKS_CA_FILE holds no certificates'],
    ['ARKVORY_LICENSE_DIR', 'licences', 'ARKVORY_LICENSE_DIR must be absolute', ''],
    [
      'ARKVORY_EVENTS_RETENTION_HOURS',
      '0',
      'Invalid ARKVORY_EVENTS_RETENTION_HOURS: whole hours from 1 to 8760',
      '1',
    ],
    ['ARKVORY_REHOME_BYTES_PER_SECOND', '-1', 'Invalid ARKVORY_REHOME_BYTES_PER_SECOND', ''],
    ['ARKVORY_MODULES_FILE', 'modules', 'ARKVORY_MODULES_FILE must be an absolute path', ''],
    ['ARKVORY_CAPACITY_BYTES', '0', 'Invalid ARKVORY_CAPACITY_BYTES', ''],
  ];
  const results = await Promise.all(
    [...ladder, null].map((_, repaired) =>
      start({
        ...base,
        ...Object.fromEntries(
          ladder.map(([name, refused, , taken], step) => [
            name,
            step < repaired ? (taken ?? registry[name]) : refused,
          ]),
        ),
      }),
    ),
  );
  assert.deepEqual(
    results.map(({ code, reason }) => [code, reason]),
    [...ladder.map(([, , reason]) => reason), 'dependency unavailable'].map((reason) => [
      1,
      reason,
    ]),
    results.map(({ output }) => output).join('\n'),
  );
  for (const { steps } of results.slice(0, -1))
    assert.ok(!steps.some((step) => step.startsWith('pool')), 'no pool is opened');
});

test('receivers get the authorities from before the mirror ones are trusted', async (t) => {
  const { base, registry } = await installation(t, 1);
  const { steps, reason, output } = await start({ ...base, ...registry });
  assert.equal(reason, 'dependency unavailable', output);
  assert.deepEqual(
    steps.filter((step) => !step.startsWith('pool')),
    [
      'read mirrors.json',
      // What the receivers are given. A look after the change would hold the mirror authority.
      'getCACertificates',
      'read mirror-ca.pem',
      'getCACertificates',
      'setDefaultCACertificates',
      'read webhooks.json',
      'read webhook-ca.pem',
    ],
    output,
  );
});

test('mirrors decide about the capacity limit and the connections for writing', async (t) => {
  const locks = async (mirrors, capacity) => {
    const { base, registry } = await installation(t, mirrors);
    const { steps, reason } = await start({
      ...base,
      ...registry,
      ARKVORY_CAPACITY_BYTES: capacity,
    });
    return [reason, steps.filter((step) => step.startsWith('pool')).at(-1)];
  };
  const unavailable = 'dependency unavailable';
  assert.deepEqual(
    await Promise.all([locks(0, 'any'), locks(1, 'any'), locks(3, '1'), locks(17, '1')]),
    [
      // Without mirrors the worker creates no uploads, so it does not even look at the limit.
      [unavailable, 'pool of 2'],
      ['Invalid ARKVORY_CAPACITY_BYTES', undefined],
      [unavailable, 'pool of 5'],
      [unavailable, 'pool of 18'],
    ],
  );
});

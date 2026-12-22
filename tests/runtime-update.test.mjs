import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import {
  managedRuntime,
  nodeVersion,
  parseRuntimePins,
  runtimeArchive,
  runtimePlatform,
  UnmanagedRuntime,
} from '../apps/deploy/dist/node-runtime.js';
import { RuntimeFiles, openWorkspace } from '../apps/deploy/dist/runtime-files.js';
import {
  discardReplacedRuntime,
  pinnedSource,
  recoverRuntime,
  switchRuntime,
} from '../apps/deploy/dist/runtime-update.js';
import { DeploymentCommandTimeout } from '../apps/deploy/dist/process.js';
import { dependencies } from '../scripts/native-dependencies.mjs';
import { removeTestDirectory } from './helpers.mjs';

const windows = process.platform === 'win32';
const suffix = windows ? '.exe' : '';
const release = {
  format: 1,
  version: '1.0.0',
  commit: 'a'.repeat(40),
  schema: 15,
  archiveSha256: 'a'.repeat(64),
  setupSha256: 'b'.repeat(64),
};
const state = {
  format: 1,
  mode: windows ? 'windows' : 'systemd',
  engine: 'docker',
  automatic: false,
  pin: null,
  current: release,
};
/** The fixtures are text files that hold their version; the real probe is tested separately. */
const probe = async (path) => {
  const text = await readFile(path, 'utf8');
  if (!/^\d+\.\d+\.\d+$/.test(text)) throw Error('cannot run');
  return text;
};
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** With links and short names resolved, as the product resolves the root. */
async function temporary(t, beforeRemoval = async () => {}) {
  const created = await mkdtemp(join(tmpdir(), 'arkvory-runtime-'));
  t.after(async () => {
    await beforeRemoval();
    await removeTestDirectory(created);
  });
  return realpath(created);
}

async function installation(t, installed = '24.21.0') {
  const root = await temporary(t);
  await mkdir(join(root, 'runtime'));
  const executable = join(root, 'runtime', `node${suffix}`);
  await writeFile(executable, installed);
  const events = [];
  let failures = [];
  const step = (name) => async () => {
    events.push(name);
    const index = failures.findIndex((failure) => failure.step === name);
    if (index !== -1) throw failures.splice(index, 1)[0].error;
  };
  const journal = async () => JSON.parse(await readFile(join(root, 'journal.json'), 'utf8'));
  return {
    root,
    executable,
    events,
    /** The events of services stopped and brought up again on this Node.js. */
    restarted: (version) => [
      'stop',
      `support on ${version}`,
      'support',
      `start on ${version}`,
      'start',
      'healthy',
    ],
    journal,
    /** The next calls of these steps fail, one failure per entry. */
    fail: (...steps) => {
      failures = steps.map((item) =>
        typeof item === 'string' ? { step: item, error: Error(`${item} failed`) } : item,
      );
    },
    version: () => readFile(executable, 'utf8'),
    leftovers: () => readdir(join(root, 'runtime')),
    target: {
      root,
      executable,
      state,
      probe,
      services: {
        stop: step('stop'),
        restartSupport: async () => {
          events.push(`support on ${await readFile(executable, 'utf8')}`);
          await step('support')();
        },
        start: async () => {
          events.push(`start on ${await readFile(executable, 'utf8')}`);
          await step('start')();
        },
        healthy: step('healthy'),
        confirmBackup: step('backup'),
      },
    },
    source: async (version) => {
      const path = join(root, `shipped-${version}`);
      await writeFile(path, version);
      return { version, executable: () => Promise.resolve(path) };
    },
  };
}

test('every place that pins Node.js names the version and the hashes of the release file', async () => {
  const pins = parseRuntimePins(JSON.parse(await readFile('deploy/node-runtime.json', 'utf8')));
  const [bash, powershell, nvmrc] = await Promise.all(
    ['deploy/install.sh', 'deploy/install.ps1', '.nvmrc'].map((path) => readFile(path, 'utf8')),
  );
  assert.equal(nvmrc.trim(), pins.version);
  for (const [platform, name] of [
    ['win-x64', 'nodeWindows'],
    ['linux-x64', 'nodeLinux'],
  ]) {
    const { url, sha256: hash } = runtimeArchive(pins, platform);
    assert.deepEqual(dependencies[name], [url, hash], name);
  }
  assert.ok(bash.includes(`arch=x64; checksum=${pins.sha256['linux-x64']} `));
  assert.ok(bash.includes(`arch=arm64; checksum=${pins.sha256['linux-arm64']} `));
  assert.ok(powershell.includes(`-ne '${pins.sha256['win-x64'].toUpperCase()}'`));
  for (const script of [bash, powershell])
    assert.deepEqual(
      new Set(
        [...script.matchAll(/node-v(\d+\.\d+\.\d+)|dist\/v(\d+\.\d+\.\d+)/g)].map(
          (match) => match[1] ?? match[2],
        ),
      ),
      new Set([pins.version]),
    );
});

test('pins are validated and archives come only from nodejs.org over HTTPS', () => {
  const hash = 'c'.repeat(64);
  const value = {
    format: 1,
    version: '24.9.0',
    sha256: { 'linux-x64': hash, 'linux-arm64': hash, 'win-x64': hash },
  };
  const pins = parseRuntimePins(value);
  assert.deepEqual(runtimeArchive(pins, 'linux-arm64'), {
    url: 'https://nodejs.org/dist/v24.9.0/node-v24.9.0-linux-arm64.tar.xz',
    sha256: hash,
    zip: false,
    member: 'node-v24.9.0-linux-arm64/bin/node',
  });
  assert.equal(runtimeArchive(pins, 'win-x64').member, 'node-v24.9.0-win-x64/node.exe');
  for (const broken of [
    { ...value, format: 2 },
    { ...value, version: '24.9.0/../..' },
    { ...value, sha256: { ...value.sha256, 'win-x64': 'short' } },
    { ...value, sha256: { 'linux-x64': hash } },
  ])
    assert.throws(() => parseRuntimePins(broken));
  assert.equal(runtimePlatform('win32', 'x64'), 'win-x64');
  assert.throws(() => runtimePlatform('darwin', 'arm64'), /no Node\.js for darwin-arm64/);
});

test('a newer Node.js is prepared before the stop and committed after readiness', async (t) => {
  const fake = await installation(t);
  const phases = [];
  const { services } = fake.target;
  const { stop } = services;
  services.stop = async () => {
    // Before anything stops the new file is ready and the old one has its second name.
    phases.push((await fake.journal()).phase);
    assert.equal(await fake.version(), '24.21.0');
    assert.deepEqual((await readdir(join(fake.root, 'runtime/update'))).sort(), [
      `next${suffix}`,
      `previous-24.21.0${suffix}`,
    ]);
    await stop();
  };
  assert.equal(await switchRuntime(fake.target, await fake.source('24.22.3')), true);
  assert.deepEqual(phases, ['prepared']);
  assert.deepEqual(fake.events, [...fake.restarted('24.22.3'), 'backup']);
  assert.equal(await fake.version(), '24.22.3');
  assert.deepEqual(await fake.journal(), {
    phase: 'committed',
    previous: release,
    next: release,
    runtime: { path: `runtime/node${suffix}`, before: '24.21.0', after: '24.22.3' },
  });
  assert.deepEqual(await fake.leftovers(), [`node${suffix}`], 'nothing of the switch stays');
});

test('the same or an older Node.js, or another major version, changes nothing', async (t) => {
  const fake = await installation(t, '24.22.3');
  assert.equal(await switchRuntime(fake.target, await fake.source('24.22.3')), false);
  assert.equal(await switchRuntime(fake.target, await fake.source('24.21.0')), false);
  await assert.rejects(
    switchRuntime(fake.target, await fake.source('26.1.0')),
    /another major version/,
  );
  assert.deepEqual(fake.events, []);
  assert.equal(await fake.version(), '24.22.3');
  await assert.rejects(fake.journal(), /ENOENT/);
});

test('a Node.js that does not run here is refused before anything stops', async (t) => {
  const fake = await installation(t);
  const broken = join(fake.root, 'broken');
  await writeFile(broken, 'built for another system');
  await assert.rejects(
    switchRuntime(fake.target, { version: '24.22.3', executable: async () => broken }),
    /cannot run/,
  );
  // An executable of another version than announced is refused as well.
  await assert.rejects(
    switchRuntime(fake.target, {
      version: '24.22.4',
      executable: (await fake.source('24.22.3')).executable,
    }),
    /expected 24\.22\.4/,
  );
  assert.deepEqual(fake.events, []);
  assert.equal(await fake.version(), '24.21.0');
  assert.deepEqual(await fake.leftovers(), [`node${suffix}`]);
});

test('services that do not start on the new Node.js return to the previous one', async (t) => {
  for (const step of ['stop', 'support', 'start', 'healthy']) {
    const fake = await installation(t);
    fake.fail(step);
    await assert.rejects(
      switchRuntime(fake.target, await fake.source('24.22.3')),
      /Node\.js update failed; previous Node\.js restored/,
      step,
    );
    assert.equal(await fake.version(), '24.21.0', step);
    assert.deepEqual(fake.events.slice(-6), fake.restarted('24.21.0'), step);
    assert.equal((await fake.journal()).phase, 'rolled-back', step);
    assert.deepEqual(await fake.leftovers(), [`node${suffix}`], step);
    // A repeated installer run starts over from a settled journal.
    assert.equal(await switchRuntime(fake.target, await fake.source('24.22.3')), true, step);
  }
});

test('a failed rollback keeps the previous Node.js, blocks further work and recover finishes it', async (t) => {
  const fake = await installation(t);
  fake.fail('start', 'start');
  await assert.rejects(
    switchRuntime(fake.target, await fake.source('24.22.3')),
    /Node\.js update and rollback failed/,
  );
  assert.equal((await fake.journal()).phase, 'recovery-required');
  await assert.rejects(discardReplacedRuntime(fake.root), /Interrupted deployment/);
  await assert.rejects(
    switchRuntime(fake.target, await fake.source('24.22.3')),
    /Interrupted deployment/,
  );
  fake.events.length = 0;
  await recoverRuntime(fake.root, state, await fake.journal(), fake.target.services, probe);
  assert.deepEqual(fake.events, [...fake.restarted('24.21.0'), 'backup']);
  assert.equal((await fake.journal()).phase, 'recovered');
  await discardReplacedRuntime(fake.root);
  assert.deepEqual(await fake.leftovers(), [`node${suffix}`]);
});

test('an unconfirmed stop is not raced with a rollback', async (t) => {
  const fake = await installation(t);
  fake.fail({ step: 'stop', error: new DeploymentCommandTimeout(false) });
  await assert.rejects(
    switchRuntime(fake.target, await fake.source('24.22.3')),
    /termination unconfirmed/,
  );
  assert.deepEqual(fake.events, ['stop']);
  assert.equal((await fake.journal()).phase, 'recovery-required');
  assert.ok((await fake.leftovers()).includes('update'), 'the way back stays');
});

test('recover returns the previous Node.js from every point of an interrupted switch', async (t) => {
  for (const reached of ['prepared', 'activated', 'restored']) {
    const fake = await installation(t);
    const versions = { before: '24.21.0', after: '24.22.3' };
    const files = new RuntimeFiles(
      await openWorkspace(fake.root),
      fake.executable,
      versions,
      probe,
    );
    await files.prepare(await (await fake.source('24.22.3')).executable(''));
    if (reached !== 'prepared') await files.activate();
    if (reached === 'restored') await files.restore();
    const journal = {
      phase: 'stopped',
      previous: release,
      next: release,
      runtime: { path: `runtime/node${suffix}`, ...versions },
    };
    await recoverRuntime(fake.root, state, journal, fake.target.services, probe);
    assert.equal(await fake.version(), '24.21.0', reached);
    assert.equal((await fake.journal()).phase, 'recovered', reached);
  }
  const fake = await installation(t, '24.22.3');
  const lost = { path: `runtime/node${suffix}`, before: '24.21.0', after: '24.22.3' };
  await assert.rejects(
    recoverRuntime(fake.root, state, { runtime: lost }, fake.target.services, probe),
    /expected 24\.21\.0/,
    'a lost previous executable is reported, never taken for a success',
  );
  await assert.rejects(
    recoverRuntime(
      fake.root,
      state,
      { runtime: { ...lost, path: '../elsewhere' } },
      fake.target.services,
      probe,
    ),
    /inside installation/,
  );
});

/** An archive of the shape nodejs.org publishes for this system, with a member to ignore. */
async function archiveOf(directory, version) {
  const name = `node-v${version}-${windows ? 'win-x64' : 'linux-x64'}`;
  const member = windows ? `${name}/node.exe` : `${name}/bin/node`;
  const path = join(directory, 'node-archive');
  if (windows) {
    const zip = new ZipFile();
    zip.addBuffer(Buffer.from(version), member);
    zip.addBuffer(Buffer.from('unused'), `${name}/npm.cmd`);
    zip.end();
    await pipeline(zip.outputStream, createWriteStream(path));
  } else {
    const tree = join(directory, 'tree');
    await mkdir(join(tree, name, 'bin'), { recursive: true });
    await writeFile(join(tree, member), version);
    await writeFile(join(tree, name, 'README.md'), 'unused');
    execFileSync('tar', ['-cJf', path, '-C', tree, name]);
  }
  const hash = sha256(await readFile(path));
  return {
    path,
    pinned: { url: `https://nodejs.org/dist/${name}`, sha256: hash, zip: windows, member },
  };
}

test('an archive brought by the operator is used only with the pinned SHA-256', async (t) => {
  const fake = await installation(t);
  const { path, pinned } = await archiveOf(fake.root, '24.22.3');
  const workspace = await openWorkspace(fake.root);
  const taken = await pinnedSource('24.22.3', pinned, path).executable(workspace);
  assert.equal(await readFile(taken, 'utf8'), '24.22.3');
  assert.deepEqual(await readdir(workspace), ['unpacked'], 'the copy of the archive is removed');
  assert.deepEqual(await readdir(join(dirname(taken))), [...(windows ? ['node.exe'] : ['node'])]);
  assert.equal(await switchRuntime(fake.target, pinnedSource('24.22.3', pinned, path)), true);

  const other = await installation(t);
  await assert.rejects(
    switchRuntime(
      other.target,
      pinnedSource('24.22.3', { ...pinned, sha256: 'd'.repeat(64) }, path),
    ),
    /not the file this release pins/,
  );
  await assert.rejects(
    switchRuntime(other.target, pinnedSource('24.22.3', pinned, fake.root)),
    /regular file/,
  );
  assert.deepEqual(other.events, [], 'services keep running');
  assert.equal(await other.version(), '24.21.0');
  assert.deepEqual(await other.leftovers(), [`node${suffix}`]);
});

test('a download that fails or was replaced stops nothing and names the offline way', async (t) => {
  const fake = await installation(t);
  const { pinned } = await archiveOf(fake.root, '24.22.3');
  const requested = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requested.push(String(url));
    assert.equal(options.headers.Authorization, undefined);
    return new Response('not the archive');
  });
  await assert.rejects(
    switchRuntime(fake.target, pinnedSource('24.22.3', pinned)),
    /checksum mismatch.*--archive/,
  );
  assert.deepEqual(requested, [pinned.url]);
  assert.deepEqual(fake.events, []);
  assert.deepEqual(await fake.leftovers(), [`node${suffix}`]);
});

test('only the registered Node.js inside runtime is replaced', async (t) => {
  const base = await temporary(t);
  // A root with a character that XML escapes; systemd quotes the path as it is.
  const root = join(base, "Arkvory & Sons'");
  const inside = join(root, 'runtime/node-v24.21.0/bin');
  await mkdir(inside, { recursive: true });
  await mkdir(join(root, 'service'));
  const node = join(inside, `node${suffix}`);
  const foreign = join(base, `node${suffix}`);
  for (const path of [node, foreign]) await writeFile(path, '24.21.0');
  const unit = join(base, 'arkvory-api.service');
  const register = async (path) => {
    await writeFile(unit, `[Service]\nExecStart="${path}" "${root}/launcher.mjs" "${root}" api\n`);
    const escaped = path.replaceAll('&', '&amp;').replaceAll("'", '&apos;');
    await writeFile(
      join(root, 'service/arkvory-api.xml'),
      `<service>\n  <executable>${escaped}</executable>\n</service>`,
    );
  };
  for (const mode of ['systemd', 'windows']) {
    await register(node);
    assert.deepEqual(await managedRuntime(root, mode, unit), { root, executable: node });
    await register(foreign);
    await assert.rejects(managedRuntime(root, mode, unit), UnmanagedRuntime);
  }
  // A link inside runtime that leads elsewhere: that file is not Arkvory's to replace.
  const outside = join(base, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, `node${suffix}`), '24.21.0');
  await symlink(outside, join(root, 'runtime/linked'), 'junction');
  await register(join(root, 'runtime/linked', `node${suffix}`));
  await assert.rejects(managedRuntime(root, 'systemd', unit), UnmanagedRuntime);
  // A recursive removal does not take a Windows junction.
  await unlink(join(root, 'runtime/linked'));
  // Compose: the updater of this process, here the Node.js that runs the tests.
  await assert.rejects(managedRuntime(root, 'compose', unit), UnmanagedRuntime);
});

test('a linked workspace is refused', async (t) => {
  const fake = await installation(t);
  const elsewhere = join(fake.root, 'elsewhere');
  await mkdir(elsewhere);
  await writeFile(join(elsewhere, 'kept'), '');
  await symlink(elsewhere, join(fake.root, 'runtime/update'), 'junction');
  await assert.rejects(
    switchRuntime(fake.target, await fake.source('24.22.3')),
    /must be a directory/,
  );
  await unlink(join(fake.root, 'runtime/update'));
  assert.deepEqual(await readdir(elsewhere), ['kept']);
  assert.deepEqual(fake.events, []);
});

test('the executable of a running process is replaced and restored under it', async (t) => {
  let stopChild = async () => {};
  const root = await temporary(t, () => stopChild());
  await mkdir(join(root, 'runtime'));
  const executable = join(root, 'runtime', `node${suffix}`);
  await copyFile(process.execPath, executable);
  const child = spawn(executable, ['-e', "process.stdin.on('data', () => console.log('alive'))"], {
    stdio: ['pipe', 'pipe', 'inherit'],
    windowsHide: true,
  });
  const closed = new Promise((resolve) => child.once('close', resolve));
  stopChild = async () => {
    child.kill();
    await closed;
  };
  const answers = () =>
    new Promise((resolve) => {
      child.stdout.once('data', (chunk) => resolve(String(chunk).trim()));
      child.stdin.write('?');
    });
  assert.equal(await answers(), 'alive');
  const current = await nodeVersion(executable);
  const files = new RuntimeFiles(
    await openWorkspace(root),
    executable,
    { before: current, after: current },
    nodeVersion,
  );
  // One extra byte after the image: the same program, but a file that can be told apart.
  const shipped = join(root, `shipped${suffix}`);
  await copyFile(process.execPath, shipped);
  await writeFile(shipped, '\n', { flag: 'a' });
  await files.prepare(shipped);
  await files.activate();
  await files.verify('after');
  assert.equal(sha256(await readFile(executable)), sha256(await readFile(shipped)));
  assert.equal(await answers(), 'alive', 'the running process keeps its own image');
  await files.restore();
  await files.verify('before');
  assert.equal(sha256(await readFile(executable)), sha256(await readFile(process.execPath)));
  assert.equal(await answers(), 'alive');
});

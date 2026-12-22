import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pacemakerHandsOff, pacemakerTakesBack } from '../apps/deploy/dist/cluster-node.js';
import { DeploymentCommandFailed, DeploymentCommandTimeout } from '../apps/deploy/dist/process.js';
import { removeTestDirectory } from './helpers.mjs';

/** A cluster node with the group `arkvory`; `fail` maps a command to the error it ends with. */
function node({ group = 'arkvory', fail = {} } = {}) {
  const calls = [];
  return {
    calls,
    group: async () => group,
    run: async (executable, args) => {
      const call = [executable, ...args].join(' ');
      calls.push(call);
      if (fail[call]) throw fail[call];
    },
  };
}
const WAIT = 'crm_resource --wait --timeout 60s';

test('the group goes back with a fresh state: history erased, probed, only then managed', async () => {
  const host = node();
  await pacemakerHandsOff(host);
  assert.deepEqual(host.calls.splice(0), ['pcs resource unmanage arkvory']);
  await pacemakerTakesBack(host);
  // Not `cleanup`: it erases failures only, and "not running" of an unmanaged resource is none.
  // Unmanaged again first: an install step hands back a group nobody took.
  assert.deepEqual(host.calls, [
    'pcs resource unmanage arkvory',
    'pcs resource refresh arkvory',
    WAIT,
    'pcs resource manage arkvory',
  ]);
});

test('a node outside a cluster, or before the group exists, hands nothing over', async () => {
  const host = node({ group: null });
  await pacemakerHandsOff(host);
  await pacemakerTakesBack(host);
  assert.deepEqual(host.calls, []);
});

test('another node that does not settle never leaves Arkvory unmanaged', async () => {
  const host = node({ fail: { [WAIT]: new DeploymentCommandFailed(124) } });
  await pacemakerTakesBack(host);
  assert.equal(host.calls.at(-1), 'pcs resource manage arkvory');
});

test('the group stays unmanaged when its state is unknown', async () => {
  for (const [call, error] of [
    ['pcs resource refresh arkvory', new DeploymentCommandFailed(1)],
    [WAIT, new DeploymentCommandTimeout(false)],
  ]) {
    const host = node({ fail: { [call]: error } });
    await assert.rejects(pacemakerTakesBack(host), error);
    assert.equal(host.calls.at(-1), call);
  }
});

const bash =
  process.platform === 'win32' ? join(process.env.ProgramFiles, 'Git/bin/bash.exe') : 'bash';

/** deploy/schedule-linux.sh with its /etc in a test directory; returns its systemctl calls. */
async function schedule(t, clusterNode) {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-schedule-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'etc/systemd/system'), { recursive: true });
  await mkdir(join(root, 'etc/proanima-arkvory'), { recursive: true });
  if (clusterNode) await writeFile(join(root, 'etc/proanima-arkvory/cluster.json'), '{}');
  const script = (await readFile('deploy/schedule-linux.sh', 'utf8'))
    .replaceAll('/etc/', './etc/')
    .replace('[[ $EUID -eq 0 ]]', 'true');
  const output = execFileSync(
    bash,
    ['-c', `systemctl() { echo "$*"; }\n${script}`, 'schedule', '/opt/arkvory', '/usr/bin/node'],
    { cwd: root, encoding: 'utf8' },
  );
  const timer = await readFile(join(root, 'etc/systemd/system/arkvory-update.timer'), 'utf8');
  assert.match(timer, /OnCalendar=/);
  return output.trim().split('\n');
}

test('on a cluster node the updater is registered, and only Pacemaker starts its timer', async (t) => {
  // A start while Pacemaker stops the timer would keep that stop waiting until the node is fenced.
  assert.deepEqual(await schedule(t, true), ['daemon-reload']);
  assert.deepEqual(await schedule(t, false), [
    'daemon-reload',
    'enable --now arkvory-update.timer',
  ]);
});

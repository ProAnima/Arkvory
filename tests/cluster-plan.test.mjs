import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan, drbdResource, pacemakerCommands } from '../apps/deploy/dist/cluster-plan.js';
import { parseNodes, planInput } from '../apps/deploy/dist/cluster-plan-files.js';
import { clusterChange } from '../apps/deploy/dist/cluster-setup.js';
import { mirrorUnits, replicaUnit, unitsUnit } from '../apps/deploy/dist/cluster-node.js';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTestDirectory } from './helpers.mjs';

const options = (extra = {}) =>
  new Map(
    Object.entries({
      cluster: 'ha-2',
      nodes: 'node-a=10.0.0.1,node-b=10.0.0.2',
      witness: 'witness=10.0.0.3',
      disk: '/dev/vg0/arkvory',
      'fence-agent': 'fence_ipmilan',
      'virtual-ip': '10.0.0.10/24',
      ...extra,
    }),
  );

test('ha-2 plan: witness is diskless, gets the next node id and is not a Pacemaker node', () => {
  const input = planInput(options());
  assert.deepEqual(input.witness, { name: 'witness', address: '10.0.0.3', id: 2 });
  const resource = drbdResource(input);
  for (const line of [
    'quorum majority;',
    'on-no-quorum io-error;',
    'protocol C;',
    'fencing resource-and-stonith;',
    'c-min-rate 20M;',
    // The diskless witness is no peer to fence: the handler would wait out its timeout for it.
    'fence-peer "env -u DRBD_NODE_ID_2 /usr/lib/drbd/crm-fence-peer.9.sh --timeout 60";',
    'hosts node-a node-b witness;',
    'address 10.0.0.3:7789;\n    disk none;',
  ])
    assert.ok(resource.includes(line), line);
  const pacemaker = pacemakerCommands(input);
  assert.ok(pacemaker.includes('stonith-enabled=true'));
  assert.ok(pacemaker.includes('host=witness algorithm=ffsplit'));
  assert.ok(pacemaker.includes('clone-max=2'));
  // A standby that lost its promotion score gets it back within one standby monitor.
  assert.ok(pacemaker.includes('op monitor interval=5s role=Unpromoted'));
  assert.ok(!pacemaker.includes('fence-witness'), 'the witness is never fenced by Pacemaker');
  assert.ok(pacemaker.includes('directory=/opt/proanima-arkvory fstype=xfs'));
  // The group starts in order: the filesystem first, the address last.
  // The units of the volume come right after it is mounted, before anything they describe.
  const order = [
    '-fs ',
    '-units ',
    '-database ',
    '-replica ',
    '-api ',
    '-worker ',
    '-backup ',
    '-ip ',
  ].map((name) => pacemaker.indexOf(`arkvory${name}`));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
});

test('ha-2 staggers fence targets deterministically without removing quorum or fencing', () => {
  const input = planInput(options());
  for (const nodes of [input.nodes, [...input.nodes].reverse()]) {
    const plan = pacemakerCommands({ ...input, nodes });
    assert.ok(plan.includes('stonith update fence-node-a pcmk_delay_base=15s'));
    assert.ok(plan.includes('stonith update fence-node-b pcmk_delay_base=0s'));
    assert.ok(plan.includes('no-quorum-policy=stop'));
    assert.ok(plan.includes('stonith-enabled=true'));
    assert.ok(plan.indexOf('pcmk_delay_base=15s') < plan.indexOf('cib-push'));
  }
});

test('ha-2 plan: the fence-peer handler leaves out the witness by its own node id', () => {
  const input = planInput(options());
  const resource = drbdResource({ ...input, witness: { ...input.witness, id: 7 } });
  assert.ok(resource.includes('fence-peer "env -u DRBD_NODE_ID_7 /usr/lib/drbd/crm-fence-peer'));
  assert.ok(!resource.includes('DRBD_NODE_ID_2'));
});

test('ha-3 plan: three data nodes decide by majority, without a quorum device', () => {
  const input = planInput(
    new Map([...options({ cluster: 'ha-3', nodes: 'a=10.0.0.1,b=10.0.0.2,c=10.0.0.3' })]).set(
      'witness',
      '',
    ),
  );
  const pacemaker = pacemakerCommands(input);
  // Every other node is a data peer: the handler checks them all.
  assert.ok(
    drbdResource(input).includes('fence-peer "/usr/lib/drbd/crm-fence-peer.9.sh --timeout 60";'),
  );
  assert.ok(pacemaker.includes('op monitor interval=5s role=Unpromoted'));
  assert.ok(!pacemaker.includes('quorum device'));
  assert.ok(!pacemaker.includes('pcmk_delay_base'));
  assert.equal(pacemaker.match(/ stonith create /g)?.length, 3);
  // Resources and constraints reach the cluster in one push, never one by one.
  const lines = pacemaker.split('\n').filter((line) => line.startsWith('pcs '));
  assert.deepEqual(
    lines.filter((line) => !line.startsWith('pcs -f arkvory.cib.xml ')),
    ['pcs cluster cib arkvory.cib.xml', 'pcs cluster cib-push arkvory.cib.xml --config'],
  );
});

test('plans that cannot fence or decide a partition are refused', () => {
  const ha2 = planInput(options());
  assert.throws(() => checkPlan({ ...ha2, witness: undefined }), /needs a witness/);
  assert.throws(() => checkPlan({ ...ha2, profile: 'ha-3' }), /exactly 3/);
  assert.throws(() => checkPlan({ ...ha2, fenceAgent: '' }), /fence agent/);
  assert.throws(() => checkPlan({ ...ha2, fenceAgent: 'fence_x; rm -rf /' }), /fence agent/);
  for (const root of ['/opt/a b', '/opt/a;reboot', '/opt/a|b', '/opt/a&b', '/opt/../etc'])
    assert.throws(() => checkPlan({ ...ha2, root }), /installation root/, root);
  // Numbers that are no numbers, and IPv6 (DRBD and IPaddr2 take it differently): refused.
  for (const extra of [
    { 'drbd-minor': 'x' },
    { 'drbd-port': '7789.5' },
    { 'virtual-ip': '10.0.0.10/x' },
    { 'virtual-ip': '10.0.0.10/33' },
    { 'virtual-ip': 'fd00::10/64' },
    { nodes: 'node-a=fd00::1,node-b=fd00::2' },
    { nodes: 'node-a=10.0.0.256,node-b=10.0.0.2' },
  ])
    assert.throws(() => checkPlan(planInput(options(extra))), /Invalid/, JSON.stringify(extra));
  assert.throws(() => checkPlan({ ...ha2, disk: '/dev/sda;reboot' }), /backing disk/);
  assert.throws(
    () => checkPlan(planInput(options({ nodes: 'node-a=10.0.0.1,node-a=10.0.0.2' }))),
    /names repeat/,
  );
  assert.throws(() => checkPlan(planInput(options({ 'virtual-ip': '10.0.0.10' }))), /virtual/);
  assert.throws(() => parseNodes('node-a'), /Invalid node entry/);
  assert.throws(() => planInput(options({ filesystem: 'btrfs' })), /xfs or ext4/);
});

test('configure --cluster takes a profile and a safe resource name', () => {
  assert.deepEqual(clusterChange(new Map([['cluster', 'ha-3']])), {
    profile: 'ha-3',
    resource: 'arkvory',
  });
  assert.throws(() => clusterChange(new Map([['cluster', 'ha-1']])), /ha-2 or ha-3/);
  assert.throws(
    () =>
      clusterChange(
        new Map([
          ['cluster', 'ha-2'],
          ['cluster-resource', 'a;b'],
        ]),
      ),
    /Invalid --cluster-resource/,
  );
});

test('the replica unit runs as root, hands the socket to the arkvory group and has no install section', () => {
  const unit = replicaUnit('/opt/proanima-arkvory');
  assert.ok(unit.includes('User=root\nGroup=arkvory\nUMask=0007'));
  assert.ok(
    unit.includes('ExecStart=/usr/bin/arkvory cluster-replica --root /opt/proanima-arkvory'),
  );
  assert.ok(!unit.includes('[Install]'), 'Pacemaker starts it; nothing enables it');
});

const { clusterChecks, clusterNodes, locatedOn, waitFor } =
  await import('../apps/deploy/dist/cluster-ops.js');
const drbdStatus = (peerDisk) =>
  JSON.stringify([
    {
      name: 'arkvory',
      role: 'Primary',
      devices: [{ volume: 0, 'disk-state': 'UpToDate' }],
      connections: [
        {
          'peer-node-id': 1,
          name: 'node-b',
          'connection-state': 'Connected',
          peer_devices: [
            {
              volume: 0,
              'replication-state': 'Established',
              'peer-disk-state': peerDisk,
              'peer-client': false,
            },
          ],
        },
      ],
    },
  ]);
// Outputs of the Pacemaker, Corosync and DRBD tools on a healthy ha-2 node.
const healthy = {
  'corosync-quorumtool -s':
    'Quorum provider:  corosync_votequorum\nExpected votes:   3\nQuorate:          Yes\nFlags:            Quorate Qdevice\n',
  'crm_node -n': 'node-a\n',
  'timedatectl show -p NTPSynchronized --value': 'yes\n',
  'crm_attribute stonith-enabled': 'true\n',
  'crm_attribute no-quorum-policy': 'stop\n',
  'crm_node -l': '1 node-a member\n2 node-b member\n',
  'stonith_admin --list node-a': 'fence-node-a\n1 fence device found\n',
  'stonith_admin --list node-b': 'fence-node-b\n1 fence device found\n',
  'drbdsetup show --show-defaults arkvory':
    'resource arkvory {\n  options {\n    quorum majority;\n  }\n  net {\n    protocol C;\n    fencing resource-and-stonith;\n  }\n}\n',
  'drbdsetup status --json arkvory': drbdStatus('UpToDate'),
  'crm_resource --resource arkvory --locate': 'resource arkvory is running on: node-a\n',
};
const toolOf = (outputs) => async (executable, args) => {
  const key =
    executable === 'crm_attribute' ? `crm_attribute ${args[3]}` : [executable, ...args].join(' ');
  if (!(key in outputs)) throw new Error(`${key} failed`);
  return outputs[key];
};

test('cluster-check passes a cluster that fences every node, has quorum and both copies', async () => {
  const results = await clusterChecks(toolOf(healthy), 'arkvory');
  assert.deepEqual(
    results.filter((result) => !result.ok),
    [],
  );
  assert.deepEqual(
    results.map((result) => result.name),
    [
      'quorum',
      'data nodes',
      'votes',
      'names agree',
      'clock synchronized',
      'witness',
      'stonith-enabled',
      'no-quorum-policy',
      'fence node-a',
      'fence node-b',
      'drbd quorum',
      'drbd fencing',
      'drbd protocol',
      'complete copies',
      'active node',
    ],
  );
});

test('cluster-check fails disabled fencing, an unfenceable node, lost quorum and a missing copy', async () => {
  const broken = {
    ...healthy,
    // Two nodes without the witness's vote, and node-b known to Pacemaker under another name.
    'corosync-quorumtool -s': 'Expected votes:   2\nQuorate:          No\nFlags:\n',
    'crm_node -l': '1 node-a member\n2 nodeb member\n',
    'stonith_admin --list nodeb': '0 fence devices found\n',
    'timedatectl show -p NTPSynchronized --value': 'no\n',
    'crm_attribute stonith-enabled': 'false\n',
    'crm_attribute no-quorum-policy': 'ignore\n',
    'stonith_admin --list node-b': '0 fence devices found\n',
    'drbdsetup show --show-defaults arkvory': 'resource arkvory {\n}\n',
    'drbdsetup status --json arkvory': drbdStatus('Inconsistent'),
    'crm_resource --resource arkvory --locate': '',
  };
  const failed = (await clusterChecks(toolOf(broken), 'arkvory'))
    .filter((result) => !result.ok)
    .map((result) => result.name);
  assert.deepEqual(failed, [
    'quorum',
    'votes',
    'names agree',
    'clock synchronized',
    'witness',
    'stonith-enabled',
    'no-quorum-policy',
    'fence nodeb',
    'drbd quorum',
    'drbd fencing',
    'drbd protocol',
    'complete copies',
    'active node',
  ]);
  // Unset properties are Pacemaker's safe defaults, not failures.
  const {
    ['crm_attribute stonith-enabled']: _s,
    ['crm_attribute no-quorum-policy']: _p,
    ...unset
  } = healthy;
  const unavailable = await clusterChecks(toolOf(unset), 'arkvory');
  assert.deepEqual(
    unavailable.filter((r) => !r.ok).map((r) => r.name),
    ['stonith-enabled', 'no-quorum-policy'],
  );
  const defaults = await clusterChecks(async (exe, args) => {
    if (exe === 'crm_attribute') {
      assert.ok(args.includes('--default=__unset__'));
      return '__unset__\n';
    }
    return toolOf(healthy)(exe, args);
  }, 'arkvory');
  assert.ok(defaults.every((result) => result.ok));
  assert.match(defaults.find((r) => r.name === 'stonith-enabled').detail, /default/);
});

test('cluster tool output: node names and where the group runs', () => {
  assert.deepEqual(clusterNodes('1 node-a member\n2 node-b lost\n\n'), ['node-a', 'node-b']);
  assert.deepEqual(locatedOn('resource arkvory is running on: node-b\n'), ['node-b']);
  assert.deepEqual(locatedOn('resource arkvory is NOT running\n'), []);
});

test('a node takes the units on the volume: changed files, new drop-ins, removed drop-ins', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-units-'));
  t.after(() => removeTestDirectory(root));
  const kit = join(root, 'kit');
  const units = join(root, 'units');
  await mkdir(join(kit, 'arkvory-backup.service.d'), { recursive: true });
  await mkdir(join(units, 'arkvory-backup.service.d'), { recursive: true });
  await writeFile(join(kit, 'arkvory-api.service'), 'api v2');
  await writeFile(join(kit, 'arkvory-backup.service.d', 'arkvory-vault.conf'), 'vault');
  await writeFile(join(units, 'arkvory-api.service'), 'api v1');
  await writeFile(join(units, 'arkvory-backup.service.d', 'old.conf'), 'gone on the volume');
  await writeFile(join(units, 'other.service'), 'not ours');
  assert.equal(await mirrorUnits(kit, units), true);
  assert.equal(await readFile(join(units, 'arkvory-api.service'), 'utf8'), 'api v2');
  assert.deepEqual(await readdir(join(units, 'arkvory-backup.service.d')), ['arkvory-vault.conf']);
  assert.equal(await readFile(join(units, 'other.service'), 'utf8'), 'not ours');
  // Nothing changed: no reload is asked for.
  assert.equal(await mirrorUnits(kit, units), false);
  const unit = unitsUnit('/opt/proanima-arkvory');
  assert.ok(unit.includes('Type=oneshot\nRemainAfterExit=yes'));
  assert.ok(unit.includes('ExecStart=/usr/bin/arkvory cluster-units --root /opt/proanima-arkvory'));
  assert.ok(!unit.includes('[Install]'), 'Pacemaker starts it; nothing enables it');
});

test('a node kit carries the resource, account ids and units, and refuses anything else', async (t) => {
  const { writeKitFile, readKitFile, installKitUnits } =
    await import('../apps/deploy/dist/cluster-kit.js');
  const root = await mkdtemp(join(tmpdir(), 'arkvory-kit-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'config', 'cluster', 'units', 'arkvory-backup.service.d'), {
    recursive: true,
  });
  await writeFile(join(root, 'config', 'cluster.json'), JSON.stringify({ resource: 'arkvory' }));
  await writeFile(
    join(root, 'config', 'cluster', 'accounts.json'),
    JSON.stringify({ arkvory: { uid: 990, gid: 990 }, 'arkvory-db': { uid: 991, gid: 991 } }),
  );
  await writeFile(join(root, 'config', 'cluster', 'units', 'arkvory-api.service'), 'api unit');
  await writeFile(
    join(root, 'config', 'cluster', 'units', 'arkvory-backup.service.d', 'arkvory-vault.conf'),
    'vault drop-in',
  );
  const file = join(root, 'node.kit');
  await writeKitFile(root, file);
  // Never over an existing file: a kit is written once, on purpose.
  await assert.rejects(writeKitFile(root, file), { code: 'EEXIST' });
  const kit = await readKitFile(file);
  assert.equal(kit.resource, 'arkvory');
  assert.deepEqual(kit.accounts.arkvory, { uid: 990, gid: 990 });
  const units = join(root, 'installed');
  await installKitUnits(kit, units);
  assert.equal(
    await readFile(join(units, 'arkvory-backup.service.d', 'arkvory-vault.conf'), 'utf8'),
    'vault drop-in',
  );
  // A unit path that leaves the units directory, or another format, is refused before anything.
  const bad = join(root, 'bad.kit');
  await writeFile(bad, JSON.stringify({ ...kit, units: { '../../etc/passwd': 'x' } }));
  await assert.rejects(readKitFile(bad), /no node kit/);
  await writeFile(bad, JSON.stringify({ ...kit, format: 'other' }));
  await assert.rejects(readKitFile(bad), /no node kit/);
  // Account ids are positive integers in an object: no TypeError, no root id handed to groupadd.
  for (const accounts of [{ arkvory: null }, [], 'x', { arkvory: { uid: 0, gid: 990 } }]) {
    await writeFile(bad, JSON.stringify({ ...kit, accounts }));
    await assert.rejects(readKitFile(bad), /no node kit/, JSON.stringify(accounts));
  }
  // A script's unfinished drop-in is no part of the kit, and does not spoil it.
  await writeFile(
    join(root, 'config', 'cluster', 'units', 'arkvory-backup.service.d', 'arkvory-vault.conf.tmp'),
    'half written',
  );
  const again = join(root, 'again.kit');
  await writeKitFile(root, again);
  const units2 = Object.keys((await readKitFile(again)).units);
  assert.ok(!units2.some((path) => path.endsWith('.tmp')), units2.join());
  // On a standby the volume is not mounted: the refusal says where to run it.
  const standby = await mkdtemp(join(tmpdir(), 'arkvory-standby-'));
  t.after(() => removeTestDirectory(standby));
  await assert.rejects(writeKitFile(standby, join(standby, 'x.kit')), /on the active node/);
});

test('the Pacemaker script stops on an unfilled fence placeholder and adds the witness once', () => {
  const script = pacemakerCommands(planInput(options()));
  const lines = script.split('\n');
  const guard = lines.findIndex((line) => line.includes("grep -q '<agent'' parameters'"));
  const firstPcs = lines.findIndex((line) => line.startsWith('pcs '));
  assert.ok(guard > 0 && guard < firstPcs, 'the guard runs before any change');
  const push = lines.findIndex((line) => line.startsWith('pcs cluster cib-push'));
  const witness = lines.findIndex((line) => line.includes('pcs quorum device add'));
  assert.ok(witness > push, 'the quorum device follows the configuration');
  // Not `pcs quorum status | grep Qdevice`: its membership table always has that column header.
  assert.match(
    lines[witness],
    /^pcs quorum config \| grep -q '\^Device:' \|\| pcs quorum device add/,
  );
});

test('plans refuse a virtual address of a node, repeated addresses and a resource configure refuses', () => {
  assert.throws(
    () => checkPlan(planInput(options({ 'virtual-ip': '10.0.0.1/24' }))),
    /virtual address must differ/,
  );
  assert.throws(
    () => checkPlan(planInput(options({ nodes: 'node-a=10.0.0.1,node-b=10.0.0.1' }))),
    /addresses repeat/,
  );
  assert.throws(
    () => checkPlan(planInput(options({ 'cluster-resource': 'r'.repeat(40) }))),
    /Invalid resource name/,
  );
});

test('configure --cluster prints the commands that follow, in order', async () => {
  const { nextSteps } = await import('../apps/deploy/dist/cluster-setup.js');
  const text = nextSteps('/opt/proanima-arkvory', { profile: 'ha-2', resource: 'arkvory' });
  const order = [
    'cluster-release',
    'cluster-node',
    'pcs cluster setup',
    'pacemaker.sh',
    'cluster-check',
  ].map((step) => text.indexOf(step));
  assert.ok(
    order.every((index, position) => index > 0 && (position === 0 || index > order[position - 1])),
  );
  assert.ok(!text.includes('--cluster-resource'), 'the default resource needs no flag');
  // dpkg is a step of its own, for .deb hosts: on RPM the node is ready after cluster-node.
  assert.ok(!/cluster-node[^\n]*dpkg/.test(text), text);
  assert.match(text, /\.deb package only:\s+dpkg --configure proanima-arkvory/);
  // The witness of ha-2 needs its quorum service before pacemaker.sh adds the device.
  assert.match(text, /systemctl enable --now corosync-qnetd/);
  const three = nextSteps('/opt/proanima-arkvory', { profile: 'ha-3', resource: 'arkvory' });
  assert.ok(!three.includes('corosync-qnetd'), 'ha-3 has no witness');
});

test('the switchover wait follows a monotonic clock, not the wall clock', async (t) => {
  const wall = Date.now;
  t.after(() => {
    Date.now = wall;
  });
  let polls = 0;
  // The wall clock steps an hour ahead on the first poll: the 5 minutes are not over.
  await waitFor(
    async () => {
      polls++;
      Date.now = () => wall() + 3600000;
      return polls === 3;
    },
    300000,
    'arkvory on node-b',
    async () => undefined,
  );
  assert.equal(polls, 3);
  Date.now = wall;
  await assert.rejects(
    waitFor(
      async () => false,
      20,
      'arkvory on node-b',
      () => new Promise((done) => setTimeout(done, 5)),
    ),
    /Timed out waiting for arkvory on node-b/,
  );
});

test('the fence-peer handler outlasts every fence Pacemaker can still complete', async () => {
  const { FENCE_PEER_TIMEOUT_S } = await import('../apps/deploy/dist/cluster-plan.js');
  const pacemaker = pacemakerCommands(planInput(options()));
  const delays = [...pacemaker.matchAll(/pcmk_delay_base=(\d+)s/g)].map((m) => Number(m[1]));
  // Detection of the loss (corosync token 3 s and consensus 3.6 s), the largest fence delay of
  // the plan and a fence action of 20 s or more: a handler that gives up first leaves the I/O
  // of the surviving primary suspended until an operator resumes it.
  const detection = 7;
  const action = 20;
  assert.ok(delays.length > 0, 'ha-2 staggers its fences');
  assert.ok(FENCE_PEER_TIMEOUT_S >= detection + Math.max(...delays) + action);
  // The agent gives a promotion 90 s by default; the handler runs within it.
  assert.ok(FENCE_PEER_TIMEOUT_S < 90);
});
test('cluster-check requires protocol C on every running connection, including defaults', async () => {
  const show = 'drbdsetup show --show-defaults arkvory';
  const status = 'drbdsetup status --json arkvory';
  const devices = JSON.parse(healthy[status]);
  devices[0].connections.push({ ...devices[0].connections[0], name: 'node-c', 'peer-node-id': 2 });
  for (const [protocols, expected] of [
    [['C', 'C'], true],
    [['C', 'A'], false],
    [['B', 'C'], false],
    [['C'], false],
    [[], false],
  ]) {
    const lines = protocols
      .map((p) => 'connection { net { protocol ' + p + '; fencing resource-and-stonith; } }')
      .join('\n');
    const results = await clusterChecks(
      toolOf({ ...healthy, [status]: JSON.stringify(devices), [show]: lines }),
      'arkvory',
    );
    assert.equal(results.find((r) => r.name === 'drbd protocol').ok, expected);
  }
});

test('cluster-check reads actual network settings per peer, ignoring comments and other keys', async () => {
  const show = 'drbdsetup show --show-defaults arkvory';
  const lines =
    'resource r { options { quorum off; } # quorum majority;\n net { fencing dont-care; # fencing resource-and-stonith;\n min-protocol C; } }';
  const results = await clusterChecks(toolOf({ ...healthy, [show]: lines }), 'arkvory');
  for (const name of ['drbd quorum', 'drbd protocol', 'drbd fencing'])
    assert.equal(results.find((check) => check.name === name).ok, false);
  const two = JSON.parse(healthy['drbdsetup status --json arkvory']);
  two[0].connections.push({ ...two[0].connections[0], name: 'node-c', 'peer-node-id': 2 });
  const mixed = await clusterChecks(
    toolOf({
      ...healthy,
      'drbdsetup status --json arkvory': JSON.stringify(two),
      [show]:
        'connection { net { protocol C; protocol C; fencing resource-and-stonith; } } connection { net { fencing dont-care; } }',
    }),
    'arkvory',
  );
  for (const name of ['drbd protocol', 'drbd fencing'])
    assert.equal(mixed.find((check) => check.name === name).ok, false);
});

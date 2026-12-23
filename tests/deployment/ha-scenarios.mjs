import assert from 'node:assert/strict';
import { fencingFailureEvidence } from './ha-fencing-evidence.mjs';
import { power, setFencing } from './ha-vms.mjs';
import { activeNodes, dpkg, ROOT, until, volumeOn } from './ha-cluster.mjs';
import { bigItem, writer } from './ha-load.mjs';
import { failoverReport } from './ha-failover.mjs';

/*
 * The failure scenarios of ADR 0072 ("Проверка"). Each starts and ends with a healthy cluster:
 * every data node in Pacemaker, both (or all three) copies complete, Arkvory on one node.
 */

const BIG = Number(process.env.ARKVORY_HA_BIG_BYTES ?? 5 * 1024 ** 3);

/** A few acknowledged uploads before a failure: the scenario then has something to lose. */
const acknowledgedSome = (load) =>
  until(
    () => load.items.filter((item) => item.acknowledged).length >= 3,
    'acknowledged uploads before the failure',
    120000,
    500,
  ).catch((error) => {
    const last = load.items.slice(-4).map((item) => item.last);
    throw new Error(`${error.message}; last answers ${JSON.stringify(last)}`);
  });

export async function active(cluster) {
  const names = await activeNodes(cluster);
  assert.equal(names.length, 1, `exactly one active node (${names.join(', ')})`);
  return cluster.node(names[0]);
}

const standbys = async (cluster) => {
  const current = await active(cluster);
  return cluster.data.filter((node) => node !== current);
};

const bootId = (node) => node.shell.exec('cat /proc/sys/kernel/random/boot_id');

/** Progress in the gate log: a stand that waits shows what it waits for. */
const step = (text) => {
  console.log(`  ${new Date().toISOString()} ${text}`);
};

/** Loses a node as a power failure would and remembers its boot to see the fence restart it. */
async function powerOff(node) {
  step(`power off ${node.name}`);
  node.lostBoot = await bootId(node);
  node.lostAt = Date.now();
  await power.off(node.domain);
}

/** Back after a failure: fencing has restarted it; the operator rejoins it to the cluster. */
async function rejoin(cluster, node) {
  // Never power a guest back on while the cluster still has a delayed fence for it:
  // that request would kill the newly booted guest during `pcs cluster start`.
  await until(
    async () => {
      for (const peer of cluster.data.filter((candidate) => candidate !== node)) {
        const history = await peer.shell.tryExec(
          `stonith_admin --history ${node.name} --verbose --output-as xml`,
        );
        const events = history.output.match(/<fence_event\b[^>]*\/>/g) ?? [];
        if (
          events.some((event) => {
            const completed = event.match(/completed="([^"]+)"/)?.[1];
            return (
              event.includes('status="success"') &&
              completed &&
              Date.parse(completed.replace(' ', 'T')) >= node.lostAt
            );
          })
        )
          return true;
      }
      return false;
    },
    `completed fencing of ${node.name} before operator rejoin`,
    180000,
    2000,
  );
  await until(
    async () => {
      if ((await power.state(node.domain)).includes('shut off')) await power.on(node.domain);
      return (await bootId(node)) !== node.lostBoot;
    },
    `${node.name} to boot again`,
    600000,
    5000,
  );
  step(`${node.name} restarted; starting the cluster there`);
  await node.shell.exec('pcs cluster start --wait=180');
}

async function complete(cluster) {
  const expected = cluster.data.length;
  step(`waiting for ${String(expected)} complete copies`);
  await until(
    async () => (await volumeOn(await active(cluster))).copies === expected,
    `${String(expected)} complete copies`,
    900000,
    5000,
  );
}

async function writes(api, expected) {
  step(`waiting for writes to answer ${String(expected)}`);
  let last;
  await until(
    async () => {
      last = await api.canWrite();
      return expected === 201
        ? last.status === 201
        : last.status === 503 && last.reason === 'replication_degraded';
    },
    `writes to answer ${String(expected)}`,
    600000,
  ).catch((error) => {
    throw new Error(`${error.message}; last answer ${JSON.stringify(last)}`);
  });
}

/** Runs `work` over the items, a few at a time. */
async function inParallel(items, work, width = 8) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: width }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) await work(item);
    }),
  );
}

/** Every acknowledged upload reads back intact; the others are confirmed by a retry now. */
async function settle(api, items) {
  const acknowledged = items.filter((entry) => entry.acknowledged);
  const retried = items.filter((entry) => !entry.acknowledged);
  step(`reading back ${String(acknowledged.length)} acknowledged uploads`);
  await inParallel(acknowledged, async (item) => {
    const read = await api.read(item);
    assert.deepEqual(
      read,
      { status: 200, sha256: item.sha256 },
      `acknowledged ${item.name} survived`,
    );
  });
  step(`confirming ${String(retried.length)} unacknowledged uploads by retry`);
  await inParallel(
    retried,
    async (item) => {
      await until(
        async () => (await api.upload(item)).acknowledged,
        `a retry to confirm ${item.name}`,
        900000,
        3000,
      );
      assert.equal((await api.read(item)).sha256, item.sha256);
    },
    4,
  );
  return { acknowledged: acknowledged.length, retried: retried.length };
}

async function readRecovery(api, since) {
  await until(
    async () => (await api.ready()).status === 200,
    'reads through the virtual address',
    600000,
    1000,
  );
  return Math.round((Date.now() - since) / 1000);
}

/**
 * ha-2 delays the fence of the preferred node (the lowest DRBD id) by 15 s: losing it as the
 * standby is the slowest fence a standby loss meets. The scenario makes that the case, so the
 * fence-peer handler of the active node must outlast it every run, not only when an earlier
 * scenario happened to leave the preferred node standing by.
 */
async function preferredStandby(cluster) {
  const [preferred] = cluster.data;
  const primary = await active(cluster);
  if (primary !== preferred) return;
  const [other] = await standbys(cluster);
  step(`switch over to ${other.name}: ${preferred.name} is the standby to lose`);
  await primary.shell.exec(`arkvory cluster-switchover --root ${ROOT} --to ${other.name}`);
  assert.equal((await active(cluster)).name, other.name);
}

/**
 * The first download since the volume was mounted here, started while DRBD holds the I/O of the
 * lost peer. It may wait for the fence, but it must end intact, and the API must be the same
 * process afterwards: code that first ran at that moment used to be loaded from the held volume
 * and stopped the whole process until its storage ownership had expired.
 */
async function readWhileHeld(primary, api, item) {
  const invocation = () =>
    primary.shell.exec('systemctl show arkvory-api -p InvocationID,MainPID --value');
  const before = await invocation();
  await until(
    async () => (await primary.shell.exec('drbdsetup status arkvory')).includes('suspended:'),
    'DRBD to hold the I/O of the active node',
    60000,
    300,
  );
  step('I/O is held; the first download starts');
  const started = Date.now();
  let refused = 0;
  let read = await api.read(item);
  // 503 comes before any byte and clients repeat it: a new database session may wait for the
  // volume as well. A connection cut in the middle is what must not happen.
  while (read.status === 503 && Date.now() - started < 120000) {
    refused++;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    read = await api.read(item);
  }
  step(`downloaded in ${String(Date.now() - started)} ms, answered 503 ${String(refused)} times`);
  assert.deepEqual(read, { status: 200, sha256: item.sha256 }, 'a read outlasts the held I/O');
  return async () =>
    assert.equal(await invocation(), before, 'the API of the active node was not restarted');
}

/** After the fence the surviving primary's DRBD must not stay suspended (a broken handler). */
async function ioResumed(primary) {
  await until(
    async () => !(await primary.shell.exec('drbdsetup status arkvory')).includes('suspended:'),
    'the I/O of the active node to resume after the fence',
    120000,
  ).catch(async (error) => {
    const status = await primary.shell.tryExec('drbdsetup status arkvory --verbose');
    throw new Error(`${error.message}; ${status.output}`);
  });
}

export const standbyFailure = {
  name: 'standby lost during writes: refused writes, working reads, automatic return',
  async run({ cluster, api }) {
    if (cluster.profile === 'ha-2') await preferredStandby(cluster);
    const load = writer(api, 'standby-loss');
    await acknowledgedSome(load);
    const [standby] = await standbys(cluster);
    await powerOff(standby);
    if (cluster.profile === 'ha-2') {
      const primary = await active(cluster);
      const done = load.items.filter((item) => item.acknowledged);
      assert.ok(done.length > 0);
      const sameProcess = await readWhileHeld(primary, api, done[0]);
      await ioResumed(primary);
      await writes(api, 503);
      const read = await api.read(done[0]);
      assert.equal(read.status, 200, `reads continue: ${JSON.stringify(read)}`);
      await sameProcess();
    } else {
      // ha-3: two copies remain, writes go on through the loss.
      await new Promise((resolve) => setTimeout(resolve, 20000));
      await writes(api, 201);
    }
    await rejoin(cluster, standby);
    await complete(cluster);
    await writes(api, 201);
    return settle(api, await load.stop());
  },
};

/**
 * Every data node back in the cluster, as an operator restores a cluster that lost its quorum:
 * powered on, Pacemaker started where it is not running. A node that Pacemaker fences on the
 * way back (one that could not stop cleanly without quorum) is started again after its restart.
 */
async function restoreAll(cluster, api) {
  await until(
    async () => {
      for (const node of cluster.data) {
        if ((await power.state(node.domain)).includes('shut off')) await power.on(node.domain);
        const running = await node.shell.tryExec('systemctl is-active --quiet pacemaker');
        if (!running.ok)
          await node.shell.tryExec('pcs cluster start --wait=120', { timeoutMs: 180000 });
      }
      // A node without quorum keeps reporting the group it failed to stop: judge by quorum,
      // Pacemaker on every node and Arkvory answering through the virtual address.
      for (const node of cluster.data)
        if (!(await node.shell.tryExec('systemctl is-active --quiet pacemaker')).ok) return false;
      const quorum = await cluster.data[0].shell.tryExec('corosync-quorumtool -s');
      return /Quorate:\s+Yes/.test(quorum.output) && (await api.ready()).status === 200;
    },
    'every node back and Arkvory running',
    900000,
    10000,
  );
}

/**
 * ha-3 loses two of three nodes: the last one has neither Corosync nor DRBD quorum, so Arkvory
 * stops rather than risk a writer without quorum. Restoring the nodes brings it back with every
 * acknowledged upload.
 */
export const secondLoss = {
  name: 'ha-3: two lost nodes stop the service; restored nodes keep every acknowledged upload',
  async run({ cluster, api }) {
    const load = writer(api, 'double-loss');
    await acknowledgedSome(load);
    const lost = await standbys(cluster);
    for (const node of lost) await powerOff(node);
    await until(
      async () => (await api.ready()).status !== 200,
      'Arkvory to stop without quorum',
      300000,
    );
    const items = await load.stop();
    await restoreAll(cluster, api);
    await complete(cluster);
    await writes(api, 201);
    return settle(api, items);
  },
};

export const singleCopy = {
  name: 'operator accepts a single copy; the decision ends when the copy is back',
  async run({ cluster, api }) {
    const [standby] = await standbys(cluster);
    await powerOff(standby);
    await writes(api, 503);
    const primary = await active(cluster);
    const deadline = new Date(Date.now() + 3600000).toISOString();
    await primary.shell.exec(
      `arkvory cluster-single-copy --root ${ROOT} --until ${deadline} --reason 'ha stand: peer disk replaced'`,
    );
    await writes(api, 201);
    const ready = await api.ready();
    assert.equal(ready.json.replication.required, 1);
    assert.ok(ready.json.replication.singleCopyUntil);
    assert.match((await api.metrics()).text, /arkvory_replication_required_copies(\{[^}]*\})? 1\b/);
    await rejoin(cluster, standby);
    await complete(cluster);
    // The replica service ends the decision on its next reading of complete copies.
    await until(
      async () => {
        await api.ready();
        return (await primary.shell.tryExec(`test ! -e ${ROOT}/config/single-copy.json`)).ok;
      },
      'the single-copy decision to end',
      60000,
    );
    // The reading that ended the decision was answered with it; readiness keeps a 1 s snapshot.
    await until(
      async () => (await api.ready()).json?.replication?.required === 2,
      'writes to need two copies again',
      30000,
      1000,
    );
  },
};

/** Power loss of the active node during a large upload and a stream of small ones. */
export const activeFailure = {
  name: 'active node loses power during a large upload',
  async run(context) {
    const { cluster, api, timings } = context;
    const load = writer(api, `active-loss-${String(timings.activeLosses?.length ?? 0)}`);
    const big = bigItem(`large-${String(Date.now())}`, BIG);
    let half;
    const halfway = new Promise((resolve) => (half = resolve));
    const sending = api.upload(big, (sent) => {
      if (sent >= BIG / 2) half();
    });
    // The upload may end before halfway (refused or failed): never wait for a half that is not coming.
    await Promise.race([
      halfway,
      sending.then(async (item) => {
        // What the API saw: refusals and errors of the last minutes, not every access line.
        const node = await active(cluster);
        const seen = await node.shell.tryExec(
          "journalctl -u arkvory-api --since '-3min' -o cat | grep -v '\"status\":20' | tail -n 40",
        );
        throw new Error(
          `The large upload ended early: ${JSON.stringify(item.last)}\n${seen.output}`,
        );
      }),
    ]);
    step('the large upload is halfway');
    const lost = await active(cluster);
    const since = Date.now();
    await powerOff(lost);
    const seconds = await readRecovery(api, since);
    // Where the failover spent its time, read before any check can end the scenario.
    const { phases, excerpt } = await failoverReport(await active(cluster), since);
    step(excerpt);
    step(`reads back after ${String(seconds)} s; phases (s): ${JSON.stringify(phases)}`);
    (timings.activeLosses ??= []).push({ node: lost.name, readRecoverySeconds: seconds, phases });
    await sending;
    if (cluster.profile === 'ha-2') await writes(api, 503);
    else await writes(api, 201);
    await rejoin(cluster, lost);
    await complete(cluster);
    await writes(api, 201);
    const kept = await settle(api, [...(await load.stop()), big]);
    // After the data check: a slow failover never hides a lost upload. Fencing, promotion and
    // the services take well under a minute (ADR 0072, stand results).
    assert.ok(seconds < 60, `reads returned after ${String(seconds)} s ${JSON.stringify(phases)}`);
    return kept;
  },
};

/**
 * What each side of a partition decided, when no fence came: quorum, the fence history and the
 * last fencer and quorum records, and the power state of both guests on the host.
 */
async function partitionDiagnostics(nodes) {
  for (const node of nodes) {
    step(
      `${node.name}: ${(await power.state(node.domain).catch((error) => String(error))).trim()}`,
    );
    step(
      (
        await node.shell.tryExec(
          'corosync-quorumtool -s; stonith_admin --history "*" --verbose; crm_mon -1 --show-detail; journalctl --since "-10min" -o short-precise | grep -Ei "fence|stonith|quorum|qdevice|votequorum" | tail -n 80',
          { timeoutMs: 30000 },
        )
      ).output,
    );
  }
}

export const partition = {
  name: 'network partition between data nodes: one active, the other fenced',
  async run({ cluster, api }) {
    const load = writer(api, 'partition');
    const primary = await active(cluster);
    const [other] = await standbys(cluster);
    const boots = { [primary.name]: await bootId(primary), [other.name]: await bootId(other) };
    const lostAt = Date.now();
    await other.shell.exec(
      `iptables -I INPUT -s ${primary.address} -j DROP && iptables -I OUTPUT -d ${primary.address} -j DROP`,
    );
    let loser;
    let fenced = [];
    // A fence is a reboot or a power-off: fence_virsh reports success once the node is off,
    // and a node that stays off is fenced as well (rejoin powers it on, as an operator would).
    try {
      await until(
        async () => {
          fenced = [];
          for (const node of [primary, other]) {
            let changed = (await power.state(node.domain)).includes('shut off');
            const boot = await node.shell.tryExec('cat /proc/sys/kernel/random/boot_id');
            if (boot.ok && boot.output !== boots[node.name]) changed = true;
            if (changed) fenced.push(node);
          }
          // Remember both results: overwriting the loser hid mutual fencing until timeout.
          loser = fenced[0];
          return loser !== undefined;
        },
        'fencing to restart or power off the losing side',
        420000,
        3000,
      );
      assert.equal(fenced.length, 1, 'partition must fence exactly one data node');
    } catch (error) {
      await partitionDiagnostics([primary, other]);
      throw error;
    }
    const winner = loser === primary ? other : primary;
    await until(
      async () => (await activeNodes(cluster)).join() === winner.name,
      `Arkvory on ${winner.name} only`,
      300000,
    ).catch(async (error) => {
      await partitionDiagnostics([primary, other]);
      throw error;
    });
    // The network is repaired: the rules stay on the node that set them when that node won.
    await other.shell.tryExec(
      `iptables -D INPUT -s ${primary.address} -j DROP; iptables -D OUTPUT -d ${primary.address} -j DROP`,
    );
    loser.lostBoot = boots[loser.name];
    loser.lostAt = lostAt;
    await rejoin(cluster, loser);
    await complete(cluster);
    for (const node of [primary, other])
      assert.doesNotMatch(
        await node.shell.exec('drbdadm cstate arkvory'),
        /StandAlone/,
        'no split brain',
      );
    await writes(api, 201);
    return { loser: loser.name, ...(await settle(api, await load.stop())) };
  },
};

export const fencingFailure = {
  name: 'fencing fails: no failover until fencing works again',
  async run({ cluster, api }) {
    const lost = await active(cluster);
    const [survivor] = await standbys(cluster);
    await setFencing(false);
    try {
      await powerOff(lost);
      // Long enough for Pacemaker to have failed over had it not required fencing.
      await new Promise((resolve) => setTimeout(resolve, 90000));
      // Until the lost node is fenced, Pacemaker still counts the group as running there.
      assert.ok(
        !(await activeNodes(cluster)).includes(survivor.name),
        'no failover while the lost node is not fenced',
      );
      assert.equal((await api.ready()).status, 0);
      const status = await survivor.shell.exec('pcs status --full');
      assert.ok(fencingFailureEvidence(status, lost.name, survivor.name), status);
    } finally {
      await setFencing(true);
    }
    // The operator repaired fencing and clears its history: Pacemaker fences and fails over.
    await survivor.shell.exec(`pcs stonith history cleanup ${lost.name} && pcs resource cleanup`);
    await until(
      async () => (await activeNodes(cluster)).join() === survivor.name,
      `failover to ${survivor.name}`,
      600000,
    );
    await rejoin(cluster, lost);
    await complete(cluster);
    await writes(api, 201);
  },
};

/**
 * Holds the worker down for 20 s when it starts, behind a unit of the stand, so that a Pacemaker
 * monitor (every 15 s) sees it stopped during the update. By chance one update in a dozen was
 * caught that way: Pacemaker then restarted a healthy group while the installer was finishing,
 * and the node ended fenced (ADR 0072, addendum 2026-12-22). The files are under /run: they are
 * never copied to the volume and do not outlive a restart. Returns what removes them.
 */
async function holdWorker(node) {
  const units = '/run/systemd/system';
  const dropIn = `${units}/arkvory-worker.service.d`;
  await node.shell.exec(
    `mkdir -p ${dropIn} && ` +
      `printf '[Service]\\nType=oneshot\\nExecStart=/bin/sleep 20\\n' > ${units}/stand-hold.service && ` +
      `printf '[Unit]\\nWants=stand-hold.service\\nAfter=stand-hold.service\\n' > ${dropIn}/90-stand.conf && ` +
      'systemctl daemon-reload',
  );
  return () =>
    node.shell.exec(
      `rm -f ${units}/stand-hold.service ${dropIn}/90-stand.conf && systemctl daemon-reload`,
    );
}

/** An update that a monitor caught midway leaves the group running: Pacemaker restarts nothing. */
async function updateUnderMonitor(primary) {
  const since = (await primary.shell.exec('date +%s')).trim();
  const release = await holdWorker(primary);
  try {
    await dpkg(primary, '-i /stand/next.deb');
  } finally {
    await release();
  }
  await primary.shell.exec('crm_resource --wait --timeout 120s');
  const events = await primary.shell.exec(
    `journalctl -u pacemaker --since @${since} --no-pager -o short-precise | grep -E 'not running|stop operation' || true`,
  );
  step(`Pacemaker during the update:\n${events}`);
  assert.ok(
    /monitor operation for arkvory-worker on \S+: not running/.test(events),
    'a monitor saw the worker stopped during the update',
  );
  assert.ok(!/stop operation/.test(events), 'Pacemaker stops nothing after an update');
  await primary.shell.exec('systemctl is-active arkvory-update.timer');
}

export const updateAndSwitchover = {
  name: 'release update in the cluster, then a planned switchover',
  async run({ cluster, api, next }) {
    const before = writer(api, 'before-update');
    await acknowledgedSome(before);
    const kept = await before.stop();
    const primary = await active(cluster);
    for (const node of cluster.data) await node.shell.copy(next.path, '/stand/next.deb');
    // Standby nodes only take the package files: the release lives on the volume.
    for (const node of await standbys(cluster)) await dpkg(node, '-i /stand/next.deb');
    // The volume holds the Node.js of an earlier installer: the package replaces it in a second
    // stop of its own (ADR 0101), so Pacemaker hands the group over twice in a row.
    const node = `${ROOT}/runtime/node`;
    await primary.shell.copy(next.olderNode, `${node}.gate`);
    await primary.shell.exec(`chmod 0755 ${node}.gate && mv -f ${node}.gate ${node}`);
    await updateUnderMonitor(primary);
    const shipped = await primary.shell.exec('/usr/lib/proanima-arkvory/node --version');
    assert.equal(await primary.shell.exec(`${node} --version`), shipped);
    // A service left on the replaced file shows it as deleted, and needrestart would restart it.
    for (const unit of ['arkvory-database', 'arkvory-replica', 'arkvory-api']) {
      const pid = `$(systemctl show ${unit} -p MainPID --value)`;
      assert.equal((await primary.shell.exec(`readlink /proc/${pid}/exe`)).trim(), node, unit);
    }
    const installation = JSON.parse(await primary.shell.exec(`cat ${ROOT}/installation.json`));
    assert.equal(installation.current.version, next.version);
    const managed = await primary.shell.tryExec(
      'crm_resource --resource arkvory --meta --get-parameter is-managed',
    );
    assert.ok(!managed.ok || !managed.output.includes('false'), 'Pacemaker manages Arkvory again');
    const [target] = await standbys(cluster);
    const boot = await bootId(primary);
    await primary.shell.exec(`arkvory cluster-switchover --root ${ROOT} --to ${target.name}`);
    assert.equal((await active(cluster)).name, target.name);
    assert.equal(await bootId(primary), boot, 'a planned switchover restarts no server');
    assert.equal(await target.shell.exec(`${node} --version`), shipped);
    await writes(api, 201);
    await settle(api, kept);
  },
};

export const fullResync = {
  name: 'full resynchronization of a node under read load',
  async run({ cluster, api }) {
    const load = writer(api, 'resync-source');
    await acknowledgedSome(load);
    const items = (await load.stop()).filter((item) => item.acknowledged);
    const [standby] = await standbys(cluster);
    await standby.shell.exec('drbdadm invalidate arkvory');
    // The whole device is copied again (minutes), so the drop to one copy is observable.
    await until(
      async () => (await volumeOn(await active(cluster))).copies < cluster.data.length,
      'the full resynchronization to start',
      60000,
      500,
    );
    let reads = 0;
    let resynchronizing = true;
    const reading = (async () => {
      while (resynchronizing)
        for (const item of items) {
          assert.deepEqual(await api.read(item), { status: 200, sha256: item.sha256 });
          reads++;
        }
    })();
    try {
      await complete(cluster);
    } finally {
      resynchronizing = false;
    }
    await reading;
    assert.ok(reads > 0);
    await writes(api, 201);
    return { reads };
  },
};

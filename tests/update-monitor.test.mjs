import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initialUpdateSnapshot, monitorUpdates } from '../apps/deploy/dist/update-monitor.js';
import { DeploymentCommandTimeout } from '../apps/deploy/dist/process.js';
import { BackupRequired } from '../apps/deploy/dist/backup-guard.js';
import { readUpdateRequest, readUpdateSnapshot } from '@proanima/arkvory-contracts';

const now = '2026-09-26T03:05:00.000Z';
const release = {
  format: 1,
  version: '1.0.0',
  schema: 15,
  commit: 'a'.repeat(40),
  archiveSha256: 'a'.repeat(64),
  setupSha256: 'b'.repeat(64),
};
const state = {
  format: 1,
  mode: 'systemd',
  engine: 'docker',
  automatic: false,
  pin: null,
  current: release,
};
const next = { ...release, version: '1.1.0', archiveSha256: 'c'.repeat(64) };
function fixture(installation = state, candidate = next) {
  const events = [],
    saved = [];
  const port = {
    save: async (value) => {
      saved.push(structuredClone(value));
    },
    resolve: async () => {
      events.push('check');
      return candidate;
    },
    configure: async (automatic) => {
      events.push(['configure', automatic]);
    },
    apply: async (version, hash) => {
      events.push(['apply', version, hash]);
      return { ...installation, current: candidate };
    },
  };
  return { port, events, saved, snapshot: initialUpdateSnapshot(installation, now) };
}
test('notifications check stable releases while automatic installation is disabled', async () => {
  const f = fixture();
  const result = await monitorUpdates(state, f.snapshot, null, now, f.port);
  assert.deepEqual(f.events, ['check']);
  assert.equal(result.latest.version, next.version);
  assert.deepEqual(readUpdateSnapshot(result), result);
  await monitorUpdates(state, result, null, '2026-09-26T04:05:00.000Z', f.port);
  assert.equal(f.events.length, 1);
});
test('automatic update records intent before installation and honors its UTC window and pin', async () => {
  const enabled = { ...state, automatic: true };
  for (const [installation, at, expected] of [
    [enabled, now, true],
    [enabled, '2026-09-26T02:00:00.000Z', false],
    [{ ...enabled, pin: '1.0.0' }, now, false],
  ]) {
    const f = fixture(installation);
    const result = await monitorUpdates(installation, f.snapshot, null, at, f.port);
    assert.equal(f.events.some(Array.isArray), expected);
    if (expected) {
      assert.equal(result.currentVersion, '1.1.0');
      assert.equal(f.saved.at(-2).phase, 'updating');
      assert.equal(f.saved.at(-2).lastAttemptDay, '2026-09-26');
    }
  }
});
test('automatic installation never retries an unsuccessful attempt in the same day', async () => {
  const enabled = { ...state, automatic: true },
    f = fixture(enabled);
  let attempts = 0;
  f.port.apply = async () => {
    attempts++;
    throw Error('failure');
  };
  const failed = await monitorUpdates(enabled, f.snapshot, null, now, f.port);
  assert.equal(failed.error, 'update_failed');
  const rechecked = await monitorUpdates(
    enabled,
    failed,
    { kind: 'check', id: randomUUID(), expectedRevision: failed.revision },
    now,
    f.port,
  );
  await monitorUpdates(enabled, rechecked, null, now, f.port);
  assert.equal(attempts, 1);
});
test('failed release checks are throttled and cannot trigger installation of stale metadata', async () => {
  const enabled = { ...state, automatic: true },
    f = fixture(enabled);
  f.snapshot.latest = { version: '1.1.0', schema: 15, sha256: next.archiveSha256 };
  f.port.resolve = async () => {
    f.events.push('check');
    throw Error('GitHub unavailable');
  };
  const failed = await monitorUpdates(enabled, f.snapshot, null, now, f.port);
  assert.equal(failed.error, 'check_failed');
  await monitorUpdates(enabled, failed, null, now, f.port);
  assert.deepEqual(f.events, ['check']);
});
test('a schema change installs in the window; a refused backup reports maintenance once a day', async () => {
  const enabled = { ...state, automatic: true },
    candidate = { ...next, schema: 16 };
  const f = fixture(enabled, candidate);
  const result = await monitorUpdates(enabled, f.snapshot, null, now, f.port);
  assert.equal(result.error, null);
  assert.equal(result.currentSchema, 16);
  assert.deepEqual(f.events, ['check', ['apply', '1.1.0', next.archiveSha256]]);
  const refused = fixture(enabled, candidate);
  refused.port.apply = async () => {
    refused.events.push('apply');
    throw new BackupRequired('No backup vault is configured');
  };
  const failed = await monitorUpdates(enabled, refused.snapshot, null, now, refused.port);
  assert.equal(failed.error, 'maintenance_required');
  assert.equal(failed.currentVersion, '1.0.0');
  await monitorUpdates(enabled, failed, null, '2026-09-26T03:35:00.000Z', refused.port);
  assert.deepEqual(refused.events, ['check', 'apply'], 'one attempt per day');
});
test('requests use CAS, preserve selected bytes and acknowledge duplicates without side effects', async () => {
  const f = fixture();
  const snapshot = await monitorUpdates(state, f.snapshot, null, now, f.port);
  const request = {
    kind: 'configure',
    id: randomUUID(),
    expectedRevision: snapshot.revision,
    automatic: true,
    hourUTC: 22,
  };
  const configured = await monitorUpdates(state, snapshot, request, now, f.port);
  assert.equal(configured.hourUTC, 22);
  assert.equal(configured.automatic, true);
  const enabled = { ...state, automatic: true };
  await monitorUpdates(enabled, configured, request, now, f.port);
  assert.equal(f.events.filter(Array.isArray).length, 1);
  const conflict = await monitorUpdates(
    enabled,
    configured,
    { ...request, id: randomUUID() },
    now,
    f.port,
  );
  assert.equal(conflict.error, 'conflict');
  const mismatch = await monitorUpdates(
    state,
    snapshot,
    {
      kind: 'apply',
      id: randomUUID(),
      expectedRevision: snapshot.revision,
      version: next.version,
      sha256: 'd'.repeat(64),
    },
    now,
    f.port,
  );
  assert.equal(mismatch.error, 'update_failed');
  assert.equal(
    f.events.some((e) => Array.isArray(e) && e[0] === 'apply'),
    false,
  );
});
test('uncertain process termination reaches installation lock owner without being acknowledged', async () => {
  const f = fixture(),
    failure = new DeploymentCommandTimeout(false);
  const snapshot = await monitorUpdates(state, f.snapshot, null, now, f.port);
  f.port.apply = async () => {
    throw failure;
  };
  await assert.rejects(
    monitorUpdates(
      state,
      snapshot,
      {
        kind: 'apply',
        id: randomUUID(),
        expectedRevision: snapshot.revision,
        version: next.version,
        sha256: next.archiveSha256,
      },
      now,
      f.port,
    ),
    (error) => error === failure,
  );
  assert.equal(f.saved.at(-1).error, 'recovery_required');
  assert.equal(f.saved.at(-1).lastRequestId, null);
});
test('update commands reject shell fields, prereleases and out-of-range policy values', () => {
  const base = { id: randomUUID(), expectedRevision: 0, kind: 'check' };
  assert.deepEqual(readUpdateRequest(base), base);
  for (const patch of [
    { command: 'shell' },
    { expectedRevision: -1 },
    { kind: 'configure', automatic: true, hourUTC: 24 },
    { kind: 'apply', version: '1.0.0-rc1', sha256: next.archiveSha256 },
  ])
    assert.throws(() => readUpdateRequest({ ...base, ...patch }));
});
test('the hub settings reach the snapshot and an administrator answers the statistics question', async () => {
  const f = fixture();
  const answers = [];
  let hub = { statistics: false, statisticsAsked: null, channel: 'stable' };
  f.port.statistics = async (enabled) => {
    answers.push(enabled);
    hub = { ...hub, statistics: enabled, statisticsAsked: now };
    return hub;
  };
  const first = await monitorUpdates(state, f.snapshot, null, now, f.port, hub);
  assert.equal(first.statistics, false);
  assert.equal(first.statisticsAsked, null, 'the console asks while nobody has answered');
  assert.equal(first.channel, 'stable');
  // Learning the hub settings is not a change: a request queued before still applies.
  assert.equal(first.revision, f.snapshot.revision);
  assert.deepEqual(readUpdateSnapshot(first), first);
  const queued = readUpdateRequest({
    kind: 'configure',
    id: randomUUID(),
    expectedRevision: f.snapshot.revision,
    automatic: false,
    hourUTC: 4,
  });
  const fresh = fixture();
  const applied = await monitorUpdates(state, fresh.snapshot, queued, now, fresh.port, hub);
  assert.equal(applied.error, null);
  assert.equal(applied.hourUTC, 4);
  const yes = readUpdateRequest({
    kind: 'statistics',
    id: randomUUID(),
    expectedRevision: first.revision,
    enabled: true,
  });
  const answered = await monitorUpdates(state, first, yes, now, f.port, hub);
  assert.deepEqual(answers, [true]);
  assert.equal(answered.statistics, true);
  assert.equal(answered.statisticsAsked, now);
  assert.equal(answered.error, null);
  assert.deepEqual(readUpdateSnapshot(answered), answered);
  assert.throws(() => readUpdateRequest({ ...yes, enabled: 'on' }));
  assert.throws(() => readUpdateRequest({ ...yes, automatic: true }));
  // A configure request from an older console: on is no answer, off turns statistics off.
  const configure = (statistics, expectedRevision) =>
    readUpdateRequest({
      kind: 'configure',
      id: randomUUID(),
      expectedRevision,
      automatic: false,
      hourUTC: 3,
      statistics,
    });
  const unasked = fixture();
  unasked.port.statistics = f.port.statistics;
  const echoed = await monitorUpdates(
    state,
    first,
    configure(false, first.revision),
    now,
    unasked.port,
    { statistics: false, statisticsAsked: null, channel: 'stable' },
  );
  assert.deepEqual(answers, [true], 'an echoed off before any answer is no refusal');
  assert.equal(echoed.statisticsAsked, null);
  const off = await monitorUpdates(
    state,
    answered,
    configure(false, answered.revision),
    now,
    f.port,
    hub,
  );
  assert.deepEqual(answers, [true, false]);
  assert.equal(off.statistics, false);
  const on = await monitorUpdates(state, off, configure(true, off.revision), now, f.port, hub);
  assert.deepEqual(answers, [true, false], 'a pre-checked switch is no consent');
  assert.equal(on.statistics, false);
  // A change on the host invalidates a console form like any other setting.
  const host = await monitorUpdates(state, on, null, now, f.port, {
    statistics: true,
    statisticsAsked: now,
    channel: 'beta',
  });
  assert.ok(host.revision > on.revision);
  assert.equal(host.channel, 'beta');
  assert.equal(host.statistics, true);
});
test('the snapshot names the install number while statistics are on, and only then', async () => {
  const [A, B] = ['a', 'b'].map((digit) => `${digit.repeat(8)}-0000-4000-8000-000000000000`);
  const view = (id) => ({
    statistics: id !== null,
    statisticsAsked: now,
    statisticsInstallId: id,
    channel: 'stable',
  });
  const poll = (previous, hub, request = null, port = fixture().port) =>
    monitorUpdates(state, previous, request, now, port, hub);
  const answer = (enabled, expectedRevision) =>
    readUpdateRequest({ kind: 'statistics', id: randomUUID(), expectedRevision, enabled });
  // The snapshot an older updater left: every field but the number.
  const { statisticsInstallId: _, ...older } = view(A);
  const before = await poll(fixture().snapshot, older);
  assert.equal('statisticsInstallId' in before, false);
  assert.deepEqual(readUpdateSnapshot(before), before);
  const first = await poll(before, view(A));
  assert.equal(first.statisticsInstallId, A);
  assert.equal(first.revision, before.revision, 'naming the number is no change of a setting');
  assert.deepEqual(readUpdateSnapshot(first), first);
  // Off: the number leaves the snapshot with the answer.
  const f = fixture();
  f.port.statistics = async (enabled) => view(enabled ? B : null);
  const off = await poll(first, view(A), answer(false, first.revision), f.port);
  assert.deepEqual([off.statistics, off.statisticsInstallId], [false, null]);
  assert.deepEqual(readUpdateSnapshot(off), off);
  assert.doesNotMatch(JSON.stringify(off), new RegExp(A));
  const on = await poll(off, view(null), answer(true, off.revision), f.port);
  assert.equal(on.statisticsInstallId, B);
  // A change on the host, and a failure to turn off: the number stays what the settings hold.
  assert.equal((await poll(on, view(null))).statisticsInstallId, null);
  f.port.statistics = async () => {
    throw new Error('disk full');
  };
  const failed = await poll(on, view(B), answer(false, on.revision), f.port);
  assert.equal(failed.error, 'update_failed');
  assert.deepEqual([failed.statistics, failed.statisticsInstallId], [true, B]);
});
test('a reader takes the install number as an optional field and refuses what is no number', async () => {
  const hub = { statistics: true, statisticsAsked: now, channel: 'stable' };
  const snapshot = await monitorUpdates(state, fixture().snapshot, null, now, fixture().port, hub);
  const id = randomUUID();
  assert.equal(
    readUpdateSnapshot({ ...snapshot, statisticsInstallId: id }).statisticsInstallId,
    id,
  );
  for (const damaged of ['', 'x', 7, id.toUpperCase(), `${id}\n`])
    assert.throws(() => readUpdateSnapshot({ ...snapshot, statisticsInstallId: damaged }));
  // How an older reader meets this field: a field it does not know is dropped, not refused.
  assert.deepEqual(readUpdateSnapshot({ ...snapshot, addedLater: id }), snapshot);
});
test('changing the channel, source or pin invalidates the previously approved release', async () => {
  const active = { ...state, automatic: true };
  const hub = { statistics: false, statisticsAsked: null, channel: 'beta', source: '1'.repeat(64) };
  for (const change of [{ channel: 'stable' }, { source: '2'.repeat(64) }, { pin: '1.0.0' }]) {
    const f = fixture(active);
    const offered = await monitorUpdates(
      active,
      f.snapshot,
      null,
      '2026-09-26T02:50:00.000Z',
      f.port,
      hub,
    );
    f.port.resolve = async () => release;
    const changed = await monitorUpdates({ ...active, ...change }, offered, null, now, f.port, {
      ...hub,
      ...change,
    });
    assert.notEqual(changed.latest?.version, next.version);
    assert.ok(!f.events.some(Array.isArray));
  }
});

test('manual and timed installation revalidate withdrawn or changed bytes, and fail closed offline', async () => {
  for (const manual of [true, false]) {
    for (const replacement of [
      release,
      { ...next, schema: 16 },
      { ...next, archiveSha256: 'd'.repeat(64) },
      null,
    ]) {
      const active = { ...state, automatic: true },
        f = fixture(active);
      const offer = await monitorUpdates(
        active,
        f.snapshot,
        null,
        '2026-09-26T02:50:00.000Z',
        f.port,
      );
      f.port.resolve = async () => {
        if (!replacement) throw Error('offline');
        return replacement;
      };
      const request = manual
        ? {
            id: randomUUID(),
            expectedRevision: offer.revision,
            kind: 'apply',
            version: next.version,
            sha256: next.archiveSha256,
          }
        : null;
      const result = await monitorUpdates(active, offer, request, now, f.port);
      assert.ok(!f.events.some(Array.isArray));
      assert.equal(result.currentVersion, state.current.version);
      if (!replacement) assert.equal(result.error, 'check_failed');
    }
  }
});

test('privacy and schedule changes never reauthorize a stale candidate after a failed check', async () => {
  const active = { ...state, automatic: true },
    f = fixture(active);
  const offer = await monitorUpdates(active, f.snapshot, null, '2026-09-26T02:50:00.000Z', f.port);
  f.port.resolve = async () => {
    throw Error('offline');
  };
  f.port.statistics = async () => ({ statistics: false, statisticsAsked: now, channel: 'stable' });
  const failed = await monitorUpdates(
    active,
    offer,
    { id: randomUUID(), expectedRevision: offer.revision, kind: 'check' },
    now,
    f.port,
  );
  for (const cmd of [
    { kind: 'statistics', enabled: false },
    { kind: 'configure', automatic: true, hourUTC: 3 },
  ]) {
    const configured = await monitorUpdates(
      active,
      failed,
      { ...cmd, id: randomUUID(), expectedRevision: failed.revision },
      now,
      f.port,
    );
    assert.equal(configured.error, 'check_failed');
    assert.equal(configured.latest, null);
    await monitorUpdates(active, configured, null, now, f.port);
    assert.ok(!f.events.some((e) => Array.isArray(e) && e[0] === 'apply'));
  }
});
test('approval binds the schema and the UTC window as well as the version and archive', async () => {
  const active = { ...state, automatic: true };
  const f = fixture(active);
  const args = [];
  f.port.apply = async (...fields) => {
    args.push(fields);
    return { ...active, current: next };
  };
  await monitorUpdates(active, f.snapshot, null, now, f.port);
  assert.deepEqual(args, [[next.version, next.archiveSha256, next.schema, '2026-09-26T03']]);
});

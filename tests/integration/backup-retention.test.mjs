import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { BackupFailure } from '@proanima/arkvory-domain';
import { appendFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { BackupAgent, CaptureBackup } from '@proanima/arkvory-application';
import {
  FileVault,
  PostgresAgentLease,
  PostgresBackupCatalog,
  PostgresBackupPlan,
  PostgresBackupRequests,
  PostgresVaultLock,
} from '@proanima/arkvory-infrastructure';
import {
  captureDependencies,
  openCaptureSource,
  sourceConfig,
} from '../../apps/backup/dist/index.js';
import { createServer } from '../../apps/api/dist/index.js';
import { setup, base } from './fixture.mjs';
import {
  publish,
  runBackup,
  scratch,
  sourceEnv,
  temporaryDatabase,
  override,
} from './backup-fixture.mjs';
import { verifiedBackup } from '../../apps/deploy/dist/backup-guard.js';
import { localBackupControl } from '../../apps/deploy/dist/backup-probe.js';
import { api, requests, savePlan, startAgent, eventually } from './backup-agent-fixture.mjs';

const never = { throwIfAborted() {} };

// Drive one real agent step at a time and release the lease between runs to place faults
// and policy changes at the precise boundaries of the queued jobs.
async function fixture(t, encrypted) {
  const f = await setup(t);
  const item = await publish(f);
  const root = await scratch(t, 'retention', 'vault');
  const identity = { vaultId: randomUUID(), createdAt: new Date().toISOString() };
  const keys = encrypted ? await FileVault.initializeEncrypted(root, identity) : null;
  if (!keys) await FileVault.initialize(root, identity);
  const pool = f.catalog.pool;
  const { storage_id: sourceInstanceId } = (
    await pool.query('SELECT storage_id FROM arkvory_storage_identity')
  ).rows[0];
  const config = sourceConfig(sourceEnv(f));
  async function run(work, interpose = (port) => port) {
    const vault = await FileVault.open(
      root,
      undefined,
      keys ? { read: async () => keys.agentKey } : undefined,
    );
    const leases = new PostgresAgentLease(pool, {
      owner: randomUUID(),
      leaseSeconds: 60,
      version: 'test',
    });
    const lease = await leases.acquire(async () => ({
      vaultId: identity.vaultId,
      vaultConfigured: true,
      vaultAvailable: true,
      vaultEncrypted: encrypted,
      freeBytes: null,
      totalBytes: null,
      lastError: null,
    }));
    const agent = new BackupAgent({
      queue: new PostgresBackupRequests(pool),
      plan: new PostgresBackupPlan(pool),
      catalog: new PostgresBackupCatalog(pool),
      vault: interpose(vault),
      lock: new PostgresVaultLock(pool),
      sourceInstanceId,
      clock: Date.now,
      next: randomUUID,
      capture: {
        async run(key, started) {
          const source = await openCaptureSource(config);
          try {
            const deps = captureDependencies(source, vault, {
              config,
              release: { version: 'test', commit: null },
            });
            const result = await new CaptureBackup(deps).run(key);
            started(result.jobId);
            return result;
          } finally {
            await source.close();
          }
        },
      },
    });
    try {
      await agent.reconcile(lease, never);
      await work(
        async (expected = 'worked') => assert.equal(await agent.step(lease, never), expected),
        vault,
      );
    } finally {
      await leases.release(lease);
    }
  }
  async function captures(n) {
    for (let i = 1; i <= n; i++)
      assert.equal((await api(f, 'POST', '/runs', { key: 'run-' + i })).status, 202);
    await run(async (step) => {
      for (let i = 0; i < n; i++) await step();
    });
    const ids = (await requests(f, "kind='capture'")).map((r) => r.point_id);
    assert.ok(ids.every(Boolean));
    // Keep the experiment deterministic even across midnight.
    for (const [index, id] of ids.entries())
      await pool.query(
        "UPDATE arkvory_backup_points SET snapshot_at='2026-10-10 12:00Z'::timestamptz + make_interval(hours=>$2) WHERE id=$1",
        [id, index],
      );
    return ids;
  }
  async function restore(id) {
    const db = await temporaryDatabase(t);
    const storage = await scratch(t, 'retention', 'restore');
    const extra = [];
    if (keys) {
      const kit = await scratch(t, 'retention', 'kit.txt');
      await writeFile(kit, keys.recoveryKey);
      extra.push('--key-file', kit);
    }
    const result = await runBackup(
      ['restore', '--vault', root, '--point', id, '--storage', storage, ...extra, '--yes'],
      { ARKVORY_RESTORE_DATABASE_URL: db.url },
    );
    assert.equal(result.code, 0, result.stderr + result.stdout);
    const app = await createServer({ ...f.config, databaseUrl: db.url, dataDirectory: storage });
    db.release(() => app.close());
    const got = await app.inject({
      url: base + '/artifacts/' + item.id + '/content',
      headers: f.headers,
    });
    assert.equal(got.statusCode, 200);
    assert.deepEqual(got.rawPayload, item.bytes);
  }
  return { f, root, pool, run, captures, restore };
}

test('schema guard uses the live API to pin the fresh verified point before handing off to migration', async (t) => {
  const { f, root, captures } = await fixture(t, false);
  const [initial] = await captures(1);
  const installation = await scratch(t, 'retention', 'installation');
  const config = join(installation, 'config');
  await mkdir(config, { recursive: true });
  const { port } = new URL(await f.listen());
  await writeFile(
    join(config, 'runtime.json'),
    JSON.stringify({ ARKVORY_HOST: '127.0.0.1', ARKVORY_PORT: port }),
  );
  await writeFile(join(config, 'bootstrap-token.txt'), f.headers.authorization.slice(7), {
    mode: 0o600,
  });
  const control = localBackupControl(installation, { mode: 'native' });
  const agent = startAgent(f, root);
  try {
    await eventually(() => agent.has('backup.catalog.reconciled'), 'agent running');
    const guard = await verifiedBackup(control, 'update-guard', {
      intervalMs: 50,
      timeoutMs: 60000,
      now: Date.now,
    });
    assert.notEqual(guard.pointId, initial);
    assert.equal(guard.vaultId, (await control.status()).vault.id);
    const actual = (await control.points()).find((p) => p.id === guard.pointId);
    assert.ok(actual.pinned && actual.verifiedAt && !actual.verifyError);
    assert.equal(actual.snapshotAt, guard.snapshotAt);
    const job = await control.run('next-capture');
    await eventually(async () => {
      const rows = await requests(f);
      return (
        rows.some((r) => r.id === job.id && r.state === 'done') &&
        rows.every((r) => r.state === 'done')
      );
    }, 'capture and retention');
    const vault = await FileVault.open(root);
    assert.ok(await vault.point(guard.pointId));
    assert.equal((await control.points()).find((p) => p.id === guard.pointId).pinned, true);
  } finally {
    await agent.stop();
  }
});

test('a policy change before POST or after 202 cannot enlarge the confirmed deletion', async (t) => {
  const { f, run, captures, pool } = await fixture(t, false);
  const secondKey = randomUUID() + randomUUID();
  f.config.keys.push({
    sha256: createHash('sha256').update(secondKey).digest('hex'),
    principal: { ...f.config.keys[0].principal, id: 'second-admin' },
  });
  await f.restart();
  const second = { ...f, headers: { authorization: 'Bearer ' + secondKey } };
  const [a, b, c] = await captures(3);
  const pin = async (id, pinned) =>
    assert.equal(
      (await api(f, 'PUT', '/points/' + id + '/pin', { payload: { pinned } })).status,
      200,
    );
  const preview = async () => (await api(f, 'GET', '/retention/preview')).body;
  const apply = (selected, key) =>
    api(f, 'POST', '/retention/apply', { key, payload: { previewHash: selected.previewHash } });
  for (const id of [a, b, c]) {
    await pin(id, true);
    await api(f, 'POST', '/points/' + id + '/verify', { key: 'verify-' + id });
  }
  await run(async (step) => {
    for (let i = 0; i < 9; i++) await step();
  });
  for (const id of [a, b, c]) await pin(id, false);
  await pool.query(
    "UPDATE arkvory_backup_points SET snapshot_at=snapshot_at-interval '1 day' WHERE id<>$1",
    [c],
  );
  const current = await preview();
  assert.deepEqual(current.delete, [{ id: a }]);
  const narrow = { retention: { daily: 1, weekly: 0, monthly: 0 } };
  const original = { retention: { daily: 7, weekly: 4, monthly: 6 } };
  await savePlan(second, narrow);
  assert.equal((await apply(current, 'stale')).status, 409);
  await savePlan(f, original);
  assert.equal((await apply(current, 'same-ids-new-revision')).status, 409);
  const selected = await preview();
  const accepted = await apply(selected, 'late-change');
  assert.equal(accepted.status, 202);
  await savePlan(second, narrow);
  assert.equal((await apply(selected, 'late-change')).body.id, accepted.body.id);
  assert.equal((await apply(await preview(), 'late-change')).body.reason, 'idempotency_mismatch');
  await run(async (step, vault) => {
    await step();
    assert.equal((await requests(f, "kind='retention'")).at(-1).error_code, 'revision_mismatch');
    assert.equal((await vault.listing()).committed.length, 3);
  });
  await savePlan(f, original);
  const changed = await preview();
  await pin(a, true);
  assert.equal((await apply(changed, 'changed-ids')).status, 409);
  await pin(a, false);
  assert.equal((await apply(await preview(), 'confirmed')).status, 202);
  // Persist the marks, lose the vault before unlink, and let another generation resume it.
  await run(
    (step) => step('idle'),
    (vault) =>
      override(vault, {
        async forget() {
          throw new BackupFailure('unavailable', 'simulated mount failure');
        },
      }),
  );
  assert.equal((await requests(f, "kind='retention'")).at(-1).state, 'queued');
  await savePlan(second, narrow);
  await run(async (step, vault) => {
    await step();
    assert.equal((await requests(f, "kind='retention'")).at(-1).state, 'done');
    assert.equal(await vault.point(a), null);
    assert.ok(await vault.point(b));
    assert.ok(await vault.point(c));
  });
});

test('a late pin rolls back every mark in the batch, then a damaged replacement vetoes deletion', async (t) => {
  const { f, run, captures, root } = await fixture(t, false);
  const [a, b, c] = await captures(3);
  const pin = async (id, pinned) =>
    assert.equal(
      (await api(f, 'PUT', '/points/' + id + '/pin', { payload: { pinned } })).status,
      200,
    );
  await pin(a, true);
  await run(async (step) => {
    for (let i = 0; i < 5; i++) await step();
  });
  await pin(a, false);
  const preview = async () => (await api(f, 'GET', '/retention/preview')).body;
  assert.equal((await preview()).delete.length, 2);
  await run(
    (step) => step(),
    (vault) =>
      override(vault, {
        async checkInventories(...args) {
          await vault.checkInventories(...args);
          await pin(b, true);
        },
      }),
  );
  assert.equal((await requests(f, "kind='retention'")).at(-1).error_code, 'revision_mismatch');
  assert.equal((await api(f, 'GET', '/points')).body.items.length, 3);
  await pin(b, false);
  const replacement = join(root, 'points', c, 'tables', 'arkvory_uploads.ndjson');
  await appendFile(replacement, 'x');
  const payload = { previewHash: (await preview()).previewHash };
  assert.equal(
    (await api(f, 'POST', '/retention/apply', { key: 'replacement', payload })).status,
    202,
  );
  await run(async (step, vault) => {
    await step();
    assert.equal((await requests(f, "kind='retention'")).at(-1).error_code, 'integrity_mismatch');
    assert.equal((await vault.listing()).committed.length, 3);
  });
});

for (const encrypted of [false, true]) {
  const mode = encrypted ? 'encrypted' : 'plain';
  test(
    mode + ' retention cannot replace a verified point by an unchecked, damaged one',
    async (t) => {
      const { f, run, captures, root, restore } = await fixture(t, encrypted);
      const [a, b] = await captures(2);
      await run(async (step) => {
        await step();
      }); // verify A, stop before its retention
      await appendFile(join(root, 'points', b, 'tables', 'arkvory_uploads.ndjson'), 'x');
      const preview = (await api(f, 'GET', '/retention/preview')).body;
      await run(async (step, vault) => {
        await step(); // retention A
        assert.ok(await vault.point(a), 'A was removed before verification of B');
        assert.deepEqual(
          preview.keep.map((row) => row.id),
          [a],
        );
        assert.deepEqual(preview.delete, []);
        await step(); // verify B
        await step(); // retention B
        const checks = await requests(f, "kind='verify'");
        assert.deepEqual(
          checks.map((row) => row.state),
          ['done', 'failed'],
        );
        assert.ok(await vault.point(a));
      });
      await restore(a);
    },
  );

  test(
    mode + ' damaged manifest blocks all fresh forget decisions before the first deletion',
    async (t) => {
      const { f, run, captures, root, restore } = await fixture(t, encrypted);
      const ids = await captures(4);
      // Verify all four while holding each one pinned.
      for (const id of ids)
        await api(f, 'PUT', '/points/' + id + '/pin', { payload: { pinned: true } });
      await run(async (step) => {
        for (let i = 0; i < 7; i++) await step();
      });
      for (const id of ids.slice(1))
        await api(f, 'PUT', '/points/' + id + '/pin', { payload: { pinned: false } });
      await writeFile(join(root, 'points', ids[3], 'manifest.json'), '{}');
      await run(async (step, vault) => {
        await step();
        const last = (await requests(f, "kind='retention'")).at(-1);
        assert.equal(last.error_code, 'invalid_manifest');
        const listing = await vault.listing();
        assert.deepEqual(listing.committed.map((p) => p.pointId).sort(), ids.slice(0, 3).sort());
        assert.deepEqual(listing.damaged, [ids[3]]);
      });
      await restore(ids[1]);
    },
  );
}

// The contents of a point with a real database: which tables each schema has, how points of the
// releases before come back, and what a restore changes in the rows. The lists themselves are held
// by tests/backup-tables.test.mjs, their agreement with the newest schema by backup-schema.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import {
  MINIMUM_RESTORE_SCHEMA,
  PostgresRestoreDatabase,
  PostgresSnapshotSource,
  RESTORE_NORMALIZATION_VERSION,
  SCHEMA_VERSION,
  defaultSnapshotOptions,
  excludedTables,
  exportedTables,
  migrate,
  presentTablesQuery,
  tablesAt,
} from '@proanima/arkvory-infrastructure';
import { api, eventually, requests } from './backup-agent-fixture.mjs';
import { setup } from './fixture.mjs';
import { emptySchema } from './schema-fingerprint.mjs';
import {
  newVault,
  publish,
  record,
  runBackup,
  scratch,
  sourceEnv,
  temporaryDatabase,
} from './backup-fixture.mjs';

const never = { throwIfAborted() {} };
const names = (tables) => tables.map((table) => table.name);

/** Every counter has a number of its own, so one that takes the place of another is seen. */
const counters = {
  cancelledUploads: 6,
  failedJobs: 5,
  droppedPromotions: 4,
  revokedTokens: 2,
  revokedServiceKeys: 3,
  // One cleanup policy and six storage policies.
  disabledPolicies: 7,
};

const ids = (count) => Array.from({ length: count }, () => randomUUID());
const policy = (enabled) => JSON.stringify({ enabled, note: 'kept' });

/** Rows in flight at T, written with the columns of the oldest schema a restore takes. */
async function seed(pool) {
  const insert = (sql, values) => pool.query(`INSERT INTO ${sql}`, values);
  const pending = ids(counters.cancelledUploads);
  const cancelled = ids(2);
  for (const id of [...pending, ...cancelled])
    await insert(
      `arkvory_uploads(id,repository,owner,idempotency_key,descriptor,size,status,created_at,cancelled_at)
       VALUES($1,'releases','ci',$1::uuid::text,'{}',10,$2,now(),$3)`,
      pending.includes(id) ? [id, 'pending', null] : [id, 'cancelled', '2026-01-02T03:04:05Z'],
    );
  for (const [index, state] of ['queued', 'queued', 'queued', 'running', 'running'].entries())
    await insert(
      `arkvory_jobs(id,repository,upload_id,owner,status,lease_until)
       VALUES($1,'releases',$2,'ci',$3,now()+interval '1 hour')`,
      [randomUUID(), pending[index], state],
    );
  await insert(
    `arkvory_jobs(id,repository,upload_id,owner,status) VALUES($1,'releases',$2,'ci','completed')`,
    [randomUUID(), cancelled[0]],
  );
  const copies = [
    ...pending.slice(0, counters.droppedPromotions).map((id) => [id, 'pending']),
    [cancelled[0], 'published'],
  ];
  for (const [id, state] of copies)
    await insert(
      `arkvory_promotions(target_artifact_id,source_artifact_id,source_repository,target_repository,mode,state)
       VALUES($1,$2,'releases','stable','copy',$3)`,
      [id, cancelled[1], state],
    );
  const user = randomUUID();
  await insert('arkvory_users(id,name,password_salt,password_hash) VALUES($1,$2,$3,$4)', [
    user,
    'seeded',
    'a'.repeat(32),
    'b'.repeat(128),
  ]);
  for (const [index, revoked] of [null, null, '2026-01-02T03:04:05Z'].entries())
    await insert(
      `arkvory_user_tokens(id,user_id,name,token_hash,token_prefix,expires_at,revoked_at)
       VALUES($1,$2,$3,$4,'ark',now()+interval '1 day',$5)`,
      [randomUUID(), user, `token ${index}`, String(index).repeat(64), revoked],
    );
  const account = randomUUID();
  await insert(`arkvory_service_accounts(id,name,bindings) VALUES($1,'seeded','[]')`, [account]);
  const keys = ids(4);
  for (const [index, state] of ['pending', 'active', 'active', 'revoked'].entries())
    await insert(
      `arkvory_api_keys(id,account_id,name,secret_hash,bindings,state,expires_at,issued_by,idempotency_key,fingerprint)
       VALUES($1,$2,'key',$3,'[]',$4,now()+interval '1 day','ci',$1::uuid::text,$3)`,
      [keys[index], account, String(index + 4).repeat(64), state],
    );
  // Far in the future: the server of the last test must not run these policies itself.
  for (const [repository, enabled] of [
    ['cleaned', true],
    ['untouched', false],
  ])
    await insert(
      `arkvory_cleanup_settings(repository,revision,policy,next_run_at)
       VALUES($1,3,$2,now()+interval '9 days')`,
      [repository, policy(enabled)],
    );
  for (const [repository, enabled] of [
    ...['a', 'b', 'c', 'd', 'e', 'f'].map((name) => [name, true]),
    ['untouched', false],
  ])
    await insert(
      `arkvory_storage_policies(repository,revision,policy,authorizer_key_id,next_run_at)
       VALUES($1,5,$2,$3,now()+interval '9 days')`,
      [repository, policy(enabled), keys[1]],
    );
  return { published: cancelled[0] };
}

/** The description of a point as it lies in the vault. */
const readManifest = async (vault, pointId) =>
  JSON.parse(await readFile(join(vault, 'points', pointId, 'manifest.json'), 'utf8'));

/** The rows a restore changes, as it has to leave them. */
async function assertNormalized(pool, { published }, { pointId, storageId }) {
  const rows = async (sql, values) => (await pool.query(sql, values)).rows;
  assert.deepEqual(
    await rows('SELECT target_artifact_id AS id, state FROM arkvory_promotions'),
    [{ id: published, state: 'published' }],
    'only the copies that were not finished are gone',
  );
  const off = { enabled: false, note: 'kept' };
  assert.deepEqual(
    await rows('SELECT repository, revision, policy FROM arkvory_storage_policies ORDER BY 1'),
    [
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((repository) => ({
        repository,
        revision: 6,
        policy: off,
      })),
      { repository: 'untouched', revision: 5, policy: off },
    ],
  );
  assert.deepEqual(
    await rows('SELECT repository, revision, policy FROM arkvory_cleanup_settings ORDER BY 1'),
    [
      { repository: 'cleaned', revision: 4, policy: off },
      { repository: 'untouched', revision: 3, policy: off },
    ],
  );
  assert.deepEqual(
    await rows(`SELECT status, error_code, lease_until IS NULL AS free, count(*)::int AS n
      FROM arkvory_jobs GROUP BY 1,2,3 ORDER BY 1`),
    [
      { status: 'completed', error_code: null, free: true, n: 1 },
      { status: 'failed', error_code: 'conflict', free: true, n: counters.failedJobs },
    ],
  );
  assert.deepEqual(
    await rows(`SELECT actor, action, target, outcome, details FROM arkvory_security_audit
      WHERE action='backup.restored'`),
    [
      {
        actor: 'backup-restore',
        action: 'backup.restored',
        target: pointId,
        outcome: 'success',
        details: { normalization: RESTORE_NORMALIZATION_VERSION, ...counters },
      },
    ],
  );
  const identity = await rows('SELECT storage_id::text AS id FROM arkvory_storage_identity');
  if (storageId) assert.deepEqual(identity, [{ id: storageId }]);
}

test('a point of every schema holds the tables its migrations create and no other', async (t) => {
  const pool = await emptySchema(t);
  const left = new Set(names(excludedTables));
  for (let schema = MINIMUM_RESTORE_SCHEMA; schema <= SCHEMA_VERSION; schema++) {
    await migrate(pool, { upTo: schema });
    const present = names((await pool.query(presentTablesQuery)).rows);
    assert.deepEqual(
      names(tablesAt(schema)).sort(),
      present.filter((name) => !left.has(name)).sort(),
      `schema ${schema}`,
    );
  }
});

/** The schemas whose points differ in their tables, and the newest one. */
function distinctSchemas() {
  const found = [];
  for (let schema = MINIMUM_RESTORE_SCHEMA; schema <= SCHEMA_VERSION; schema++)
    if (schema === SCHEMA_VERSION || tablesAt(schema).length !== tablesAt(schema - 1).length)
      found.push(schema);
  return found;
}

/** A point of `schema` as its release wrote it, listed backwards: the order of loading is ours. */
async function pointOf(pool, schema, read) {
  const tables = [];
  for (const { name, key } of tablesAt(schema)) {
    const lines = (
      await pool.query(
        `SELECT row_to_json(t)::text AS line FROM ${name} t ORDER BY ${key.join(', ')}`,
      )
    ).rows.map((row) => row.line);
    tables.unshift({
      name,
      rows: lines.length,
      lines: async function* () {
        read.push(name);
        yield* lines;
      },
    });
  }
  return tables;
}

test('points of the releases before load in the order of the list and are normalized alike', async (t) => {
  const source = await emptySchema(t);
  await migrate(source, { upTo: MINIMUM_RESTORE_SCHEMA });
  const seeded = await seed(source);
  for (const schema of distinctSchemas()) {
    await migrate(source, { upTo: schema });
    const read = [];
    const tables = await pointOf(source, schema, read);
    const pool = await emptySchema(t);
    const target = new PostgresRestoreDatabase(pool);
    await target.prepare(schema);
    const point = { pointId: randomUUID(), storageId: randomUUID() };
    const loaded = await target.load(
      { ...point, schemaVersion: schema, restoredAt: '2026-12-24T00:00:00.000Z', tables },
      never,
    );
    const rows = tables.reduce((sum, table) => sum + table.rows, 0);
    // The order of the fields is the order of the report and of the log record.
    assert.equal(JSON.stringify(loaded), JSON.stringify({ ...counters, rows }), `schema ${schema}`);
    const order = tablesAt(schema);
    assert.deepEqual(
      read,
      [...names(order), ...names(order.filter((table) => table.deferred))],
      `schema ${schema}`,
    );
    await target.finish();
    await assertNormalized(pool, seeded, point);
  }
});

test('capture holds the tables of every owner against a schema change', async (t) => {
  const pool = await emptySchema(t);
  await migrate(pool);
  const snapshots = new PostgresSnapshotSource(pool, {
    ...defaultSnapshotOptions,
    lockTimeoutMs: 20,
  });
  const holder = await pool.connect();
  try {
    for (const { name } of exportedTables) {
      await holder.query('BEGIN');
      await holder.query(`LOCK TABLE ${name} IN ACCESS EXCLUSIVE MODE`);
      await assert.rejects(snapshots.open(never), { code: 'busy' }, name);
      await holder.query('ROLLBACK');
    }
  } finally {
    holder.release(true);
  }
  await pool.query('DROP TABLE arkvory_tree_entries');
  await assert.rejects(snapshots.open(never), {
    code: 'schema_mismatch',
    message: 'Exported table is missing',
  });
});

test('arkvory-backup commits no point while a table is in no list', async (t) => {
  const f = await setup(t);
  await publish(f);
  const { path: vault } = await newVault(t);
  await f.catalog.pool.query('CREATE TABLE arkvory_zz_later(id integer)');
  await f.catalog.pool.query('CREATE TABLE arkvory_oci_later(id integer)');
  const refused = await runBackup(['capture', '--vault', vault], sourceEnv(f));
  assert.equal(refused.code, 3, refused.stdout);
  const failed = record(refused, 'backup.failed');
  assert.equal(failed.errorCode, 'unknown_table');
  // Whoever added the tables reads in the log which ones stopped the backup.
  assert.equal(failed.unknownTables, 'arkvory_oci_later, arkvory_zz_later');
  assert.match(refused.stderr, /unknownTables/);
  await assert.rejects(new PostgresSnapshotSource(f.catalog.pool).open(never), {
    code: 'unknown_table',
    message: 'Unregistered table: arkvory_oci_later, arkvory_zz_later',
  });
  const listed = await runBackup(['list', '--vault', vault]);
  assert.equal(record(listed, 'backup.point'), undefined, listed.stdout);
});

test('a point written by arkvory-backup describes its tables, and its restore reports each counter', async (t) => {
  const f = await setup(t);
  await publish(f);
  const seeded = await seed(f.catalog.pool);
  const { path: vault } = await newVault(t);
  const captured = await runBackup(['capture', '--vault', vault], sourceEnv(f));
  assert.equal(captured.code, 0, captured.stdout + captured.stderr);
  const { pointId } = record(captured, 'backup.capture.completed');
  const manifest = await readManifest(vault, pointId);
  assert.equal(manifest.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(names(manifest.tables), names(exportedTables));
  assert.deepEqual(manifest.excludedTables, excludedTables);
  assert.deepEqual(Object.keys(manifest), [
    ...['format', 'version', 'pointId', 'jobId', 'vaultId', 'sourceInstanceId', 'release'],
    ...['schemaVersion', 'postgresMajor', 'snapshot', 'startedAt', 'completedAt'],
    ...['inventory', 'tables', 'excludedTables', 'pendingUploads'],
  ]);

  const database = await temporaryDatabase(t);
  const storage = await scratch(t, 'restore', 'storage');
  const report = join(storage, '..', 'report.json');
  const restored = await runBackup(
    [
      ...['restore', '--vault', vault, '--point', pointId, '--storage', storage],
      ...['--yes', '--report', report],
    ],
    { ARKVORY_RESTORE_DATABASE_URL: database.url },
  );
  assert.equal(restored.code, 0, restored.stdout + restored.stderr);
  const completed = record(restored, 'backup.restore.completed');
  assert.deepEqual(
    Object.fromEntries(Object.keys(counters).map((name) => [name, completed[name]])),
    counters,
  );
  const document = JSON.parse(await readFile(report, 'utf8'));
  assert.equal(JSON.stringify(document.normalization), JSON.stringify(counters));
  assert.equal(document.normalizationVersion, RESTORE_NORMALIZATION_VERSION);
  assert.equal(document.tables, exportedTables.length);
  const pool = new Pool({ connectionString: database.url, max: 1 });
  database.release(() => pool.end());
  await assertNormalized(pool, seeded, { pointId });
});

test('the service that makes the copies of an installation writes the same tables', async (t) => {
  const f = await setup(t);
  await publish(f);
  const { path: vault } = await newVault(t);
  assert.equal((await api(f, 'POST', '/runs', { key: 'service' })).status, 202);
  const service = spawn(process.execPath, ['apps/backup/dist/main.js', 'agent'], {
    env: {
      ...process.env,
      ...sourceEnv(f, { ARKVORY_BACKUP_VAULT: vault, ARKVORY_BACKUP_POLL_SECONDS: '1' }),
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const closed = once(service, 'close');
  let log = '';
  service.stdout.on('data', (chunk) => (log += chunk));
  try {
    const run = await eventually(async () => {
      assert.equal(service.exitCode, null, log);
      const [request] = await requests(f, "kind='capture' AND state IN ('done','failed')");
      return request;
    }, 'the point of the service');
    assert.equal(run.state, 'done', log);
    const manifest = await readManifest(vault, run.point_id);
    assert.deepEqual(names(manifest.tables), names(exportedTables));
    assert.deepEqual(manifest.excludedTables, excludedTables);
  } finally {
    // The schema of the fixture must outlive every session of the service.
    service.kill();
    await closed;
  }
});

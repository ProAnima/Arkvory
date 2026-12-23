// The SQL of every migration, compared with the reviewed tests/fixtures/migrations.json. Installed
// databases have run the released ones, so an edit would make new and updated installations differ.
// The gate `commits` keeps the released entries of the record itself from changing (ADR 0105).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Pool } from 'pg';
import { SCHEMA_VERSION, migrate } from '@proanima/arkvory-infrastructure';
import { assertBaseline } from './baseline.mjs';

/** A connection to an empty database that records statements instead of running them. */
function recordingClient(statements) {
  return class extends EventEmitter {
    connect(done) {
      queueMicrotask(() => done(null));
    }
    query(sql, values, done) {
      statements.push({ sql, values });
      const rows = sql.includes('pg_try_advisory_lock') ? [{ locked: true }] : [];
      const result = { rows, rowCount: rows.length };
      const callback = typeof values === 'function' ? values : done;
      if (callback) queueMicrotask(() => callback(null, result));
      return Promise.resolve(result);
    }
    end(done) {
      queueMicrotask(() => done?.());
      return Promise.resolve();
    }
  };
}

/** Transactions, locks and questions about the present state are how a migration runs, not what. */
const isStep = (sql) =>
  !/^(BEGIN|COMMIT|SELECT pg_\w*advisory\w*\(.*)$/.test(sql) &&
  !/^SELECT \w+ FROM (arkvory_migrations WHERE version|pg_index WHERE)/.test(sql);

/** Statements up to the one that records a version belong to that version. */
function byVersion(statements) {
  const versions = new Map();
  let pending = [];
  for (const { sql, values } of statements) {
    const text = sql.replace(/\s+/g, ' ').trim();
    if (!isStep(text)) continue;
    pending.push(text);
    const recorded = /INSERT INTO arkvory_migrations\(version\) VALUES\s?\((\d+|\$1)\)/.exec(text);
    if (!recorded) continue;
    const version = recorded[1] === '$1' ? values[0] : Number(recorded[1]);
    assert.ok(!versions.has(version), `migration ${version} is recorded twice`);
    versions.set(version, pending);
    pending = [];
  }
  assert.deepEqual(pending, [], 'every statement belongs to a version');
  return versions;
}

test('the SQL of every migration is the reviewed one', async () => {
  const statements = [];
  const pool = new Pool({ Client: recordingClient(statements) });
  await migrate(pool);
  await pool.end();
  const versions = byVersion(statements);
  assert.deepEqual(
    [...versions.keys()].sort((a, b) => a - b),
    Array.from({ length: SCHEMA_VERSION }, (_, index) => index + 1),
  );
  const record = [...versions].map(([version, sql]) => [
    `migration ${String(version).padStart(3, '0')}`,
    `${sql.length} statements, sha256 ${createHash('sha256').update(sql.join('\n')).digest('hex')}`,
  ]);
  await assertBaseline(
    'migrations',
    Object.fromEntries(record),
    'tests/migration-baseline.test.mjs',
  );
});

// How the tables of Core and of applications become one list. A table that is lost, repeated or put
// in another place on the way there would be missing from points or would not load, so every such
// list is refused before it is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BackupTables,
  excludedTables,
  exportedTables,
  registryBackup,
} from '@proanima/arkvory-infrastructure';
import { normalizeRestore } from '../packages/infrastructure/dist/backup-normalize.js';

const names = (tables) => tables.map((table) => table.name);
const exported = (name) => ({ name, key: ['id'] });
const excluded = (name) => ({ name, reason: 'rebuilt on the target' });
const part = (fields) => ({
  exported: [],
  excluded: [],
  normalization: { dropUnfinished: async () => 0, policyTables: [] },
  ...fields,
});
const refused = (parts, message) =>
  assert.throws(() => new BackupTables(parts), { code: 'unexpected', message });

test('the part of Registry completes the lists; without it its tables are unknown', () => {
  const whole = new BackupTables([registryBackup]);
  assert.deepEqual(whole.exportedTables, exportedTables);
  assert.deepEqual(whole.excludedTables, excludedTables);
  const own = [...registryBackup.exported, ...registryBackup.excluded].flatMap((run) =>
    names(run.tables),
  );
  assert.equal(own.length, 30);
  // A capture stops at the first unknown table, so a lost application is never a smaller point.
  const core = new BackupTables([]);
  assert.deepEqual(
    core.unregisteredTables(names([...exportedTables, ...excludedTables])),
    own.sort(),
  );
  assert.throws(() => core.exportedTable('arkvory_packages'), { code: 'unknown_table' });
  assert.throws(() => whole.exportedTable('arkvory_oci_uploads'), { code: 'unknown_table' });
  assert.equal(whole.exportedTable('arkvory_packages').name, 'arkvory_packages');
});

test('tables of several applications stand after the table they name, in the order of the list', () => {
  const one = part({
    exported: [
      { after: 'arkvory_jobs', tables: [exported('arkvory_one_b')] },
      { after: 'arkvory_users', tables: [exported('arkvory_one_a')] },
      { after: 'arkvory_jobs', tables: [exported('arkvory_one_c')] },
    ],
  });
  const two = part({
    exported: [{ after: 'arkvory_jobs', tables: [exported('arkvory_two')] }],
    excluded: [{ after: 'arkvory_events', tables: [excluded('arkvory_two_cache')] }],
  });
  const core = new BackupTables([]);
  const after = (tables, name) => names(tables).slice(names(tables).indexOf(name) + 1);
  const both = new BackupTables([one, two]);
  assert.deepEqual(after(both.exportedTables, 'arkvory_jobs').slice(0, 3), [
    'arkvory_one_b',
    'arkvory_one_c',
    'arkvory_two',
  ]);
  assert.equal(after(both.exportedTables, 'arkvory_users')[0], 'arkvory_one_a');
  assert.equal(after(both.excludedTables, 'arkvory_events')[0], 'arkvory_two_cache');
  assert.equal(
    after(new BackupTables([two, one]).exportedTables, 'arkvory_jobs')[0],
    'arkvory_two',
  );
  // The tables of Core keep their own order whatever stands between them.
  const own = new Set(names(core.exportedTables));
  assert.deepEqual(
    both.exportedTables.filter((table) => own.has(table.name)),
    core.exportedTables,
  );
});

test('a run that follows no table of Core in its list is refused, not left out', () => {
  const tables = [exported('arkvory_one')];
  const message = (name) => `Backup tables follow a table Core does not list: ${name}`;
  for (const after of ['arkvory_absent', 'arkvory_packages', 'arkvory_events', 'arkvory_one'])
    refused([registryBackup, part({ exported: [{ after, tables }] })], message(after));
  refused(
    [part({ excluded: [{ after: 'arkvory_users', tables: [excluded('arkvory_one')] }] })],
    message('arkvory_users'),
  );
});

test('a table listed twice is refused wherever it stands', () => {
  const message = (name) => `Backup tables are listed twice: ${name}`;
  const runs = (list, after, ...tables) => part({ [list]: [{ after, tables }] });
  refused(
    [registryBackup, registryBackup],
    /^Backup tables are listed twice: arkvory_annotations, /,
  );
  refused(
    [runs('exported', 'arkvory_jobs', exported('arkvory_one'), exported('arkvory_one'))],
    message('arkvory_one'),
  );
  refused([runs('exported', 'arkvory_jobs', exported('arkvory_users'))], message('arkvory_users'));
  refused(
    [
      runs('exported', 'arkvory_jobs', exported('arkvory_one')),
      runs('excluded', 'arkvory_events', excluded('arkvory_one')),
    ],
    message('arkvory_one'),
  );
});

test('a restore adds up what the applications drop and disables their policies after those of Core', async () => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql.replace(/\s+/g, ' ').trim());
      const policies = /^UPDATE "(\w+)" SET policy/.exec(sql)?.[1];
      const rowCount = { arkvory_cleanup_settings: 1, arkvory_one: 10, arkvory_two: 100 }[policies];
      return { rows: [], rowCount: rowCount ?? 0 };
    },
  };
  const drops = (count, ...policyTables) => ({
    dropUnfinished: async (given) => {
      assert.equal(given, client);
      statements.push(`drop ${count}`);
      return count;
    },
    policyTables,
  });
  const result = await normalizeRestore(
    client,
    { pointId: 'point', storageId: 'storage', restoredAt: '2026-12-24T00:00:00.000Z' },
    [drops(2, 'arkvory_one'), drops(30, 'arkvory_two')],
  );
  assert.equal(result.droppedPromotions, 32);
  assert.equal(result.disabledPolicies, 111);
  assert.deepEqual(
    statements.flatMap((sql) => /^(drop \d+|UPDATE "?\w+"?)/.exec(sql)?.[1] ?? []),
    [
      ...['arkvory_uploads', 'arkvory_uploads', 'arkvory_jobs'].map((name) => `UPDATE ${name}`),
      ...['drop 2', 'drop 30'],
      ...['arkvory_user_tokens', 'arkvory_api_keys'].map((name) => `UPDATE ${name}`),
      ...['cleanup_settings', 'one', 'two'].map((name) => `UPDATE "arkvory_${name}"`),
    ],
  );
  await assert.rejects(
    normalizeRestore(client, { restoredAt: '' }, [drops(0, 'arkvory_one; DROP TABLE x')]),
    { code: 'unexpected' },
  );
});

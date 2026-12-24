// What a point holds and what it leaves out, compared with the reviewed
// tests/fixtures/backup-tables.json. The order of both lists is part of every point, the load of a
// restore follows the first one, and a table missing from both is lost data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MINIMUM_RESTORE_SCHEMA,
  PostgresRestoreDatabase,
  RESTORE_NORMALIZATION_VERSION,
  SCHEMA_VERSION,
  excludedTables,
  exportedTables,
  tablesAt,
  unregisteredTables,
} from '@proanima/arkvory-infrastructure';
import { assertBaseline } from './baseline.mjs';

const names = (tables) => tables.map((table) => table.name);

/** One line for each table: the table before it, so the lines hold the order, and its fields. */
function described(list, tables) {
  return tables.map(({ name, ...fields }, index) => [
    `${list} ${name}`,
    `after ${tables[index - 1]?.name ?? 'nothing'}; ${JSON.stringify(fields)}`,
  ]);
}

/** What each schema adds to a point; schemas that add nothing say so as well. */
function additions() {
  const lines = [];
  for (let schema = MINIMUM_RESTORE_SCHEMA - 1; schema <= SCHEMA_VERSION; schema++) {
    const before = new Set(names(tablesAt(schema - 1)));
    const now = names(tablesAt(schema));
    const added = now.filter((name) => !before.has(name));
    lines.push([
      `schema ${schema}`,
      `${now.length} tables; adds ${schema === MINIMUM_RESTORE_SCHEMA ? 'the first of them' : added.join(', ') || 'nothing'}`,
    ]);
  }
  return lines;
}

test('the tables of a point, their order and the reasons to leave a table out are unchanged', async () => {
  await assertBaseline(
    'backup-tables',
    Object.fromEntries([
      ...described('exported', exportedTables),
      ...described('excluded', excludedTables),
      ...additions(),
      ['oldest schema a restore takes', String(MINIMUM_RESTORE_SCHEMA)],
      ['version of the normalization', String(RESTORE_NORMALIZATION_VERSION)],
    ]),
    'tests/backup-tables.test.mjs',
  );
});

test('the tables of an older schema keep the order of the whole list', () => {
  for (let schema = MINIMUM_RESTORE_SCHEMA; schema <= SCHEMA_VERSION; schema++) {
    const chosen = tablesAt(schema);
    assert.deepEqual(
      chosen,
      exportedTables.filter((table) => chosen.includes(table)),
      `schema ${schema}`,
    );
  }
  assert.deepEqual(tablesAt(SCHEMA_VERSION), exportedTables);
});

test('a table no list names is reported in alphabetical order; a named one never is', () => {
  const known = names([...exportedTables, ...excludedTables]);
  assert.deepEqual(unregisteredTables(known), []);
  assert.deepEqual(unregisteredTables(['arkvory_z', ...known, 'arkvory_a']), [
    'arkvory_a',
    'arkvory_z',
  ]);
});

test('a point with another set of tables is refused before the database is touched', async () => {
  const untouched = {
    connect: () => assert.fail('the database was used'),
    query: () => assert.fail('the database was used'),
  };
  const source = (name) => ({ name, rows: 0, lines: async function* () {} });
  const all = names(exportedTables);
  const without = (name) => all.filter((entry) => entry !== name);
  for (const [what, tables] of [
    ['no builds', without('arkvory_packages')],
    ['no users', without('arkvory_users')],
    ['a table of nobody', [...all, 'arkvory_future']],
    ['a table of nobody in place of another', [...without('arkvory_oci_tags'), 'arkvory_future']],
    ['an excluded table', [...all, 'arkvory_oci_uploads']],
    ['a table twice', [...all, 'arkvory_promotions']],
    ['a table twice in place of another', [...without('arkvory_jobs'), 'arkvory_promotions']],
    ['nothing', []],
  ])
    await assert.rejects(
      new PostgresRestoreDatabase(untouched).load(
        {
          schemaVersion: SCHEMA_VERSION,
          pointId: '00000000-0000-4000-8000-000000000001',
          storageId: '00000000-0000-4000-8000-000000000002',
          restoredAt: '2026-12-24T00:00:00.000Z',
          tables: tables.map(source),
        },
        { throwIfAborted() {} },
      ),
      { code: 'invalid_manifest', message: 'Point tables differ from the restore registry' },
      what,
    );
});

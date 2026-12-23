import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, loadConfig } from '../../apps/api/dist/index.js';
import { initialize } from '../../apps/deploy/dist/initialize.js';
import { createOwner } from '../../apps/deploy/dist/owner.js';
import { assertBaseline } from '../baseline.mjs';
import { removeTestDirectory } from '../helpers.mjs';
import { setup } from './fixture.mjs';

const FILE = 'tests/integration/first-start.test.mjs';
const generated = /^([0-9a-f]{64}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

/** Columns of a row that every new installation has alike: no time, random id or secret. */
function constant(row) {
  return Object.entries(row)
    .filter(([, value]) => value !== null && !(value instanceof Date) && !Buffer.isBuffer(value))
    .filter(([, value]) => !generated.test(String(value)))
    .map(([name, value]) => `${name} ${String(value)}`)
    .join(', ');
}

/** The tables that are not empty, with what their rows say. */
async function filledTables(pool) {
  const { rows } = await pool.query(
    'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema()',
  );
  const lines = {};
  for (const { name } of rows) {
    const found = (await pool.query(`SELECT * FROM ${name}`)).rows;
    if (name === 'arkvory_migrations') lines[`table ${name}`] = 'one row for each migration';
    else if (found.length > 0) lines[`table ${name}`] = found.map(constant).sort().join(' | ');
  }
  return lines;
}

/** The answers an account gets about itself and what it may see. */
async function seenBy(app, name, token) {
  const lines = {};
  for (const path of ['auth/me', 'repositories', 'users', 'access-groups', 'service-accounts']) {
    const response = await app.inject({
      url: `/api/v1/${path}`,
      headers: { authorization: `Bearer ${token}` },
    });
    const text = response.body.replaceAll(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '<id>');
    lines[`${name} GET /api/v1/${path}`] =
      `${String(response.statusCode)} ${response.statusCode === 200 ? text.replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>') : response.json().reason}`;
  }
  return lines;
}

test('the first start of an installed server: rows, rights of its keys and of its owner', async (t) => {
  // The fixture gives a migrated schema of its own; its server makes way for the installed one.
  const f = await setup(t, { logLevel: 'error' });
  await f.app.close();
  await f.catalog.pool.query('TRUNCATE arkvory_module_plan, arkvory_storage_identity');
  const root = await mkdtemp(join(tmpdir(), 'arkvory-first-start-'));
  t.after(() => removeTestDirectory(root));
  const input = join(root, 'input.json');
  await writeFile(
    input,
    JSON.stringify({ ARKVORY_DATABASE_URL: f.config.databaseUrl, ARKVORY_LOG_LEVEL: 'error' }),
  );
  await initialize(root, { mode: 'systemd', current: { version: '1.2.3' } }, input);
  const runtime = join(root, 'config/runtime.json');
  const settings = JSON.parse(await readFile(runtime, 'utf8'));
  const app = await createServer(await loadConfig(settings));
  t.after(() => app.close());
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const token = async (name) => (await readFile(join(root, `config/${name}`), 'utf8')).trim();
  const before = {
    ...(await filledTables(f.catalog.pool)),
    ...(await seenBy(app, 'recovery key', await token('bootstrap-token.txt'))),
    ...(await seenBy(app, 'health key', await token('health-token.txt'))),
  };
  // The installer reads the port of the running server from the same file.
  await writeFile(runtime, JSON.stringify({ ...settings, ARKVORY_PORT: new URL(address).port }));
  const person = { name: 'first-owner', password: 'test-owner-password-123' };
  await writeFile(input, JSON.stringify(person));
  await createOwner(root, input);
  const session = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: person });
  assert.equal(session.statusCode, 200, session.body);
  const owner = await seenBy(app, 'owner', session.json().token);
  await assertBaseline('first-start-server', { ...before, ...owner }, FILE);
});

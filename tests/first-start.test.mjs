import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { initialize } from '../apps/deploy/dist/initialize.js';
import { assertBaseline } from './baseline.mjs';
import { removeTestDirectory } from './helpers.mjs';

const FILE = 'tests/first-start.test.mjs';
const SECRET = /\b(?:[0-9a-f]{64}|[0-9a-f]{48})\b/g;
const installation = (mode) => ({ mode, engine: 'docker', current: { version: '1.2.3' } });

async function directory(t) {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-first-start-'));
  t.after(() => removeTestDirectory(root));
  return root;
}

/** Every file and empty directory below `root`, with `/` separators. */
async function created(root) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const paths = [];
  for (const entry of entries) {
    const path = join(entry.parentPath, entry.name);
    if (entry.isFile() || (await readdir(path)).length === 0)
      paths.push([path.slice(root.length + 1).replaceAll('\\', '/'), entry.isFile()]);
  }
  return paths;
}

/** Rights of a key and the file that holds its token, matched by hash. */
function keyLine(key, tokens) {
  const { id, sha256, repositories, permissions, ...roles } = key;
  const file = tokens.get(sha256);
  assert.ok(file, `no file holds the token of ${id}`);
  const list = (values) => `[${values.join(', ')}]`;
  const given = Object.entries(roles).map(([name, value]) => `${name} ${String(value)}`);
  return [
    `repositories ${list(repositories)}`,
    `permissions ${list(permissions)}`,
    ...given,
    `token in ${file}`,
  ].join('; ');
}

/** One line for each file, setting and key a first start leaves; secrets never enter it. */
async function linesOf(kind, root) {
  const shown = (text) =>
    text
      .replaceAll('\\\\', '\\')
      .replaceAll(root, '<root>')
      .replaceAll(root.replaceAll('\\', '/'), '<root>')
      .replaceAll('\\', '/')
      .replaceAll(SECRET, '<secret>');
  const lines = {};
  const tokens = new Map();
  const files = await created(root);
  for (const [path, file] of files)
    if (file && path.endsWith('token.txt')) {
      const token = await readFile(join(root, path), 'utf8');
      assert.match(token, /^[0-9a-f]{64}$/, path);
      tokens.set(createHash('sha256').update(token).digest('hex'), path);
    }
  for (const [path, file] of files) {
    lines[`${kind}: ${path}`] = file ? 'file' : 'empty directory';
    if (!file) continue;
    const text = await readFile(join(root, path), 'utf8');
    if (path.endsWith('keys.json'))
      for (const key of JSON.parse(text))
        lines[`${kind}: ${path} ${key.id}`] = keyLine(key, tokens);
    else if (path.endsWith('.json'))
      for (const [name, value] of Object.entries(JSON.parse(text)))
        lines[`${kind}: ${path} ${name}`] = shown(value);
    else if (path.endsWith('.env'))
      for (const [, name, value] of text.matchAll(/^([A-Z_]+)=(.*)$/gm))
        lines[`${kind}: ${path} ${name}`] = shown(value);
  }
  return lines;
}

test('a first start leaves these files, settings, keys and rights', async (t) => {
  const native = await directory(t);
  const input = join(await directory(t), 'input.json');
  await writeFile(
    input,
    JSON.stringify({ ARKVORY_DATABASE_URL: 'postgresql://arkvory:given@127.0.0.1:5432/arkvory' }),
  );
  await initialize(native, installation('systemd'), input);
  const compose = await directory(t);
  await initialize(compose, installation('compose'), undefined);
  const development = await directory(t);
  execFileSync(process.execPath, [resolve('scripts/init-local.mjs')], {
    cwd: development,
    stdio: 'pipe',
    windowsHide: true,
  });
  await assertBaseline(
    'first-start-files',
    {
      ...(await linesOf('native', native)),
      ...(await linesOf('compose', compose)),
      ...(await linesOf('development', development)),
    },
    FILE,
  );
});

test('a first start keeps its secrets private and never reuses an installation', async (t) => {
  const root = await directory(t);
  await initialize(root, installation('compose'), undefined);
  // Windows has no POSIX modes: there the installer sets access rules (protect-windows.ps1).
  if (process.platform !== 'win32') {
    const paths = [
      ...(await readdir(root)),
      ...(await readdir(join(root, 'config'))).map((name) => `config/${name}`),
    ];
    const modes = {};
    for (const path of paths)
      modes[path] = ((await stat(join(root, path))).mode & 0o777).toString(8);
    assert.deepEqual(modes, {
      config: '700',
      data: '700',
      logs: '700',
      service: '700',
      'config/bootstrap-token.txt': '600',
      'config/compose.env': '600',
      'config/postgres.env': '600',
      // Read by the unprivileged user of the containers; the directory above stays private.
      'config/health-token.txt': '644',
      'config/keys.json': '644',
      'config/runtime.json': '644',
    });
  }
  const token = await readFile(join(root, 'config/bootstrap-token.txt'), 'utf8');
  await assert.rejects(initialize(root, installation('compose'), undefined), { code: 'EEXIST' });
  assert.equal(await readFile(join(root, 'config/bootstrap-token.txt'), 'utf8'), token);
  await assert.rejects(
    initialize(await directory(t), installation('systemd'), undefined),
    /requires --config with ARKVORY_DATABASE_URL/,
  );
});

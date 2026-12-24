// The borders of products/ (ADR 0106, section 1 of docs/APPLICATION_CONTRACT.md): what a part of an
// application may use, who may use it, and that the repository works while the folder is absent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, copyFile, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanBuild } from '../scripts/gates/clean-build.mjs';
import { inspectBlobPaths } from '../scripts/policy/blob-paths.mjs';
import { inspectBoundaries, workspaceFolders } from '../scripts/policy/boundaries.mjs';
import { inspectWorkspaces } from '../scripts/policy/inventory.mjs';
import { analyzeSource } from '../scripts/policy/source.mjs';
import { removeTestDirectory } from './helpers.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const json = async (path) => JSON.parse(await readFile(join(root, path), 'utf8'));
const actual = await json('config/architecture.json');

/** A platform with two products, in the order of the build. */
const UNITS = [
  { path: 'packages/domain', allowed: [] },
  { path: 'packages/extension-api', allowed: [] },
  { path: 'packages/app-api', allowed: ['packages/extension-api'] },
  { path: 'packages/sdk', allowed: [] },
  { path: 'products/media/contracts', allowed: ['packages/app-api'] },
  { path: 'products/media/server', allowed: ['products/media/contracts', 'packages/app-api'] },
  { path: 'products/media/sdk', allowed: ['products/media/contracts', 'packages/sdk'] },
  { path: 'products/drive/server', allowed: ['packages/app-api'] },
  {
    path: 'apps/api',
    allowed: ['packages/domain', 'packages/app-api', 'products/media/server'],
  },
];
const boundaries = (changes = {}, extra = []) =>
  inspectBoundaries({
    products: actual.products,
    units: [
      ...UNITS.map((unit) => ({
        ...unit,
        allowed: [...unit.allowed, ...(changes[unit.path] ?? [])],
      })),
      ...extra,
    ],
  });

async function inTree(use) {
  const directory = await mkdtemp(join(tmpdir(), 'arkvory-products-'));
  const put = async (path, text) => {
    await mkdir(join(directory, dirname(path)), { recursive: true });
    await writeFile(join(directory, path), text);
  };
  try {
    await use(directory, put);
  } finally {
    await removeTestDirectory(directory);
  }
}
const packageName = (path) => `@example/${path.split('/').slice(1).join('-')}`;

/** A workspace that satisfies the rules, so that only what a test adds is refused. */
async function putWorkspace(put, { path, allowed }) {
  const up = '../'.repeat(path.split('/').length);
  const manifest = {
    name: packageName(path),
    type: 'module',
    exports: { 'arkvory-source': './src/index.ts', import: './dist/index.js' },
    dependencies: Object.fromEntries(allowed.map((unit) => [packageName(unit), '0.0.0'])),
  };
  await put(`${path}/package.json`, JSON.stringify(manifest));
  await put(`${path}/src/index.ts`, 'export const value = 1;\n');
  await put(
    `${path}/tsconfig.json`,
    JSON.stringify({ extends: `${up}tsconfig.base.json`, include: ['src/**/*.ts'] }),
  );
  await put(`${path}/tsconfig.build.json`, JSON.stringify({ extends: './tsconfig.json' }));
}

test('a part of a product uses what section 1 of the contract allows, and nothing else', () => {
  // The table of docs/APPLICATION_CONTRACT.md. The contract of Files joins `server` with its package.
  assert.deepEqual(actual.products, {
    contracts: ['packages/app-api'],
    server: ['contracts', 'packages/app-api'],
    sdk: ['contracts', 'packages/sdk'],
    cli: ['contracts', 'sdk', 'packages/app-api'],
    web: ['contracts', 'sdk', 'packages/app-api'],
  });
  assert.deepEqual(inspectBoundaries(actual), []);
  assert.deepEqual(boundaries(), []);
  const refused = {
    'packages/domain': /may use only products\/media\/contracts, packages\/app-api/,
    'packages/application': /may use only/,
    'packages/infrastructure': /may use only/,
    'products/media/sdk': /may use only/,
    'products/drive/contracts': /products do not know each other/,
    'apps/api': /may use only/,
  };
  for (const [path, reason] of Object.entries(refused)) {
    const problems = boundaries({ 'products/media/server': [path] });
    assert.equal(problems.length, 1, path);
    assert.match(problems[0], new RegExp(`^products/media/server: may not use ${path}: `));
    assert.match(problems[0], reason);
  }
});

test('packages know no product, and apps know no other app', () => {
  for (const [unit, path] of [
    ['packages/app-api', 'products/media/contracts'],
    ['packages/sdk', 'products/media/sdk'],
    ['packages/domain', 'apps/api'],
    ['apps/api', 'apps/web'],
  ])
    assert.deepEqual(boundaries({ [unit]: [path] }), [
      `${unit}: may not use ${path}: only apps connect products (ADR 0106)`,
    ]);
});

test('a product has only the known parts, and a workspace only the known places', () => {
  const problemsOf = (path) => boundaries({}, [{ path, allowed: [] }]);
  assert.match(problemsOf('products/media/domain')[0], /a product has no part domain, only contr/);
  for (const path of ['products/media', 'products/media/server/deep', 'tools/x', 'packages/../x'])
    assert.deepEqual(problemsOf(path), [`Invalid workspace path: ${path}`]);
  const parts = (products) => inspectBoundaries({ units: [], products });
  assert.match(parts({ server: ['contracts'], contracts: [] })[0], /neither an earlier part/);
  assert.match(parts({ server: ['apps/api'] })[0], /products\.server: apps\/api is neither/);
});

test('no products folder, an empty one and a registered product are fine; a stray part is not', async () => {
  await inTree(async (directory, put) => {
    await copyFile(join(root, 'tsconfig.base.json'), join(directory, 'tsconfig.base.json'));
    const flat = UNITS.filter(({ path }) => !path.startsWith('products/')).map((unit) => ({
      ...unit,
      allowed: unit.allowed.filter((path) => !path.startsWith('products/')),
    }));
    for (const unit of flat) await putWorkspace(put, unit);
    const inspect = (units) => inspectWorkspaces(directory, { ...actual, units });
    assert.deepEqual(await inspect(flat), []);
    await mkdir(join(directory, 'products'));
    assert.deepEqual(await inspect(flat), []);
    // The manifest and the card of a product lie beside its parts and are no workspaces.
    await put('products/media/application.json', '{}');
    await put('products/media/MODULE.md', '');
    assert.deepEqual(await inspect(flat), []);

    for (const unit of UNITS.filter(({ path }) => path.startsWith('products/')))
      await putWorkspace(put, unit);
    await putWorkspace(put, UNITS.at(-1));
    assert.deepEqual(await inspect(UNITS), []);
    assert.deepEqual(
      (await workspaceFolders(directory)).sort(),
      UNITS.map(({ path }) => path).sort(),
    );
    assert.deepEqual(await inspect(UNITS.filter(({ path }) => path !== 'products/media/sdk')), [
      'Unregistered workspace: products/media/sdk',
    ]);
    // A package of a product declares only what its unit allows.
    const greedy = { path: 'products/media/sdk', allowed: ['packages/sdk', 'packages/domain'] };
    await putWorkspace(put, greedy);
    assert.deepEqual(await inspect(UNITS), [
      'products/media/sdk: manifest declares forbidden dependency @example/domain',
    ]);
    // Contracts are read by a browser as well, so they have no globals of Node.js.
    const contracts = 'products/media/contracts/tsconfig.json';
    const options = {
      extends: '../../../tsconfig.base.json',
      compilerOptions: { types: ['node'] },
    };
    await putWorkspace(
      put,
      UNITS.find(({ path }) => path === 'products/media/sdk'),
    );
    await put(contracts, JSON.stringify({ ...options, include: ['src/**/*.ts'] }));
    assert.match((await inspect(UNITS)).join('\n'), /contracts.*pure layers must not acquire Node/);
  });
});

test('a package nobody created cannot be used, so app-api arrives together with its unit', async () => {
  await inTree(async (directory, put) => {
    await copyFile(join(root, 'tsconfig.base.json'), join(directory, 'tsconfig.base.json'));
    await mkdir(join(directory, 'apps'));
    const media = { path: 'products/media/contracts', allowed: ['packages/app-api'] };
    await putWorkspace(put, { path: 'packages/domain', allowed: [] });
    await putWorkspace(put, media);
    const units = [{ path: 'packages/domain', allowed: [] }, media];
    assert.deepEqual(await inspectWorkspaces(directory, { ...actual, units }), [
      'Invalid build order/dependencies: products/media/contracts',
    ]);
  });
});

/** Runs the real dependency rules over a tree of `sources`; returns `rule from -> to`. */
async function cruise(directory, put, sources) {
  for (const unit of UNITS) await putWorkspace(put, unit);
  for (const [path, text] of Object.entries(sources)) await put(path, text);
  await copyFile(join(root, '.dependency-cruiser.cjs'), join(directory, '.dependency-cruiser.cjs'));
  await copyFile(join(root, 'tsconfig.base.json'), join(directory, 'tsconfig.base.json'));
  await copyFile(join(root, 'tsconfig.json'), join(directory, 'tsconfig.json'));
  await put('config/architecture.json', JSON.stringify({ units: UNITS }));
  await mkdir(join(directory, 'node_modules/@example'), { recursive: true });
  for (const { path } of UNITS)
    await symlink(
      join(directory, path),
      join(directory, 'node_modules', packageName(path)),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
  const cli = join(root, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
  const { args } = (await json('config/gates.json')).tasks.static.commands.at(-1);
  const output = await new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [cli, ...args, '--output-type', 'json'],
      { cwd: directory, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      // The exit code is the number of violations; only a run without a report is a failure.
      (error, stdout, stderr) => (stdout ? resolve(stdout) : reject(error ?? new Error(stderr))),
    );
  });
  const { summary } = JSON.parse(output);
  return {
    cruised: summary.totalCruised,
    found: summary.violations.map(({ rule, from, to }) => `${rule.name} ${from} -> ${to}`).sort(),
  };
}

const HONEST = {
  'packages/app-api/src/index.ts': "export { value } from '@example/extension-api';",
  'products/media/contracts/src/index.ts': "export { value } from '@example/app-api';",
  'products/media/server/src/index.ts': `import { join } from 'node:path';
import { value } from '@example/media-contracts';
export const media = join(String(value));`,
  'products/media/sdk/src/index.ts': "export { value } from '@example/sdk';",
  'apps/api/src/applications.ts': "import { media } from '@example/media-server';\nvoid media;",
};

test('the dependency rules let a product use its contracts and the assembly file use a product', async () => {
  await inTree(async (directory, put) => {
    const { cruised, found } = await cruise(directory, put, HONEST);
    assert.deepEqual(found, []);
    assert.ok(cruised >= UNITS.length);
  });
});

test('the dependency rules refuse every import across a border of a product', async () => {
  await inTree(async (directory, put) => {
    const { found } = await cruise(directory, put, {
      ...HONEST,
      // The platform inside a product, a neighbour, an app.
      'products/media/server/src/inside.ts': "import '@example/domain';",
      'products/media/server/src/neighbour.ts': "import '@example/drive-server';",
      'products/media/server/src/app.ts': "import '@example/api';",
      // Another part around its public entry.
      'products/media/server/src/deep.ts': "import '../../contracts/src/index.js';",
      // Code for a browser takes nothing of Node.js; neither does the contract of applications.
      'products/media/contracts/src/node.ts': "import 'node:fs';",
      'packages/app-api/src/node.ts': "import 'node:fs';",
      // The platform and ordinary code of an app know no product.
      'packages/domain/src/product.ts': "import '@example/media-contracts';",
      'apps/api/src/routes.ts': "import '@example/media-server';",
      // An app takes only the products of its list.
      'apps/api/src/applications.ts': "import '@example/drive-server';",
      // A product nobody registered.
      'products/photos/server/src/index.ts': "import 'node:fs';",
    });
    const has = (rule, from) =>
      assert.ok(
        found.some((line) => line.startsWith(`${rule} ${from}`)),
        `${rule} ${from}\n${found.join('\n')}`,
      );
    has('products-media-server-allowed-layers', 'products/media/server/src/inside.ts');
    has('products-know-no-neighbour', 'products/media/server/src/neighbour.ts');
    has('products-know-no-app', 'products/media/server/src/app.ts');
    has('products-media-server-workspace-names-only', 'products/media/server/src/deep.ts');
    has('portable-layers-no-node', 'products/media/contracts/src/node.ts');
    has('portable-layers-no-node', 'packages/app-api/src/node.ts');
    has('pure-core-no-external-runtime', 'packages/app-api/src/node.ts');
    has('packages-know-no-product', 'packages/domain/src/product.ts');
    has('products-only-in-the-assembly-file', 'apps/api/src/routes.ts');
    has('apps-api-allowed-layers', 'apps/api/src/applications.ts');
    has('no-unknown-workspaces', 'products/photos/server/src/index.ts');
    assert.ok(!found.some((line) => line.includes('in-the-assembly-file apps/api/src/app')));
  });
});

test('rules for source code and the build reach products', async () => {
  const file = 'products/media/server/src/x.ts';
  const problems = (path, text) => analyzeSource(path, text).problems;
  assert.match(problems(file, 'await import(name);')[0], /import\(\) with a computed specifier/);
  assert.equal(problems('products/media/x.ts', 'await import(name);').length, 0);
  assert.match(problems('packages/app-api/src/x.ts', 'Date.now();')[0], /inject clocks/);
  assert.match(inspectBlobPaths(file, 'export const p = contentPath;')[0], /go through BlobStore/);

  await inTree(async (directory, put) => {
    await put('products/media/server/src/keep.ts', '');
    await put('products/media/server/dist/stale.js', '');
    for (const path of ['products/media', 'products/../packages/domain', 'products/media/server/x'])
      await assert.rejects(cleanBuild(directory, [{ path }]), /Invalid build workspace/);
    await cleanBuild(directory, [{ path: 'products/media/server' }]);
    await assert.rejects(access(join(directory, 'products/media/server/dist')), { code: 'ENOENT' });
    await access(join(directory, 'products/media/server/src/keep.ts'));
  });
});

test('every tool that lists the folders of the product lists products as well', async () => {
  const { workspaces, scripts } = await json('package.json');
  assert.deepEqual(workspaces, ['apps/*', 'packages/*', 'products/*/*']);
  assert.deepEqual((await json('package-lock.json')).packages[''].workspaces, workspaces);
  assert.ok((await json('tsconfig.json')).include.includes('products/*/*/src/**/*.ts'));
  const { commands } = (await json('config/gates.json')).tasks.static;
  for (const tool of ['eslint', 'dependency-cruiser']) {
    const { args } = commands.find(({ script }) => script.includes(`/${tool}/`));
    assert.ok(
      args.some((arg) => arg.startsWith('{apps,packages,products}')),
      tool,
    );
  }
  assert.match(scripts.lint, /"\{apps,packages,products\}\/\*\*"/);
  assert.match(scripts['architecture:check'], /"\{apps,packages,products\}"/);
  const eslint = await import('../eslint.config.mjs');
  const files = new Set(eslint.default.flatMap((config) => config.files ?? []));
  assert.ok(files.has('products/**/*.ts'));
});

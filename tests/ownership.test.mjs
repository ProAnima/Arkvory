// Owners of files, names and tables, the links of Core to Registry, their ceiling and the map of
// the repository. Every refusal is caused on purpose and has to name the place and the way out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COUPLING,
  countKinds,
  describeCoupling,
  inspectCoupling,
  listLinks,
  lowerCeiling,
} from '../scripts/policy/coupling.mjs';
import { OWNERSHIP } from '../scripts/policy/ownership.mjs';
import { checkOwnership, examineProduct, loadProduct } from '../scripts/policy/product.mjs';
import { MAP, renderMap } from '../scripts/policy/repository-map.mjs';
import { removeTestDirectory } from './helpers.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

/** A small product: Core and Registry in one package and one application. */
const SOURCES = {
  'packages/domain/src/index.ts': `export * from './access.js';
export * from './artifact.js';
export { Failure } from './errors.js';`,
  'packages/domain/src/errors.ts': 'export class Failure extends Error {}',
  'packages/domain/src/access.ts': 'export const canRead = true;',
  'packages/domain/src/artifact.ts': `import { Failure } from './errors.js';
export { Failure } from './errors.js';
export interface Principal { readonly id: string }
export interface Artifact { readonly name: string }
export const parseArtifact = (): Artifact => { throw new Failure(); };`,
  'apps/api/src/index.ts': 'export {};',
  'apps/api/src/routes.ts': 'export const routes = [];',
  'apps/api/src/service.ts': 'export const service = 1;',
  'apps/api/src/schema.ts':
    'export const sql = `CREATE TABLE arkvory_users(id int); CREATE TABLE IF NOT EXISTS arkvory_uploads(id int)`;',
  'apps/api/src/artifact-routes.ts': `import { canRead } from '@example/domain';
export const registerArtifacts = () => canRead;`,
  'apps/api/src/artifact-schema.ts': "export const sql = 'create table arkvory_artifacts(id int)';",
};
const CONFIG = {
  owners: {
    core: { what: 'Основа', uses: [] },
    registry: { what: 'Сборки', uses: ['core'] },
    drive: { what: 'Файлы', uses: ['core'] },
  },
  folders: {
    'packages/domain/src': { core: ['access.ts', 'errors.ts', 'index.ts'], registry: ['art*'] },
    'apps/api': 'core',
    'apps/api/src': {
      core: ['index.ts', 'routes.ts', 'schema.ts', 'service.ts'],
      registry: ['artifact-*'],
    },
  },
  exceptions: [],
  names: [
    {
      file: 'packages/domain/src/artifact.ts',
      owner: 'core',
      names: ['Principal'],
      reason: 'Вход',
    },
  ],
  tables: { core: ['arkvory_users'], registry: ['arkvory_artifact*'] },
  sharedTables: [{ table: 'arkvory_uploads', owners: ['core', 'registry'], reason: 'Общая' }],
  wiring: ['apps/api/src/routes.ts'],
  releasedMigrations: ['apps/api/src/schema.ts'],
  assembly: {},
};

/** The product with some files replaced or added; `null` takes a file away. */
function examine(changes = {}, config = {}, extra = []) {
  const entries = Object.entries({ ...SOURCES, ...changes }).filter(([, text]) => text !== null);
  return examineProduct({
    config: { ...structuredClone(CONFIG), ...config },
    files: [...entries.map(([file]) => file), 'apps/api/package.json', ...extra],
    sources: new Map(entries),
    packages: new Map([
      ['@example/domain', 'packages/domain/src/index.ts'],
      ['@example/api', 'apps/api/src/index.ts'],
    ]),
  });
}
const SERVICE = 'apps/api/src/service.ts';
const linksOf = (changes) => {
  const { problems, links } = examine(changes);
  assert.deepEqual(problems, []);
  return links.map(({ file, line, target, kind }) => `${kind} ${file}:${line} ${target}`);
};
const refused = ({ problems }, ...expected) => {
  assert.equal(problems.length, expected.length, problems.join('\n'));
  for (const [index, pattern] of expected.entries()) assert.match(problems[index], pattern);
};

test('every file of the product has exactly one owner', () => {
  assert.deepEqual(examine().problems, []);
  const { ownership } = examine();
  assert.equal(ownership.owner('apps/api/package.json'), 'core');
  assert.equal(ownership.owner('apps/api/src/artifact-routes.ts'), 'registry');

  refused(
    examine({ 'apps/api/src/billing.ts': '' }),
    /^apps\/api\/src\/billing\.ts: has no owner\. .*config\/ownership\.json/,
  );
  // The place of Drive has no rule until Drive has code; the first file has to bring one.
  refused(
    examine({}, {}, ['products/drive/src/index.ts']),
    /^products\/drive\/src\/index\.ts: has no owner/,
  );
  const folders = structuredClone(CONFIG.folders);
  folders['apps/api/src'].core.push('*-routes.ts');
  refused(
    examine({}, { folders }),
    /^apps\/api\/src\/artifact-routes\.ts: has several owners: core and registry/,
  );
});

test('rules that decide nothing are refused, so the list stays true', () => {
  const folders = structuredClone(CONFIG.folders);
  folders['apps/api/src'].core.push('gone-*');
  folders['apps/web'] = 'core';
  refused(examine({}, { folders }), /core: gone-\* matches no file/, /apps\/web decides for no/);
  const exception = (path, owner) => [{ path, owner, reason: 'Проверка' }];
  assert.equal(
    examine({}, { exceptions: exception(SERVICE, 'registry') }).ownership.owner(SERVICE),
    'registry',
  );
  refused(examine({}, { exceptions: exception(SERVICE, 'core') }), /without the exception/);
  refused(
    examine({}, { exceptions: exception('apps/api/src/gone.ts', 'core') }),
    /exceptions names a missing file: apps\/api\/src\/gone\.ts/,
  );
  refused(examine({}, { wiring: ['apps/api/src/gone.ts'] }), /wiring names a missing file/);
  const names = (list, owner = 'core') => [
    { file: 'packages/domain/src/artifact.ts', owner, names: list, reason: 'Проверка' },
  ];
  refused(examine({}, { names: names(['Gone']) }), /artifact\.ts#Gone does not exist/);
  refused(examine({}, { names: names(['Artifact'], 'registry') }), /already belongs to registry/);
});

test('a broken list of owners is reported alone', () => {
  refused(examine({}, { exceptions: [{ path: SERVICE, owner: 'core' }] }), /exceptions must list/);
  refused(examine({}, { folders: { 'apps/api': 'nobody' } }), /must name a known owner/);
  refused(examine({}, { wiring: undefined }), /wiring must list files/);
  refused(examine({}, { assembly: undefined }), /assembly must name/);
});

test('every table has an owner, and its name is written in full', () => {
  const create = (table) => ({ [SERVICE]: `export const sql = 'CREATE TABLE ${table}(id int)';` });
  refused(examine(create('arkvory_drives')), /Table arkvory_drives has no owner/);
  const tables = { core: ['arkvory_users', 'arkvory_*'], registry: ['arkvory_artifacts'] };
  refused(
    examine({}, { tables }),
    /Table arkvory_uploads has several owners: core and sharedTables/,
    /Table arkvory_artifacts has several owners: core and registry/,
  );
  refused(
    examine({}, { tables: { ...CONFIG.tables, core: ['arkvory_users', 'arkvory_gone'] } }),
    /no table matches arkvory_gone/,
  );
  refused(
    examine({ [SERVICE]: '\nexport const sql = (n: string) => `SELECT 1 FROM arkvory_${n}`;' }),
    /^apps\/api\/src\/service\.ts:2: the name of a table is computed/,
  );
});

test('an import is followed to the file that declares the name', () => {
  const target = 'packages/domain/src/artifact.ts';
  const cases = {
    "import { parseArtifact } from '@example/domain';": 'parseArtifact',
    "import type { Artifact as A } from '@example/domain';": 'Artifact',
    "import { type Artifact } from '../../../packages/domain/src/artifact.js';": 'Artifact',
    "export { parseArtifact as parse } from '@example/domain';": 'parseArtifact',
    "export type A = import('@example/domain').Artifact;": 'Artifact',
    "import * as all from '../../../packages/domain/src/artifact.js';": '*',
    "import '../../../packages/domain/src/artifact.js';": '*',
    "export * from '../../../packages/domain/src/artifact.js';": '*',
    "export const load = () => import('../../../packages/domain/src/artifact.js');": '*',
    "new URL('../../../packages/domain/src/artifact.js', import.meta.url);": '*',
  };
  for (const [code, name] of Object.entries(cases))
    assert.deepEqual(
      linksOf({ [SERVICE]: `// first line\n${code}` }),
      [`logic ${SERVICE}:2 ${target}#${name}`],
      code,
    );
  // Through a file of Core in between the link still leads to Registry.
  assert.deepEqual(
    linksOf({
      'apps/api/src/routes.ts': "export { service } from './service.js';",
      [SERVICE]:
        "import { registerArtifacts } from './artifact-routes.js';\nexport { registerArtifacts as service };",
    }),
    [
      'wiring apps/api/src/routes.ts:1 apps/api/src/artifact-routes.ts#registerArtifacts',
      `logic ${SERVICE}:1 apps/api/src/artifact-routes.ts#registerArtifacts`,
    ],
  );
});

test('an import nobody can count is refused', () => {
  refused(
    examine({ [SERVICE]: "import * as domain from '@example/domain';" }),
    /^apps\/api\/src\/service\.ts:1: @example\/domain is taken as a whole/,
  );
  refused(
    examine({ [SERVICE]: "import { Gone } from '@example/domain';" }),
    /does not export Gone/,
  );
  refused(examine({ [SERVICE]: "import { a } from './gone.js';" }), /names no file of the product/);
});

test('what is allowed is no link', () => {
  // Registry uses Core, a public file lists what its package offers, npm and Node.js are outside.
  assert.deepEqual(linksOf(), []);
  assert.equal(examine().published, 1);
  assert.deepEqual(
    linksOf({
      [SERVICE]: `import { Failure, canRead } from '@example/domain';
import { join } from 'node:path';
import pg from 'pg';
// SELECT 1 FROM arkvory_artifacts, parseArtifact
export const sql = 'SELECT id FROM arkvory_uploads JOIN arkvory_users USING (id)';
export const metric = 'arkvory_artifacts_total';`,
    }),
    [],
  );
  // An import in a public file is not an export and counts as everywhere.
  assert.equal(
    linksOf({
      'apps/api/src/index.ts': "import { registerArtifacts } from './artifact-routes.js';",
    }).length,
    1,
  );
});

test('a link has a kind by its name, its file and its table', () => {
  assert.deepEqual(
    linksOf({
      'packages/domain/src/access.ts': `import { Failure } from './artifact.js';\nexport const canRead = 1;`,
      'apps/api/src/routes.ts': `import type { Principal } from '@example/domain';
import { registerArtifacts } from './artifact-routes.js';`,
      [SERVICE]: 'export const sql = `SELECT 1\n  FROM arkvory_artifacts`;',
      'apps/api/src/schema.ts': `${SOURCES['apps/api/src/schema.ts']}
export const next = 'ALTER TABLE arkvory_artifacts ADD COLUMN a int';`,
    }).sort(),
    [
      'migrations apps/api/src/schema.ts:2 arkvory_artifacts',
      `tables ${SERVICE}:2 arkvory_artifacts`,
      'types apps/api/src/routes.ts:1 packages/domain/src/artifact.ts#Principal',
      'types packages/domain/src/access.ts:1 packages/domain/src/artifact.ts#Failure',
      'wiring apps/api/src/routes.ts:2 apps/api/src/artifact-routes.ts#registerArtifacts',
    ],
  );
  // A name of Registry in a file of Core is a link as well.
  const names = [
    ...CONFIG.names,
    {
      file: 'packages/domain/src/access.ts',
      owner: 'registry',
      names: ['canRead'],
      reason: 'Тест',
    },
  ];
  const { links, ownership } = examine(
    { [SERVICE]: "import { canRead } from '@example/domain';" },
    { names },
  );
  assert.deepEqual(
    links.map(({ target }) => target),
    ['packages/domain/src/access.ts#canRead'],
  );
  assert.equal(inspectCoupling(listLinks([]), links, ownership)[0].to, 'registry');
});

/** The product with two links and its list. */
const LINKED = {
  'apps/api/src/routes.ts': "import { registerArtifacts } from './artifact-routes.js';",
  [SERVICE]: "import type { Artifact } from '@example/domain';",
};
const before = listLinks(examine(LINKED).links);
const compared = (changes, config = before, extra) => {
  const { links, ownership } = examine({ ...LINKED, ...changes }, extra);
  return { links, ownership, problems: inspectCoupling(config, links, ownership) };
};

test('a new link is refused with its place, its reason and the ways out', () => {
  assert.deepEqual(compared().problems, []);
  const { problems } = compared({
    [SERVICE]: `${LINKED[SERVICE]}\nimport { parseArtifact } from '@example/domain';`,
  });
  assert.equal(problems.length, 1);
  assert.deepEqual(
    { ...problems[0], reason: '', fix: '' },
    {
      code: 'new-link',
      file: SERVICE,
      line: 2,
      target: 'packages/domain/src/artifact.ts#parseArtifact',
      kind: 'logic',
      from: 'core',
      to: 'registry',
      reason: '',
      fix: '',
    },
  );
  const text = describeCoupling(problems[0]);
  assert.match(text, /^new-link: apps\/api\/src\/service\.ts:2 -> .*artifact\.ts#parseArtifact\n/);
  assert.match(text, /core has to work on a server without registry/);
  assert.match(text, /declare a port in core/);

  const fixes = {
    "import type { Principal } from '@example/domain';": /Principal belongs to core .* Move it/,
    "import { Failure } from '../../../packages/domain/src/artifact.js';":
      /Import Failure from the file that declares it: packages\/domain\/src\/errors\.ts/,
    "export const sql = 'DELETE FROM arkvory_artifacts';": /Query the table in a file of registry/,
  };
  for (const [code, fix] of Object.entries(fixes))
    assert.match(compared({ [SERVICE]: `${LINKED[SERVICE]}\n${code}` }).problems[0].fix, fix);
});

test('one link cannot be exchanged for another, and a removed one lowers the ceiling', () => {
  const exchanged = compared({ [SERVICE]: "import { parseArtifact } from '@example/domain';" });
  assert.deepEqual(
    exchanged.problems.map(({ code }) => code),
    ['new-link', 'gone-link'],
  );
  const removed = compared({ [SERVICE]: '' });
  assert.equal(removed.problems.length, 1);
  assert.match(describeCoupling(removed.problems[0]), /^gone-link: config\/coupling\.json/);
  assert.match(removed.problems[0].fix, /npm run map/);

  const { problems, config } = lowerCeiling(before, removed.links, removed.ownership);
  assert.deepEqual(problems, []);
  assert.deepEqual(config.ceiling, { types: 0, wiring: 1, logic: 0, tables: 0, migrations: 0 });
  assert.deepEqual(Object.keys(config.links), ['apps/api/src/routes.ts']);
  // Back again, the link is a new one.
  assert.equal(compared({}, config).problems[0].code, 'new-link');
});

test('the numbers of the ceiling are the numbers of the code', () => {
  const wrong = (logic) => ({ ...before, ceiling: { ...before.ceiling, logic } });
  const above = compared({}, wrong(5)).problems;
  assert.equal(above.length, 1);
  assert.match(above[0].reason, /logic 5, in the code 1/);
  assert.match(above[0].fix, /npm run map/);
  assert.match(compared({}, wrong(0)).problems[0].fix, /decision of the owner/);
  // A file listed as assembly by mistake would make its links look harmless; the numbers show it.
  assert.equal(
    compared({}, before, { wiring: [...CONFIG.wiring, SERVICE] }).problems[0].code,
    'ceiling',
  );
  for (const broken of [{}, { ceiling: before.ceiling }, { ...before, ceiling: { logic: 1 } }])
    assert.equal(compared({}, broken).problems[0].code, 'coupling-invalid');
});

test('npm run map follows a rename and accepts nothing new', () => {
  const lowered = (changes) => {
    const { links, ownership } = compared(changes);
    return lowerCeiling(before, links, ownership);
  };
  // The code of service.ts moved to index.ts: the same name from another file of Core.
  const moved = { [SERVICE]: '', 'apps/api/src/index.ts': LINKED[SERVICE] };
  assert.deepEqual(lowered(moved).config.ceiling, before.ceiling);
  assert.ok(lowered(moved).config.links['apps/api/src/index.ts']);
  // One old link answers for one new link, not for two.
  const doubled = {
    ...moved,
    'apps/api/src/schema.ts': `${LINKED[SERVICE]}\n${SOURCES['apps/api/src/schema.ts']}`,
  };
  assert.equal(lowered(doubled).config, null);
  assert.equal(lowered(doubled).problems.length, 1);
  const fresh = lowered({ [SERVICE]: "import { parseArtifact } from '@example/domain';" });
  assert.equal(fresh.config, null);
  assert.equal(fresh.problems[0].code, 'new-link');
  // Added to the list by hand, a link still needs the number written by hand.
  const { links, ownership } = compared({
    [SERVICE]: `${LINKED[SERVICE]}\nimport { parseArtifact } from '@example/domain';`,
  });
  const byHand = lowerCeiling(listLinks(links, before.ceiling), links, ownership);
  assert.equal(byHand.config, null);
  assert.match(byHand.problems[0].reason, /logic 1, in the code 2/);
});

test('the map says who owns what and is made of the two lists only', () => {
  const page = renderMap(CONFIG, before);
  assert.equal(page, renderMap(structuredClone(CONFIG), structuredClone(before)));
  assert.match(page, /- core: `apps\/api`\n/);
  assert.match(page, /- `apps\/api\/src`: registry — `artifact-\*`; остальное core/);
  assert.match(page, /\| `wiring` +\| [^|]+\| +1 \|/);
  assert.match(page, /core и registry: `arkvory_uploads`/);
  assert.match(page, /`packages\/domain\/src\/artifact\.ts#Artifact` +\| +1 \|/);
  assert.doesNotMatch(page, /\n\n\n|Исключения/);
});

test('the gate compares the working tree with its lists and its map', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'arkvory-ownership-'));
  try {
    const put = async (path, text) => {
      await mkdir(join(directory, dirname(path)), { recursive: true });
      await writeFile(join(directory, path), text);
    };
    execFileSync('git', ['init', '--quiet', directory], { windowsHide: true });
    for (const [file, text] of Object.entries({ ...SOURCES, ...LINKED })) await put(file, text);
    await put('.gitignore', 'dist/\n');
    await put('apps/api/dist/built.js', '');
    await put('apps/api/package.json', '{ "name": "@example/api" }');
    await put('packages/domain/package.json', '{ "name": "@example/domain" }');
    await put(
      'config/architecture.json',
      '{ "units": [{ "path": "packages/domain" }, { "path": "apps/api" }] }',
    );
    const folders = { ...CONFIG.folders, 'packages/domain': 'core' };
    const config = { ...CONFIG, folders };
    await put(OWNERSHIP, JSON.stringify(config));
    await put(COUPLING, JSON.stringify(before));
    assert.deepEqual((await checkOwnership(directory)).problems, [
      `${MAP}: out of date; run npm run map`,
    ]);
    await put(MAP, renderMap(config, before));
    const passed = await checkOwnership(directory);
    assert.deepEqual(passed.problems, []);
    assert.deepEqual(passed.report, { ceiling: before.ceiling, published: 1, assembled: [] });
    await put('apps/api/src/new-part.ts', '');
    assert.match((await checkOwnership(directory)).problems[0], /new-part\.ts: has no owner/);
  } finally {
    await removeTestDirectory(directory);
  }
});

test('a link added on purpose to the real product is refused', async () => {
  const product = await loadProduct(root);
  const ceiling = JSON.parse(await readFile(join(root, COUPLING), 'utf8'));
  const inspect = (changes) => {
    const sources = new Map([...product.sources, ...Object.entries(changes)]);
    const { problems, links, ownership } = examineProduct({ ...product, sources });
    assert.deepEqual(problems, []);
    return inspectCoupling(ceiling, links, ownership);
  };
  const file = 'apps/api/src/readiness.ts';
  const text = product.sources.get(file);
  const added = {
    "import type { OciRegistry } from '@proanima/arkvory-application';":
      'packages/application/src/oci-registry.ts#OciRegistry',
    "import './oci-routes.js';": 'apps/api/src/oci-routes.ts#*',
    "const query = 'SELECT 1 FROM arkvory_oci_tags';": 'arkvory_oci_tags',
  };
  for (const [code, target] of Object.entries(added)) {
    const problems = inspect({ [file]: `${code}\n${text}` });
    assert.deepEqual(
      problems.map((problem) => [problem.code, problem.file, problem.line, problem.target]),
      [['new-link', file, 1, target]],
    );
  }
  const links = examineProduct(product).links;
  assert.deepEqual(countKinds(links), ceiling.ceiling);
});

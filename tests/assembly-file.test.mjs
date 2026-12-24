// The assembly file of a process, apps/<name>/src/applications.ts (ADR 0106, decision 4): its links
// to applications are not counted, so nothing else may stand in it and one file may import it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COUPLING, inspectCoupling, listLinks } from '../scripts/policy/coupling.mjs';
import { examineProduct, loadProduct } from '../scripts/policy/product.mjs';
import { renderMap } from '../scripts/policy/repository-map.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

const FILE = 'apps/api/src/applications.ts';
const START = 'apps/api/src/server.ts';
const TYPE = "import type { ApiApplication } from './application.js';";
const REGISTRY = "import { registry } from './registry-application.js';";
const HONEST = `${TYPE}
${REGISTRY}

export const applications: readonly ApiApplication[] = [registry];
`;
/** One process, Registry in its folder and Media as a product of its own. */
const SOURCES = {
  'apps/api/src/index.ts': "export { createServer } from './server.js';",
  'apps/api/src/application.ts': 'export interface ApiApplication { readonly id: string }',
  [FILE]: HONEST,
  [START]: `import { applications } from './applications.js';
export const createServer = () => applications.map(({ id }) => id);`,
  'apps/api/src/other.ts': 'export {};',
  'apps/api/src/registry-application.ts': `import type { ApiApplication } from './application.js';
export const registry: ApiApplication = { id: 'registry' };
export const parseArtifact = () => 1;
export interface Artifact { readonly name: string }
export interface Principal { readonly id: string }`,
  'products/media/server/src/index.ts': "export { application } from './application.js';",
  'products/media/server/src/application.ts': "export const application = { id: 'media' };",
};
const CONFIG = {
  owners: {
    core: { what: 'Основа', uses: [] },
    registry: { what: 'Сборки', uses: ['core'] },
    media: { what: 'Медиатека', uses: ['core'] },
  },
  folders: {
    'apps/api/src': {
      core: ['app*.ts', 'index.ts', 'other.ts', 'server.ts'],
      registry: ['registry-*'],
    },
    'products/media': 'media',
  },
  exceptions: [],
  names: [
    {
      file: 'apps/api/src/registry-application.ts',
      owner: 'core',
      names: ['Principal'],
      reason: 'Вход',
    },
  ],
  tables: {},
  sharedTables: [],
  assembly: { 'apps/api': START },
  wiring: [START],
  releasedMigrations: [],
};

function examine(changes = {}, config = {}) {
  const sources = new Map(
    Object.entries({ ...SOURCES, ...changes }).filter(([, text]) => text !== null),
  );
  return examineProduct({
    config: { ...structuredClone(CONFIG), ...config },
    files: [...sources.keys()],
    sources,
    packages: new Map([
      ['@example/api', 'apps/api/src/index.ts'],
      ['@example/media-server', 'products/media/server/src/index.ts'],
    ]),
  });
}
const passes = (changes, config) => {
  const product = examine(changes, config);
  assert.deepEqual(product.problems, []);
  return product;
};
/** The refusals of the rule, each as `code file:line`, and their texts. */
const refused = (changes, expected, reason) => {
  const { refusals, problems } = examine(changes);
  const found = refusals.map(
    ({ code, file, line }) => `${code} ${file}${line === undefined ? '' : `:${line}`}`,
  );
  assert.deepEqual(found, expected, problems.join('\n'));
  if (reason) assert.match(refusals.map((problem) => problem.reason).join('\n'), reason);
  for (const { reason: why, fix } of refusals) assert.ok(why && fix);
  return refusals;
};
const list = (entries, type = 'readonly ApiApplication[]') =>
  `export const applications: ${type} = [${entries}];`;

test('an honest assembly file names every application once, and its links are not counted', () => {
  const one = passes();
  assert.deepEqual(one.links, []);
  assert.deepEqual(one.assembled, [`${FILE} apps/api/src/registry-application.ts#registry`]);
  const two = passes({
    [FILE]: `// Applications of the API process.
${TYPE}
import { application as media } from '@example/media-server';
${REGISTRY}

/** In the order of start. */
${list('registry, media')}`,
  });
  assert.deepEqual(two.links, []);
  assert.equal(two.assembled.length, 2);
  // A process may have no application yet, and no process needs the file at all.
  assert.deepEqual(passes({ [FILE]: `${TYPE}\n${list('')}` }).assembled, []);
  assert.deepEqual(passes({ [FILE]: null, [START]: 'export const createServer = 1;' }).links, []);
});

test('anything but imports and the list is refused with its line', () => {
  const cases = {
    'export const parse = () => 1;': /neither an import nor the list/,
    'const extra = [registry];': /neither an import nor the list/,
    'if (registry) applications.length;': /neither an import nor the list/,
    'applications.map((one) => one);': /neither an import nor the list/,
    'export default applications;': /neither an import nor the list/,
    'export {};': /neither an import nor the list/,
    'export type { ApiApplication };': /neither an import nor the list/,
    'export function start() {}': /neither an import nor the list/,
    "export { parseArtifact } from './registry-application.js';": /neither an import nor the list/,
    "export * from './registry-application.js';": /neither an import nor the list/,
    "import './registry-application.js';": /takes names in braces/,
    "import * as all from './registry-application.js';": /takes names in braces/,
    "import all from './registry-application.js';": /takes names in braces/,
    "import { parseArtifact } from './registry-application.js';": /does not stand in the list/,
    "import type { Artifact } from './registry-application.js';": /does not stand in the list/,
  };
  for (const [code, reason] of Object.entries(cases))
    refused({ [FILE]: `${HONEST}${code}` }, [`assembly-content ${FILE}:5`], reason);
  const second = `export const applications2 = 1;\n${HONEST}`;
  refused({ [FILE]: second }, [`assembly-content ${FILE}:1`]);
  refused({ [FILE]: `${HONEST}${list('registry')}` }, [`assembly-content ${FILE}:5`]);
});

test('an entry of the list is a bare imported name', () => {
  for (const entry of [
    'registry()',
    'enabled ? registry : registry',
    '...registry',
    '{ ...registry }',
    '{ id: "registry" }',
    'registry.routes',
    '() => registry',
    'registry as ApiApplication',
    'await import("./registry-application.js")',
    '"registry"',
  ])
    refused(
      { [FILE]: `${TYPE}\n${REGISTRY}\n${list(`registry, ${entry}`)}` },
      [`assembly-content ${FILE}:3`],
      /name of an imported application, once/,
    );
  refused(
    { [FILE]: `${TYPE}\n${REGISTRY}\n${list('registry, registry')}` },
    [`assembly-content ${FILE}:3`],
    /name of an imported application, once/,
  );
});

test('the list itself is an exported constant with a type of the process', () => {
  const shapes = [
    'export let applications: readonly ApiApplication[] = [registry];',
    'export const applications: readonly ApiApplication[] = [registry], more = 1;',
    'export const applications: readonly ApiApplication[] = [registry].concat();',
    'export const applications: readonly ApiApplication[] = Object.freeze([registry]);',
    'export const apps: readonly ApiApplication[] = [registry];',
    'const applications: readonly ApiApplication[] = [registry];',
    'export declare const applications: readonly ApiApplication[];',
  ];
  for (const shape of shapes)
    refused(
      { [FILE]: `${TYPE}\n${REGISTRY}\n${shape}` },
      [`assembly-content ${FILE}:3`, `assembly-content ${FILE}:1`],
      /neither an import nor the list[\s\S]*no list applications/,
    );
  refused({ [FILE]: '' }, [`assembly-content ${FILE}:1`], /no list applications/);

  // Without a type of Core the importer would see everything the application has.
  for (const code of [
    'export const applications = [registry];',
    'export const applications = [registry] as const;',
    'export const applications = [registry] satisfies readonly ApiApplication[];',
    list('registry', 'ApiApplication[]'),
    list('registry', 'readonly (typeof registry)[]'),
    list('registry', "readonly import('./registry-application.js').Artifact[]"),
    list('registry', 'readonly [ApiApplication]'),
  ]) {
    const { refusals } = examine({ [FILE]: `${TYPE}\n${REGISTRY}\n${code}` });
    assert.ok(refusals.length, code);
    assert.ok(
      refusals.every((problem) => problem.code === 'assembly-content'),
      code,
    );
  }
  refused(
    {
      [FILE]: `import type { Artifact } from './registry-application.js';\n${REGISTRY}\n${list('registry', 'readonly Artifact[]')}`,
    },
    [`assembly-content ${FILE}:1`],
    /has to belong to core/,
  );
  refused(
    {
      [FILE]: `import { ApiApplication } from './application.js';\n${REGISTRY}\n${list('registry')}`,
    },
    [`assembly-content ${FILE}:3`, `assembly-content ${FILE}:1`],
    /import type/,
  );
});

test('an application has one entrance, so its parts cannot be listed one by one', () => {
  refused(
    {
      [FILE]: `${TYPE}\nimport { parseArtifact, registry } from './registry-application.js';\n${list('registry, parseArtifact')}`,
    },
    [`assembly-content ${FILE}:2`],
    /registry stands in the list twice/,
  );
  // Code of Core and of others is no application either.
  refused(
    { [FILE]: `${TYPE}\nimport { createServer } from './index.js';\n${list('createServer')}` },
    [`assembly-content ${FILE}:2`],
    /createServer belongs to core/,
  );
  refused(
    { [FILE]: `${TYPE}\nimport { join } from 'node:path';\n${list('join')}` },
    [`assembly-content ${FILE}:2`],
    /join belongs to no owner/,
  );
});

test('the name of the file is kept for its place', () => {
  for (const path of [
    'apps/api/src/parts/applications.ts',
    'apps/api/applications.ts',
    'apps/worker/src/applications.ts',
    'packages/domain/src/applications.ts',
    'products/media/server/src/applications.ts',
    'apps/worker/src/Applications.ts',
  ]) {
    const folders = { ...CONFIG.folders, 'packages/domain': 'core', 'apps/worker': 'core' };
    folders['apps/api'] = 'core';
    const { refusals } = examine({ [path]: HONEST }, { folders });
    assert.deepEqual(
      refusals.map(({ code, file }) => [code, file]),
      [['assembly-place', path]],
    );
    assert.match(refusals[0].reason, /apps\/api\/src\/applications\.ts/);
  }
});

test('the file belongs to the owner of the process, not to an application', () => {
  const folders = structuredClone(CONFIG.folders);
  folders['apps/api/src'] = {
    core: ['application.ts', 'index.ts', 'other.ts', 'server.ts'],
    registry: ['applications.ts', 'registry-*'],
  };
  const { refusals, assembled } = examine({}, { folders });
  assert.equal(refusals[0].code, 'assembly-place');
  assert.match(
    refusals[0].reason,
    /belongs to registry, but apps\/api\/src\/server\.ts imports it/,
  );
  assert.deepEqual(assembled, []);
});

test('only the start of the process imports the file, and it does not pass the list on', () => {
  const OTHER = 'apps/api/src/other.ts';
  for (const code of [
    "import { applications } from './applications.js';",
    "import type { applications } from './applications.js';",
    "export { applications } from './applications.js';",
    "export * from './applications.js';",
    "export const load = () => import('./applications.js');",
    "export type List = typeof import('./applications.js').applications;",
    "new Worker(new URL('./applications.js', import.meta.url));",
  ])
    refused({ [OTHER]: code }, [`assembly-import ${OTHER}:1`], /Only apps\/api\/src\/server\.ts/);
  // An application does not look at its neighbours, and a public file does not offer the list.
  const inside = 'apps/api/src/registry-application.ts';
  refused({ [inside]: `${SOURCES[inside]}\nimport { applications } from './applications.js';` }, [
    `assembly-import ${inside}:6`,
  ]);
  refused({ 'apps/api/src/index.ts': "export { applications } from './applications.js';" }, [
    'assembly-import apps/api/src/index.ts:1',
  ]);
  refused(
    { [START]: `${SOURCES[START]}\nexport { applications } from './applications.js';` },
    [`assembly-import ${START}:3`],
    /not exported further/,
  );
});

test('the start of the process does not give the list on under any name', () => {
  for (const code of [
    'export { applications };',
    'export { applications as list };',
    'export { applications as default };',
    'export default applications;',
    'export default (applications as readonly ApiApplication[]);',
    'export = applications;',
    'export const list = applications;',
    'export let list: readonly unknown[] = applications!;',
    'export const one = 1, list = applications satisfies readonly unknown[];',
  ])
    refused(
      { [START]: `${SOURCES[START]}\n${code}` },
      [`assembly-import ${START}:3`],
      /not exported further, here from applications/,
    );
  // Another name of the import changes nothing.
  for (const code of [
    "import { applications as all } from './applications.js';\nexport default all;",
    "import * as all from './applications.js';\nexport default all;",
    "import * as all from './applications.js';\nexport const list = all.applications;",
  ])
    refused({ [START]: code }, [`assembly-import ${START}:2`], /here from all/);
  // What the start makes of the list is its own, and so are names that only look alike.
  for (const code of [
    'export const names = applications.map(({ id }) => id);',
    'export const count = applications.length;',
    'export default createServer;',
    'export default createServer();',
    'export const state = { applications: [] };\nexport const own = state.applications;',
    'const list = 1;\nexport { list };',
    'export type List = readonly string[];',
  ])
    assert.deepEqual(passes({ [START]: `${SOURCES[START]}\n${code}` }).links, []);
});

test('a link moved behind the assembly file is still counted', () => {
  const linksOf = (changes) =>
    passes(changes).links.map(({ kind, file, target }) => `${kind} ${file} ${target}`);
  // Around the file: Core passes a part of Registry on under a name of its own.
  assert.deepEqual(
    linksOf({
      'apps/api/src/other.ts': "export { registry } from './registry-application.js';",
      [FILE]: HONEST.replace('./registry-application.js', './other.js'),
    }),
    ['logic apps/api/src/other.ts apps/api/src/registry-application.ts#registry'],
  );
  // The type of the list cannot carry types of Registry out: Core would have to name them.
  assert.deepEqual(
    linksOf({
      'apps/api/src/application.ts': `import type { Artifact } from './registry-application.js';
export interface ApiApplication { readonly id: string; readonly artifact?: Artifact }`,
    }),
    ['logic apps/api/src/application.ts apps/api/src/registry-application.ts#Artifact'],
  );
  // A cast in the start needs the type, and the type is a link.
  assert.deepEqual(
    linksOf({
      [START]: `${SOURCES[START]}\nimport type { Artifact } from './registry-application.js';\nexport const first = applications[0] as unknown as Artifact;`,
    }),
    [`wiring ${START} apps/api/src/registry-application.ts#Artifact`],
  );
  // A shared name that still lives with Registry is a link in the assembly file as well.
  assert.deepEqual(
    linksOf({
      [FILE]: `import type { Principal } from './registry-application.js';\n${REGISTRY}\n${list('registry', 'readonly Principal[]')}`,
    }),
    [`types ${FILE} apps/api/src/registry-application.ts#Principal`],
  );
  // While the file is not accepted, its links count like those of any other file.
  const broken = examine({ [FILE]: `${HONEST}export const more = registry;` });
  assert.equal(broken.links.length, 1);
  assert.deepEqual(broken.assembled, []);
});

test('the list of processes names a folder of apps and the file that starts it', () => {
  const bare = { [FILE]: null, [START]: 'export const createServer = 1;' };
  const problems = (assembly) => examine(bare, { assembly }).problems;
  assert.deepEqual(problems({ 'apps/api': START }), []);
  assert.match(problems({ 'packages/domain': START })[0], /packages\/domain is not a process/);
  assert.match(problems({ 'apps/worker': START })[0], /has to be the file in apps\/worker\/src/);
  assert.match(problems({ 'apps/api': FILE })[0], /has to be the file in apps\/api\/src/);
  assert.match(problems({ 'apps/api': 'apps/api/src/gone.ts' })[0], /missing file: .*gone\.ts/);
  const page = renderMap(CONFIG, listLinks([]));
  assert.match(page, /- `apps\/api\/src\/applications\.ts` импортирует только `apps\/api\/src/);
  assert.doesNotMatch(renderMap({ ...CONFIG, assembly: {} }, listLinks([])), /Файлы сборки/);
});

test('one entrance of Registry in the real product adds no link, and nothing hides behind it', async () => {
  const product = await loadProduct(root);
  const ceiling = JSON.parse(await readFile(join(root, COUPLING), 'utf8'));
  const entrance = 'apps/api/src/registry-application.ts';
  const port = 'apps/api/src/application.ts';
  const routes = 'apps/api/src/api-routes.ts';
  const config = structuredClone(product.config);
  config.folders['apps/api/src'].core.push('application.ts', 'applications.ts');
  config.folders['apps/api/src'].registry.push('registry-application.ts');
  const inspect = (changes) => {
    const sources = new Map([...product.sources, ...Object.entries(changes)]);
    const files = [...new Set([...product.files, ...sources.keys()])];
    const { problems, links, assembled, ownership } = examineProduct({
      ...product,
      config,
      files,
      sources,
    });
    return { problems, assembled, links, found: inspectCoupling(ceiling, links, ownership) };
  };
  const start = product.sources.get(START);
  const honest = {
    [port]: 'export interface ApiApplication { readonly id: string }',
    [entrance]: `import { registerOciRoutes } from './oci-routes.js';
export const registry = { id: 'registry', routes: [registerOciRoutes] };`,
    [FILE]: HONEST,
    [START]: `import { applications } from './applications.js';\n${start}`,
  };
  const before = examineProduct(product);
  const { problems, assembled, links, found } = inspect(honest);
  assert.deepEqual(problems, []);
  assert.deepEqual(found, [], 'the entrance itself is no new link');
  // Beside the entrances the product has already, such as the one of the worker, only this one.
  assert.deepEqual(assembled, [...before.assembled, `${FILE} ${entrance}#registry`]);
  assert.equal(links.length, before.links.length);
  // The same entrance taken by any other file of Core is a new link.
  const direct = inspect({
    ...honest,
    [routes]: `import { registry } from './registry-application.js';\n${product.sources.get(routes)}`,
  });
  assert.deepEqual(
    direct.found.map(({ code, target }) => [code, target]),
    [['new-link', `${entrance}#registry`]],
  );
  // Parts of Registry collected in the assembly file and taken from there are refused.
  const hidden = inspect({
    ...honest,
    [FILE]: `${HONEST}export { registerOciRoutes } from './oci-routes.js';`,
    [routes]: `import { registerOciRoutes as hidden } from './applications.js';\n${product.sources.get(routes)}`,
  });
  assert.deepEqual(
    hidden.problems.map((problem) => problem.split('\n')[0]),
    [`assembly-content: ${FILE}:5`, `assembly-import: ${routes}:1`],
  );
});

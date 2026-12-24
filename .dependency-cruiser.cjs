const { units } = require('./config/architecture.json');

const WORKSPACES = '^(apps|packages|products)/';
const PUBLIC_ENTRY = '(?:packages/[^/]+|products/[^/]+/[^/]+)/src/index\\.ts$';
/** The one file of a process that may name products; scripts/policy/assembly.mjs keeps it bare. */
const ASSEMBLY = '^apps/[^/]+/src/applications\\.ts$';

module.exports = {
  forbidden: [
    { name: 'no-cycles', severity: 'error', from: {}, to: { circular: true } },
    { name: 'no-unresolved', severity: 'error', from: {}, to: { couldNotResolve: true } },
    {
      name: 'no-unknown-workspaces',
      severity: 'error',
      from: { path: WORKSPACES, pathNot: `^(?:${units.map((u) => u.path).join('|')})/` },
      to: {},
    },
    // Borders of products (ADR 0106). They hold whatever `allowed` of a unit says.
    {
      name: 'packages-know-no-product',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^products/' },
    },
    {
      name: 'products-only-in-the-assembly-file',
      severity: 'error',
      from: { path: '^apps/', pathNot: ASSEMBLY },
      to: { path: '^products/' },
    },
    {
      name: 'products-know-no-app',
      severity: 'error',
      from: { path: '^products/' },
      to: { path: '^apps/' },
    },
    {
      name: 'products-know-no-neighbour',
      severity: 'error',
      from: { path: '^products/([^/]+)/' },
      to: { path: '^products/', pathNot: '^products/$1/' },
    },
    ...units.flatMap((unit) => [
      {
        name: `${unit.path.replaceAll('/', '-')}-workspace-names-only`,
        severity: 'error',
        from: { path: `^${unit.path}/` },
        to: {
          path: WORKSPACES,
          pathNot: `^${unit.path}/`,
          dependencyTypes: ['local'],
        },
      },
      {
        name: `${unit.path.replaceAll('/', '-')}-allowed-layers`,
        severity: 'error',
        from: { path: `^${unit.path}/` },
        to: {
          path: WORKSPACES,
          pathNot: `^(?:${[unit.path, ...unit.allowed].join('|')})/`,
        },
      },
      {
        name: `${unit.path.replaceAll('/', '-')}-public-entries`,
        severity: 'error',
        from: { path: `^${unit.path}/` },
        to: {
          path: WORKSPACES,
          pathNot: `^(?:${unit.path}/|${PUBLIC_ENTRY})`,
        },
      },
    ]),
    {
      name: 'pure-core-no-external-runtime',
      severity: 'error',
      from: { path: '^packages/(domain|application|extension-api|app-api)/' },
      to: {
        dependencyTypes: [
          'core',
          'npm',
          'npm-dev',
          'npm-optional',
          'npm-peer',
          'npm-bundled',
          'npm-no-pkg',
          'npm-unknown',
        ],
        pathNot: '^packages/',
      },
    },
    {
      name: 'portable-layers-no-node',
      severity: 'error',
      from: {
        path: '^(packages/(domain|application|contracts|extension-api|app-api|sdk)|products/[^/]+/(contracts|sdk|web)|apps/web)/',
      },
      to: { dependencyTypes: ['core'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // dist/ and the extension API report are built declarations, not sources.
    exclude: { path: '(/dist/|^packages/extension-api/api-report\\.d\\.ts$)' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['arkvory-source', 'types', 'import', 'node', 'default'],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};

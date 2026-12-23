import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { apiOperations } from '@proanima/arkvory-contracts';
import { serviceActions } from '@proanima/arkvory-domain';
import { parseModuleSelections } from '@proanima/arkvory-infrastructure';
import { createServer, loadConfig } from '../../apps/api/dist/index.js';
import { initialUpdateSnapshot } from '../../apps/deploy/dist/update-monitor.js';
import { assertBaseline } from '../baseline.mjs';
import { setup } from './fixture.mjs';
import {
  bearer,
  fileKeys,
  managedKey,
  refused,
  registeredRoutes,
  sampleRequest,
  signIn,
} from './route-probe.mjs';

const FILE = 'tests/integration/server-baseline.test.mjs';
const share = { slots: 2, slot: 0, bytesPerSecond: 131072, perPrincipalBytesPerSecond: 131072 };
const digest = `sha256:${'a'.repeat(64)}`;
const oid = 'a'.repeat(64);
const lfsJson = { 'content-type': 'application/vnd.git-lfs+json' };

/**
 * Requests of the protocols beside OpenAPI. npm and the image registry take every path through
 * one wildcard route each and name it themselves, so the router cannot list what is inside:
 * these are the forms `npmTarget` and `parseOciPath` know.
 */
const protocolRequests = [
  ['GET', '/v2/'],
  ['GET', '/v2/releases/tool/tags/list'],
  ['GET', '/v2/releases/tool/manifests/latest'],
  [
    'PUT',
    '/v2/releases/tool/manifests/latest',
    { headers: { 'content-type': 'application/vnd.oci.image.manifest.v1+json' }, payload: '{}' },
  ],
  ['DELETE', `/v2/releases/tool/manifests/${digest}`],
  ['GET', `/v2/releases/tool/blobs/${digest}`],
  ['DELETE', `/v2/releases/tool/blobs/${digest}`],
  ['POST', '/v2/releases/tool/blobs/uploads/'],
  ['GET', `/v2/releases/tool/blobs/uploads/${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}`],
  ['GET', `/v2/releases/tool/referrers/${digest}`],
  ['GET', '/npm/releases/-/v1/search'],
  ['GET', '/npm/releases/tool'],
  ['PUT', '/npm/releases/tool'],
  ['DELETE', '/npm/releases/tool'],
  ['GET', '/npm/releases/tool/-/tool-1.0.0.tgz'],
  ['GET', '/npm/releases/-/package/tool/dist-tags'],
  ['PUT', '/npm/releases/-/package/tool/dist-tags/beta', { payload: '"1.0.0"' }],
  ['DELETE', '/npm/releases/-/package/tool/dist-tags/beta'],
  ...['download', 'upload'].map((operation) => [
    'POST',
    '/lfs/releases/objects/batch',
    { headers: lfsJson, payload: JSON.stringify({ operation, objects: [{ oid, size: 1 }] }) },
    operation,
  ]),
  ['GET', `/lfs/releases/objects/${oid}`],
  ['PUT', `/lfs/releases/objects/${oid}`, { headers: { 'content-length': '1' }, payload: 'x' }],
  ['GET', '/lfs/releases/locks'],
  ['POST', '/lfs/releases/locks', { headers: lfsJson, payload: '{"path":"a.bin"}' }],
  ['POST', '/lfs/releases/locks/verify', { headers: lfsJson, payload: '{}' }],
  ['POST', '/lfs/releases/locks/none/unlock', { headers: lfsJson, payload: '{}' }],
];

async function fixture(t, overrides = {}) {
  const keys = fileKeys();
  const { result: f, routes } = await registeredRoutes(() =>
    setup(t, {
      keys: Object.values(keys).map((key) => key.entry),
      maxRequests: 1000,
      logLevel: 'error',
      ...overrides,
    }),
  );
  const headers = Object.fromEntries(
    Object.entries(keys).map(([name, key]) => [name, bearer(key.token)]),
  );
  return { f, routes, headers };
}

/** Starts another server on the same data; `use` gets it with the routes it registered. */
async function withServer(config, use) {
  const { result: app, routes } = await registeredRoutes(() => createServer(config));
  try {
    return await use(app, routes);
  } finally {
    await app.close();
  }
}

const routeName = (operation) => `${operation.method.toUpperCase()} ${operation.route}`;
const accessName = ({ access }) =>
  access.kind === 'repository' ? `repository [${access.actions.join(', ')}]` : access.kind;

/** Who is let through; an answer 404 hides an object from one principal while another gets it. */
async function openTo(app, principals, request) {
  const answers = [];
  for (const [name, headers] of Object.entries(principals))
    answers.push([
      name,
      await app.inject({ ...request, headers: { ...request.headers, ...headers } }),
    ]);
  const found = answers.some(([, response]) => response.statusCode < 300);
  const open = answers.filter(
    ([, response]) => !refused(response) && !(found && response.statusCode === 404),
  );
  return open.map(([name]) => name).join(', ') || 'nobody';
}

/** Settings that close an operation while its route stays; the value opens it (null: a mailbox). */
const settings = [
  ['ARKVORY_ALLOW_REGISTRATION', 'true', 'allowRegistration'],
  ['ARKVORY_HUB_URL', 'http://127.0.0.1:9', 'hub'],
  ['ARKVORY_UPDATE_CONTROL_DIR', null, 'updateControlDirectory'],
];

/** The operations this server refuses the administrator, each with the refusal. */
async function closedOperations(app, administrator, operations) {
  const closed = new Map();
  for (const operation of operations) {
    const request = sampleRequest(operation);
    const response = await app.inject({
      ...request,
      headers: { ...request.headers, ...administrator },
    });
    if ([403, 503].includes(response.statusCode))
      closed.set(
        operation,
        `${String(response.statusCode)} ${response.body && response.json().reason}`,
      );
  }
  return closed;
}

/** The mailbox a connected host updater keeps: without its fresh status requests stay refused. */
async function updateMailbox(f) {
  const directory = join(f.directory, 'updates');
  await mkdir(join(directory, 'status'), { recursive: true });
  await mkdir(join(directory, 'inbox'));
  const state = { automatic: false, pin: null, current: { version: '1.0.0', schema: 54 } };
  const snapshot = initialUpdateSnapshot(state, new Date().toISOString());
  await writeFile(join(directory, 'status', 'snapshot.json'), JSON.stringify(snapshot));
  return directory;
}

/** What a disabled module or an absent setting takes away, by starting the server without it. */
async function switchesOf(f, routes, administrator) {
  const owner = new Map();
  const closed = await closedOperations(f.app, administrator, apiOperations);
  await f.app.close();
  for (const id of ['lfs', 'npm', 'oci']) {
    const modules = parseModuleSelections({ format: 1, modules: { [id]: { enabled: false } } });
    await withServer({ ...f.config, modules }, async (app, left) => {
      await app.ready();
      for (const route of routes) if (!left.includes(route)) owner.set(route, `module ${id}`);
    });
  }
  const keysFile = join(f.directory, 'baseline-keys.json');
  const keys = f.config.keys.map(({ sha256, principal }) => ({ sha256, ...principal }));
  await writeFile(keysFile, JSON.stringify(keys));
  const mailbox = await updateMailbox(f);
  for (const [name, value, field] of settings) {
    const loaded = await loadConfig({
      ARKVORY_DATABASE_URL: f.config.databaseUrl,
      ARKVORY_DATA_DIR: f.directory,
      ARKVORY_KEYS_FILE: keysFile,
      [name]: value ?? mailbox,
    });
    await withServer({ ...f.config, [field]: loaded[field] }, async (app) => {
      const still = await closedOperations(app, administrator, closed.keys());
      for (const [operation, answer] of closed)
        if (still.get(operation) !== answer) owner.set(routeName(operation), `setting ${name}`);
    });
  }
  return owner;
}

/** A second GET line for HEAD would repeat it: both are one route with one answer. */
function withoutHead(lines) {
  const result = {};
  for (const [name, line] of Object.entries(lines)) {
    const get = name.replace(/^HEAD /, 'GET ');
    if (get !== name && lines[get] === line.replace(/Head;/, ';')) continue;
    result[name] = line;
  }
  return result;
}

const readerConfig = (f) => ({
  ...f.config,
  role: 'reader',
  sharedDownloads: { ...share, slot: 1 },
});

async function readerAnswers(f, administrator, operations) {
  return withServer(readerConfig(f), async (reader, routes) => {
    const answers = new Map();
    for (const operation of operations) {
      const request = sampleRequest(operation);
      const response = await reader.inject({
        ...request,
        headers: { ...request.headers, ...administrator },
      });
      const readOnly = response.statusCode === 405 && response.json().code === 'read_only';
      answers.set(routeName(operation), readOnly ? 'read only' : 'served');
    }
    return { answers, routes };
  });
}

/** One line about an operation of OpenAPI, as the running servers answer it. */
async function documentedLine(app, principals, operation, reader, off) {
  const open =
    operation.access.kind === 'public'
      ? 'anyone'
      : await openTo(app, principals, sampleRequest(operation));
  const name = routeName(operation);
  return [
    operation.operationId,
    `access ${accessName(operation)}`,
    `open to ${open}`,
    `read gateway ${reader.answers.get(name)}`,
    `off ${off}`,
  ].join('; ');
}

/** Files behind the two console routes with a parameter. */
const consoleFiles = {
  '/console/locales/:file': '/console/locales/de.json',
  '/console/flags/:file': '/console/flags/de.svg',
};

/** One line about a route OpenAPI does not describe. */
async function otherLine(app, name, reader, off) {
  const [method, route] = name.split(' ');
  const url = consoleFiles[route] ?? route;
  const known = !/[:*]/.test(url);
  const answer = known
    ? `without a credential ${String((await app.inject({ method, url })).statusCode)}`
    : 'access in server-protocol-paths.json';
  return [
    'not in OpenAPI',
    answer,
    `read gateway ${reader.routes.includes(name) ? 'registered' : 'absent'}`,
    `off ${off}`,
  ].join('; ');
}

test('every route of the server, who may call it and what removes it', async (t) => {
  // One API at a time holds the database: this one is closed before the next starts.
  const plain = await fixture(t);
  const switches = await switchesOf(plain.f, plain.routes, plain.headers.administrator);
  const { f, routes, headers } = await fixture(t, { sharedDownloads: share });
  assert.equal(new Set(routes).size, routes.length, 'a route is registered twice');
  const principals = {
    ...headers,
    person: await signIn(f.app, headers.administrator),
    'service key': await managedKey(f.app, headers.administrator, 'all-actions', serviceActions),
  };
  // Logging out ends the session the other probes use.
  const operations = [...apiOperations].sort(
    (a, b) => Number(a.operationId === 'logout') - Number(b.operationId === 'logout'),
  );
  const reader = await readerAnswers(f, headers.administrator, operations);
  const documented = new Map(operations.map((operation) => [routeName(operation), operation]));
  for (const name of documented.keys())
    assert.ok(routes.includes(name), `OpenAPI documents ${name}, the server does not register it`);
  const lines = {};
  for (const [name, operation] of documented) {
    const off = switches.get(name) ?? 'never';
    lines[name] = await documentedLine(f.app, principals, operation, reader, off);
  }
  for (const name of routes.filter((route) => !documented.has(route)))
    lines[name] = await otherLine(f.app, name, reader, switches.get(name) ?? 'never');
  await assertBaseline('server-routes', withoutHead(lines), FILE);
});

/** The status the administrator gets for each protocol request. */
async function protocolStatuses(app, administrator) {
  const statuses = [];
  for (const [method, url, options = {}] of protocolRequests) {
    const headers = { ...options.headers, ...administrator };
    statuses.push((await app.inject({ method, url, ...options, headers })).statusCode);
  }
  return statuses;
}

test('protocol paths beside OpenAPI: who may call them and which rights a key needs', async (t) => {
  const { f, headers } = await fixture(t, { sharedDownloads: share });
  const { administrator } = headers;
  const partial = {};
  for (const action of serviceActions)
    partial[action] = await managedKey(
      f.app,
      administrator,
      `without-${action.replace('.', '-')}`,
      serviceActions.filter((one) => one !== action),
    );
  const statuses = await protocolStatuses(f.app, administrator);
  const reader = await withServer(readerConfig(f), (app) => protocolStatuses(app, administrator));
  const lines = {};
  for (const [index, [method, url, options = {}, note]] of protocolRequests.entries()) {
    const request = { method, url, ...options };
    const open = await openTo(f.app, { nobody: {}, ...headers }, request);
    const needs = [];
    for (const [action, key] of Object.entries(partial))
      if (refused(await f.app.inject({ ...request, headers: { ...request.headers, ...key } })))
        needs.push(action);
    lines[`${method} ${url}${note ? ` (${note})` : ''}`] = [
      `open to ${open}`,
      `a key needs [${needs.join(', ')}]`,
      `administrator gets ${String(statuses[index])}`,
      `on a read gateway ${String(reader[index])}`,
    ].join('; ');
  }
  await assertBaseline('server-protocol-paths', lines, FILE);
});

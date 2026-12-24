// The description of the API and the table of rights, compared with the reviewed
// tests/fixtures/api-description.json. Both are put together from the parts of the core and of the
// applications, and their order is published: in openapi.json, in the reference of the site and in
// the answer of the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  apiMethods,
  apiOperations,
  apiSurfaces,
  openApiDocument,
  openApiSurface,
} from '@proanima/arkvory-contracts';
// Not a public name of the package: the site reads the table from the same file.
import { operationPolicies } from '../packages/contracts/dist/operation-policy.js';
import { assertBaseline } from './baseline.mjs';

/** Of the text and not of the value, so the order of keys counts. */
const fingerprint = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** Every method of every address in the order they are written down: [name, address, method]. */
const inOrder = (table) =>
  Object.entries(table).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((key) => apiMethods.includes(key))
      .map((method) => [`${method.toUpperCase()} ${path}`, path, method]),
  );

/** Which operation stands before each one. */
function places(table, operationId) {
  let last = 'nothing';
  return new Map(
    inOrder(table).map(([name, path, method]) => {
      const place = [name, last];
      last = operationId(path, method);
      return place;
    }),
  );
}

const written = (value) => (Array.isArray(value) ? value.join('+') : String(value));
const rights = ({ kind, ...rest }) =>
  [kind, ...Object.entries(rest).map(([name, value]) => `${name}=${written(value)}`)].join(' ');

/** One line for each operation: its rights, its two neighbours and a print of all that is said. */
function described() {
  const { paths } = openApiDocument;
  const inDocument = places(paths, (path, method) => paths[path][method].operationId);
  const inTable = places(
    operationPolicies,
    (path, method) => operationPolicies[path][method].operationId,
  );
  return inOrder(paths).map(([name, path, method]) => {
    const operation = paths[path][method];
    // A HEAD without rights of its own takes those of GET and is not in the table.
    const neighbour = inTable.get(name);
    return [
      name,
      [
        operation.operationId,
        rights(operation['x-arkvory-authorization']),
        `after ${inDocument.get(name)}`,
        ...(neighbour === undefined ? [] : [`rights after ${neighbour}`]),
        fingerprint([paths[path].parameters, operation]),
      ].join('; '),
    ];
  });
}

/** Prints of the whole parts: they also hold what no line above names. */
function wholes() {
  const { paths, components, ...head } = openApiDocument;
  return [
    ['the document', openApiDocument],
    ['the document, its head', head],
    ['the document, its addresses', paths],
    ...Object.entries(components).map(([name, part]) => [`the document, its ${name}`, part]),
    ...apiSurfaces.map((surface) => [`the surface ${surface}`, openApiSurface(surface)]),
    ['the list of operations', apiOperations],
    ['the table of rights', operationPolicies],
  ].map(([name, value]) => [name, fingerprint(value)]);
}

test('the description of the API, its surfaces and the table of rights are unchanged with their order', async () => {
  await assertBaseline(
    'api-description',
    Object.fromEntries([...described(), ...wholes()]),
    'tests/api-description.test.mjs',
  );
});

test('the published file is the description of the package to the byte', async () => {
  const file = new URL('../packages/contracts/dist/openapi.json', import.meta.url);
  assert.equal(await readFile(file, 'utf8'), `${JSON.stringify(openApiDocument, null, 2)}\n`);
});

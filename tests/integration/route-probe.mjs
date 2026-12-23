import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { openApiDocument } from '@proanima/arkvory-contracts';
import { serviceActions } from '@proanima/arkvory-domain';

const ID = '00000000-0000-4000-8000-000000000000';
const parameters = {
  repository: 'releases',
  index: '1',
  assetPath: 'tool.bin',
  stage: 'release',
  id: ID,
  userId: ID,
  accountId: ID,
  tokenId: ID,
};
const strings = [
  ID,
  'a'.repeat(64),
  '1024',
  'releases',
  'release',
  'sample-name-0001',
  'https://site.example',
  '2026-01-01T00:00:00.000Z',
  '1.0.0',
  `sha256:${'a'.repeat(64)}`,
  'A'.repeat(43),
  '/api/v1/repositories',
];

/**
 * Every route Fastify registers while `start` runs, read from its own diagnostics channel: the
 * router is the source, not a list kept by hand, and the product needs no hook for it.
 */
export async function registeredRoutes(start) {
  const routes = [];
  const listener = ({ fastify }) =>
    fastify.addHook('onRoute', ({ method, url }) => {
      for (const one of [method].flat()) routes.push(`${one} ${url}`);
    });
  subscribe('fastify.initialization', listener);
  try {
    return { result: await start(), routes };
  } finally {
    unsubscribe('fastify.initialization', listener);
  }
}

function sampleObject(schema) {
  const names = [...(schema.required ?? [])];
  for (const name of Object.keys(schema.properties ?? {}))
    if (names.length < (schema.minProperties ?? 0) && !names.includes(name)) names.push(name);
  return Object.fromEntries(names.map((name) => [name, sample(schema.properties[name], name)]));
}

/** The smallest value the published schema accepts: enough to reach the check of rights. */
function sample(schema, name) {
  const variant = (schema.oneOf ?? schema.anyOf)?.find((one) => one.type !== 'null') ?? schema;
  if (variant.const !== undefined) return variant.const;
  if (variant.enum) return variant.enum[0];
  if (variant.default !== undefined) return variant.default;
  const type = [variant.type].flat().find((one) => one !== 'null');
  if (type === 'object' || variant.properties) return sampleObject(variant);
  if (type === 'array')
    return Array.from({ length: variant.minItems ?? 0 }, () => sample(variant.items, name));
  if (type === 'boolean') return false;
  if (type === 'integer' || type === 'number') return variant.minimum ?? 0;
  if (variant.format === 'date-time') return '2026-01-01T00:00:00.000Z';
  if (variant.format === 'uri') return 'https://site.example';
  const value = strings.find(
    (text) =>
      (!variant.pattern || new RegExp(variant.pattern, 'u').test(text)) &&
      text.length >= (variant.minLength ?? 0) &&
      text.length <= (variant.maxLength ?? Infinity),
  );
  assert.ok(value, `No sample for "${name}" (${JSON.stringify(variant)}): add one to route-probe`);
  return value;
}

/** A request the operation's own schemas accept; `real` replaces parameters and the body. */
export function sampleRequest(operation, real = {}) {
  const item = openApiDocument.paths[operation.path];
  const document = item[operation.method];
  const declared = [...(item.parameters ?? []), ...(document.parameters ?? [])];
  const required = (place) => declared.filter((one) => one.required && one.in === place);
  const values = { ...parameters, ...real.parameters };
  const path = operation.path.replace(/\{(\w+)\}/g, (_all, name) => {
    assert.ok(values[name], `No sample for the path parameter "${name}": add one to route-probe`);
    return values[name];
  });
  const query = new URLSearchParams(
    required('query').map((one) => [one.name, String(sample(one.schema, one.name))]),
  ).toString();
  const headers = Object.fromEntries(
    required('header').map((one) => [one.name.toLowerCase(), String(sample(one.schema, one.name))]),
  );
  const [type, content] = Object.entries(document.requestBody?.content ?? {})[0] ?? [];
  if (type) headers['content-type'] = type;
  const json = type === 'application/json';
  const payload = json ? (real.payload ?? sample(content.schema, 'body')) : Buffer.from('x');
  return {
    method: operation.method.toUpperCase(),
    url: query ? `${path}?${query}` : path,
    headers,
    ...(type ? { payload } : {}),
  };
}

const reasonOf = (response) => {
  try {
    return response.json().reason;
  } catch {
    return undefined;
  }
};

/** Refused for who is asking, not for what the sample request says. */
export function refused(response) {
  if (response.statusCode === 403) return true;
  return (
    response.statusCode === 401 &&
    !['invalid_credentials', 'current_password_invalid'].includes(reasonOf(response))
  );
}

/** Keys of the key file, one per level of rights this version of the file can express. */
export function fileKeys() {
  const key = (id, repositories, permissions, extra = {}) => {
    const token = `${id}-`.padEnd(48, 'x');
    const sha256 = createHash('sha256').update(token).digest('hex');
    return { token, entry: { sha256, principal: { id, repositories, permissions, ...extra } } };
  };
  const all = { administrator: true, serviceAdministrator: true };
  return {
    foreign: key('foreign', ['elsewhere'], ['read', 'write']),
    reader: key('reader', ['releases'], ['read']),
    writer: key('writer', ['releases'], ['read', 'write']),
    administrator: key('administrator', ['releases', 'elsewhere'], ['read', 'write'], all),
  };
}

export const bearer = (token) => ({ authorization: `Bearer ${token}` });

/** A person's session without a role or a group. */
export async function signIn(app, administrator) {
  const person = { name: 'plain-user', password: 'correct horse battery 1' };
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/users',
    headers: administrator,
    payload: { ...person, administrator: false },
  });
  assert.equal(created.statusCode, 201, created.body);
  const session = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: person });
  assert.equal(session.statusCode, 200, session.body);
  return bearer(session.json().token);
}

/**
 * An active managed key with exactly `actions` on the repository `releases`. It has every right
 * on `elsewhere`: a refusal then never comes from the target of a promotion.
 */
export async function managedKey(app, administrator, name, actions) {
  const on = (id, granted) => ({ resource: { kind: 'repository', id }, actions: granted });
  const bindings = [on('releases', actions), on('elsewhere', serviceActions)];
  const call = async (url, headers, payload) => {
    const response = await app.inject({ method: 'POST', url: `/api/v1${url}`, headers, payload });
    assert.ok(response.statusCode < 300, `${url}: ${response.body}`);
    return response.statusCode === 204 ? undefined : response.json();
  };
  const account = await call('/service-accounts', administrator, { name, bindings });
  const issued = await call(
    `/service-accounts/${account.id}/keys`,
    { ...administrator, 'idempotency-key': `probe-${name}` },
    { name, bindings },
  );
  const headers = bearer(issued.secret);
  await call('/auth/activate-key', headers);
  return headers;
}

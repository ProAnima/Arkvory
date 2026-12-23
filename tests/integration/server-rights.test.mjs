import test from 'node:test';
import assert from 'node:assert/strict';
import { apiOperations } from '@proanima/arkvory-contracts';
import { serviceActions } from '@proanima/arkvory-domain';
import { base, create, setup } from './fixture.mjs';
import { bearer, fileKeys, managedKey, refused, sampleRequest } from './route-probe.mjs';

const operations = apiOperations.filter((operation) => operation.access.kind === 'repository');
/** Every right but one: a refusal then means exactly that right is needed. */
const allBut = (action) => serviceActions.filter((one) => one !== action);

/** Managed keys by their exact set of rights on `releases`, issued once each. */
function keyring(app, administrator) {
  const keys = new Map();
  return (actions) => {
    const name = [...actions].sort().join(' ');
    const known = keys.get(name);
    if (known) return known;
    const issued = managedKey(app, administrator, `rights-${String(keys.size)}`, actions);
    keys.set(name, issued);
    return issued;
  };
}

/**
 * Objects for the operations that look theirs up before they ask for every right: with a sample
 * id the answer is 404 and says nothing about the rest. By operationId.
 */
async function realObjects(f) {
  const bytes = Buffer.from('rights');
  const call = async (method, url, payload, type) => {
    const headers = { ...f.headers, ...(type ? { 'content-type': type } : {}) };
    const response = await f.app.inject({ method, url, headers, payload });
    assert.ok(response.statusCode < 300, `${method} ${url}: ${response.body}`);
    return response.json();
  };
  // The path of the sample request of a raw PUT, so that it meets an existing file.
  const file = await call('PUT', `${base}/raw/tool.bin`, bytes, 'application/octet-stream');
  const upload = (await create(f, bytes)).json().id;
  const job = await call('POST', `${base}/uploads/${upload}/complete-async`);
  return {
    getCompletionJob: { parameters: { id: job.id } },
    getCompletionJobHead: { parameters: { id: job.id } },
    promoteArtifact: { parameters: { id: file.artifact.id }, payload: { target: 'elsewhere' } },
    restoreAsset: {
      payload: { path: 'tool.bin', sourceRevision: file.revision, expectedRevision: file.revision },
    },
  };
}

test('a key needs exactly the rights OpenAPI declares for each repository operation', async (t) => {
  const keys = fileKeys();
  const f = await setup(t, {
    keys: Object.values(keys).map((key) => key.entry),
    maxRequests: 1000,
    logLevel: 'error',
  });
  f.headers = bearer(keys.administrator.token);
  const objects = await realObjects(f);
  const key = keyring(f.app, f.headers);
  const differences = [];
  for (const operation of operations) {
    const { operationId, access } = operation;
    const request = sampleRequest(operation, objects[operationId]);
    const send = async (actions) =>
      f.app.inject({ ...request, headers: { ...request.headers, ...(await key(actions)) } });
    for (const action of access.actions)
      if (!refused(await send(allBut(action))))
        differences.push(`${operationId} no longer needs ${action}`);
    if (refused(await send(access.actions)))
      differences.push(
        `${operationId} refuses a key with [${access.actions.join(', ')}]: it needs more`,
      );
  }
  assert.deepEqual(
    differences,
    [],
    [
      'The server and OpenAPI disagree about the rights of a key:',
      ...differences.map((line) => `  ${line}`),
      'Change the check of rights back, or declare the new rights in packages/contracts and',
      'accept them in the expectation of tests/integration/server-baseline.test.mjs.',
    ].join('\n'),
  );
});

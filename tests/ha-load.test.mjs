import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:https';
import { client } from './deployment/ha-load.mjs';
import { selfSignedCertificate } from './tls-certificate.mjs';

const content = Buffer.alloc(100_000, 7);
const sha256 = createHash('sha256').update(content).digest('hex');

/** The stand's client against a node that answers a content read with `respond`. */
async function reader(t, respond) {
  const { cert, key } = selfSignedCertificate();
  const server = createServer({ cert, key }, (_request, response) => respond(response));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return client({ host: '127.0.0.1', port: server.address().port, ca: cert, token: 'test' });
}

test('a whole read returns the hash of the bytes', async (t) => {
  const api = await reader(t, (response) => response.end(content));
  assert.deepEqual(await api.read({ id: 'one' }), { status: 200, sha256 });
});

test('a read cut off in the middle of the body is an answer, not an unhandled rejection', async (t) => {
  const api = await reader(t, (response) => {
    response.writeHead(200, { 'content-length': String(content.length) });
    response.write(content.subarray(0, 60_000), () => response.destroy());
  });
  assert.deepEqual(await api.read({ id: 'one' }), { status: 0, error: 'aborted' });
});

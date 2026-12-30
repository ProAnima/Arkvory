import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ArkvoryError, retentionObject, requireAdministrator } from '@proanima/arkvory-domain';
import type { Principal } from '@proanima/arkvory-domain';
import { readUpdateRequest } from '@proanima/arkvory-contracts';
import { UpdateControl } from './update-control.js';

export function registerUpdateRoutes(
  app: FastifyInstance,
  principal: (r: FastifyRequest) => Principal,
  directory?: string,
) {
  const control = new UpdateControl(directory);
  const authorize = (r: FastifyRequest) => {
    requireAdministrator(principal(r));
    retentionObject(r.query, []);
  };
  app.get('/api/v1/system/updates', async (r) => {
    authorize(r);
    const status = await control.status();
    // A controller (ADR 0077) acts with a key of its own and shows no install number of its
    // sites: the number stays with the administrators of this installation.
    if (principal(r).credential === 'fleet-key') delete status.snapshot?.statisticsInstallId;
    return status;
  });
  app.post('/api/v1/system/updates/requests', async (r, reply) => {
    authorize(r);
    let request;
    try {
      request = readUpdateRequest(r.body);
    } catch {
      throw new ArkvoryError('invalid_input', 'Invalid update request');
    }
    const receipt = await control.request(request);
    return reply.code(202).send(receipt);
  });
}

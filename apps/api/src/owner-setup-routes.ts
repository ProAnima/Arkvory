import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ThrottledError } from '@proanima/arkvory-domain';
import type { Principal } from '@proanima/arkvory-domain';
import type { OwnerSetupService } from '@proanima/arkvory-application';
import { clientKey } from './auth-throttle.js';
import type { AuthThrottle } from './auth-throttle.js';
import { fields } from './body-fields.js';
import type { PasswordWork } from './account-routes.js';

export interface OwnerSetupRouteDependencies {
  readonly service: OwnerSetupService;
  readonly principal: (request: FastifyRequest) => Principal;
  readonly throttle: AuthThrottle;
  /** The anonymous password gate of sign-in: hashing never runs outside it. */
  readonly passwordWork: PasswordWork;
}

/**
 * The first owner of an installation (ADR 0098). The recovery key issues a one-time code; the
 * person who holds the code chooses the owner's name and password in the console. The code is
 * the credential of the second route, as a pairing code is of fleet enrollment (ADR 0077).
 */
export function registerOwnerSetupRoutes(
  app: FastifyInstance,
  { service, principal, throttle, passwordWork }: OwnerSetupRouteDependencies,
): void {
  app.post('/api/v1/setup/owner-code', async (request, reply) =>
    reply.code(201).send(await service.issue(principal(request), request.ip)),
  );
  app.post<{ Body: unknown }>('/api/v1/setup/owner', async (request, reply) => {
    const address = clientKey(request.ip);
    // Admitted before the body is read: a flood spends no validation and no hashing.
    const wait = throttle.admitSetup(address);
    if (wait) throw new ThrottledError(wait, 'setup_attempts');
    const body = fields(request.body, ['code', 'name', 'password'], {
      required: ['code', 'name', 'password'],
    });
    const session = await passwordWork(request, reply, address, () =>
      service.claim(body['code'], body['name'], body['password'], request.ip, request.id),
    );
    return reply.code(201).send(session);
  });
}

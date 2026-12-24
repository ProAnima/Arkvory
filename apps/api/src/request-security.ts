import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ArkvoryError } from '@proanima/arkvory-domain';
import type { Principal } from '@proanima/arkvory-domain';
import type { CredentialRejection, IdentityService } from '@proanima/arkvory-application';
import { FLEET_KEY_PREFIX } from '@proanima/arkvory-infrastructure';
import type { PostgresFleetTrust, PostgresServices } from '@proanima/arkvory-infrastructure';
import type { ApplicationAccess, ProtocolAccess } from './application.js';
import { fleetKeyRoutes } from './fleet-routes.js';
import type { ServerConfig } from './config.js';
import type { RequestContext } from './request-context.js';
import { LoginAdmission } from './login-admission.js';
import type { RequestDrain } from './drain.js';
import { sendFailure } from './http-errors.js';
import type { HttpFailure } from './http-failure.js';

interface Security {
  config: Pick<ServerConfig, 'keys'>;
  role: 'api' | 'reader';
  available: () => boolean;
  identity: Pick<IdentityService, 'resolve' | 'rejection'>;
  serviceAccounts: Pick<PostgresServices, 'resolve' | 'rejection'>;
  fleet: Pick<PostgresFleetTrust, 'resolve'>;
  /** What differs on the paths of the applications, in the order of their list. */
  applications: readonly ApplicationAccess[];
  context: Pick<RequestContext, 'signal' | 'countRequest' | 'authenticate'>;
  registerOwner: (id: string) => void;
  drain: Pick<RequestDrain, 'isDraining' | 'track'>;
}
/** Expiry is disclosed only to the holder of the exact credential; file keys never expire. */
async function rejection(
  { identity, serviceAccounts }: Pick<Security, 'identity' | 'serviceAccounts'>,
  token: string,
): Promise<CredentialRejection | 'credential_missing'> {
  if (!token) return 'credential_missing';
  if (token.length < 32 || token.length > 512) return 'credential_invalid';
  return token.startsWith('arkvory_')
    ? serviceAccounts.rejection(token)
    : identity.rejection(token);
}
/** Service key, fleet key, file key, session or personal token from the Authorization header. */
async function bearerPrincipal(
  {
    config,
    identity,
    serviceAccounts,
    fleet,
  }: Pick<Security, 'config' | 'identity' | 'serviceAccounts' | 'fleet'>,
  token: string,
  activation: boolean,
): Promise<Principal | null> {
  // Digest and file-key comparison run for every token, as before, whatever its shape.
  const digest = createHash('sha256').update(token).digest();
  const key = token.startsWith('arkvory_')
    ? undefined
    : config.keys.find((candidate) =>
        timingSafeEqual(digest, Buffer.from(candidate.sha256, 'hex')),
      );
  if (token.length < 32 || token.length > 512) return null;
  if (token.startsWith('arkvory_')) return serviceAccounts.resolve(token, activation);
  if (token.startsWith(FLEET_KEY_PREFIX)) return fleet.resolve(token);
  return key ? { ...key.principal, credential: 'file-key' } : identity.resolve(token);
}
/** A credential of an application's own, beside the Authorization header; true when handled. */
async function identified(
  request: FastifyRequest,
  reply: FastifyReply,
  {
    applications,
    context,
    registerOwner,
  }: Pick<Security, 'applications' | 'context' | 'registerOwner'>,
): Promise<boolean> {
  for (const application of applications) {
    const found = await application.identify?.(request);
    if (!found) continue;
    if ('failure' in found) await sendFailure(request, reply, found.failure);
    else {
      context.authenticate(request, found.principal);
      registerOwner(found.principal.id);
    }
    return true;
  }
  return false;
}
/** The protocol the request belongs to; none on /api/v1 and the other routes of the server. */
function protocolOf(
  request: FastifyRequest,
  applications: readonly ApplicationAccess[],
): ProtocolAccess | undefined {
  for (const { protocols } of applications) {
    const found = protocols.find((protocol) => protocol.serves(request));
    if (found) return found;
  }
  return undefined;
}
/** A protocol answers in its own envelope, everything else in Arkvory's. */
function refuse(
  request: FastifyRequest,
  reply: FastifyReply,
  failure: HttpFailure,
  protocol: ProtocolAccess | undefined,
) {
  return protocol ? protocol.refuse(request, reply, failure) : sendFailure(request, reply, failure);
}
/** Bearer everywhere; a protocol may take the key in the way its clients send it too. */
function credentialOf(request: FastifyRequest, protocol: ProtocolAccess | undefined): string {
  const auth = request.headers.authorization;
  if (protocol) return protocol.credential(auth);
  return auth?.startsWith('Bearer ') ? auth.slice(7) : '';
}
/** A fleet key (ADR 0077) reaches only its listed routes; true when it was refused. */
async function outsideFleetRoutes(
  request: FastifyRequest,
  reply: FastifyReply,
  actor: Principal,
  protocol: ProtocolAccess | undefined,
) {
  if (actor.credential !== 'fleet-key') return false;
  if (fleetKeyRoutes.has(`${request.method} ${request.routeOptions.url ?? ''}`)) return false;
  const failure: HttpFailure = {
    code: 'forbidden',
    message: 'A fleet key may not call this route',
    reason: 'permission_missing',
  };
  await refuse(request, reply, failure, protocol);
  return true;
}
// Public probes manage their own availability answer and never touch credentials.
const publicPaths = new Set(['/health/live', '/health/status']);
export function registerRequestSecurity(app: FastifyInstance, dependencies: Security) {
  const { role, available, context, registerOwner, drain } = dependencies;
  const loginAdmission = new LoginAdmission();
  app.addHook('preValidation', (request, _reply, done) => {
    loginAdmission.bodyReceived(request);
    done();
  });
  app.addHook('onRequest', async (request, reply) => {
    reply
      .header('X-Request-Id', request.id)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, no-store');
    const route = request.routeOptions.url ?? '';
    if (publicPaths.has(route) || route.startsWith('/console/')) return;
    // Unmatched URLs reach the not-found handler with the same answer for every caller.
    if (request.is404) return;
    const health = route.startsWith('/health/');
    if (!health) {
      if (drain.isDraining) {
        reply.header('Connection', 'close');
        throw new ArkvoryError('busy', 'Server is draining; retry later');
      }
      drain.track(reply.raw);
    }
    if (!available())
      throw new ArkvoryError(
        'unavailable',
        'Gateway ownership or download lease lost; restart the service',
      );
    context.signal(request, reply);
    // Public sign-in options let a console decide which forms to show before authentication.
    if (request.routeOptions.url === '/api/v1/auth/options') return;
    if (
      request.routeOptions.url === '/api/v1/auth/login' ||
      request.routeOptions.url === '/api/v1/auth/register' ||
      // The one-time code is the credential of the first owner (ADR 0098).
      request.routeOptions.url === '/api/v1/setup/owner' ||
      // The pairing code is the credential of a fleet enrollment (ADR 0077).
      request.routeOptions.url === '/api/v1/system/fleet/enrollment'
    ) {
      if (role === 'reader')
        await reply.code(405).header('Allow', 'GET, HEAD').send({
          code: 'read_only',
          message: 'Read gateway does not accept mutations',
          requestId: request.id,
        });
      else loginAdmission.acquire(request, reply);
      return;
    }
    // Public login cannot consume the protected budget; session lookup remains bounded.
    // Health probes stay outside it so transfer load cannot flap a node out of the balancer.
    if (!health) context.countRequest(reply);
    if (await identified(request, reply, dependencies)) return;
    const protocol = protocolOf(request, dependencies.applications);
    const token = credentialOf(request, protocol);
    const authenticated = await bearerPrincipal(
      dependencies,
      token,
      request.routeOptions.url === '/api/v1/auth/activate-key',
    );
    if (!authenticated) {
      if (!protocol) reply.header('WWW-Authenticate', 'Bearer');
      const reason = await rejection(dependencies, token);
      const message = 'Valid service key required';
      await refuse(request, reply, { code: 'unauthorized', message, reason }, protocol);
      return;
    }
    context.authenticate(request, authenticated);
    if (await outsideFleetRoutes(request, reply, authenticated, protocol)) return;
    if (authenticated.id.startsWith('user:') || authenticated.managed) {
      registerOwner(authenticated.id);
    }
    if (role === 'reader' && request.method !== 'GET' && request.method !== 'HEAD') {
      reply.header('Allow', 'GET, HEAD');
      const message = 'Read gateway does not accept mutations';
      await refuse(request, reply, { code: 'read_only', message }, protocol);
      return;
    }
    // Defence in depth: a read token has no write grants, and no mutation route accepts it.
    // A protocol names the routes that read by another method; they check the grants themselves.
    if (
      authenticated.tokenScope === 'read' &&
      request.method !== 'GET' &&
      request.method !== 'HEAD' &&
      request.routeOptions.url !== '/api/v1/auth/logout' &&
      !protocol?.reads?.has(route)
    ) {
      const failure: HttpFailure = {
        code: 'forbidden',
        message: 'Read-only personal access token',
        reason: 'read_only_token',
      };
      await refuse(request, reply, failure, protocol);
      return;
    }
  });
}

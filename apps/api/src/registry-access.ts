import type { FastifyRequest } from 'fastify';
import type { DownloadLinks } from '@proanima/arkvory-application';
import type { ApplicationAccess, Identified, ProtocolAccess } from './application.js';
import { isLfs, lfsPrefix, sendLfsFailure } from './lfs-errors.js';
import { isNpm, sendNpmFailure } from './npm-errors.js';
import { isRegistry, registryCredential, sendOciFailure } from './oci-errors.js';

type Links = Pick<DownloadLinks, 'principal' | 'rejection'>;

const contentRoute = '/api/v1/repositories/:repository/artifacts/:id/content';
/**
 * A download link (ADR 0062): `?token=` on GET/HEAD of an artifact's content, without an
 * Authorization header. Anywhere else the parameter is not a credential.
 */
function linkOf(request: FastifyRequest): string | undefined {
  if (request.routeOptions.url !== contentRoute || request.headers.authorization) return undefined;
  if (request.method !== 'GET' && request.method !== 'HEAD') return undefined;
  const query: unknown = request.query;
  const token = query && typeof query === 'object' && 'token' in query ? query.token : undefined;
  return typeof token === 'string' ? token : undefined;
}
function pathOf(request: FastifyRequest): { repository: string; id: string } {
  const params: unknown = request.params;
  if (!params || typeof params !== 'object' || !('repository' in params) || !('id' in params))
    return { repository: '', id: '' };
  const { repository, id } = params;
  return {
    repository: typeof repository === 'string' ? repository : '',
    id: typeof id === 'string' ? id : '',
  };
}
/** A download link authenticates its own artifact's content (ADR 0062). */
async function holderOf(links: Links, link: string, request: FastifyRequest): Promise<Identified> {
  const { repository, id } = pathOf(request);
  const principal = await links.principal(link, repository, id);
  if (principal) return { principal };
  return {
    failure: {
      code: 'unauthorized',
      message: 'Valid download link required',
      reason: await links.rejection(link),
    },
  };
}

/**
 * Protocols answer in their own envelopes (ADR 0063, 0065, 0066); /api/v1 in Arkvory's. docker
 * login, git's credential helper and npm's `_auth` send the key as a Basic password.
 */
const protocols: readonly ProtocolAccess[] = [
  {
    serves: isLfs,
    credential: registryCredential,
    refuse: (request, reply, failure) => sendLfsFailure(request, reply, failure),
    // A Git LFS batch is a POST for downloads too; its upload operation still needs write grants.
    reads: new Set([`${lfsPrefix}objects/batch`]),
  },
  {
    serves: isNpm,
    credential: registryCredential,
    refuse: (request, reply, failure) => sendNpmFailure(request, reply, failure),
  },
  {
    serves: isRegistry,
    credential: registryCredential,
    refuse: (request, reply, failure) => sendOciFailure(request, reply, failure),
  },
];

/** Who asks Registry: the protocols beside /api/v1 and the holders of download links. */
export function createRegistryAccess(links: Links): ApplicationAccess {
  return {
    protocols,
    identify: (request) => {
      const link = linkOf(request);
      return link === undefined ? undefined : holderOf(links, link, request);
    },
  };
}

import { catalogOperations } from './catalog-operation-policies.js';
import { downloadLinkOperationPolicies } from './download-link-api.js';
import { mirrorOperations } from './mirror-api.js';
import type {
  ApiMethod,
  ApplicationOperations,
  OperationEntry,
  OperationPolicy,
  ServicePermission,
} from './operation-types.js';
import { promotionOperations } from './promotion-api.js';
import { rawOperationPolicies } from './raw-api.js';
import { attachmentOperations, storageOperations } from './storage-operation-policies.js';

type Legacy = readonly ('read' | 'write')[] | null;
type Owner = 'upload' | 'job' | 'reference';

const root = '/api/v1/repositories/{repository}';

/** An operation on what a repository holds: the caller needs all of `actions` there. */
function data(
  path: string,
  method: ApiMethod,
  operationId: string,
  tag: string,
  actions: readonly ServicePermission[],
  legacy: Legacy,
  retry: OperationPolicy['retry'],
  owner?: Owner,
): OperationEntry {
  const access: OperationPolicy['access'] = {
    kind: 'repository',
    resource: owner === 'job' ? 'job.repository' : 'path.repository',
    actions,
    legacy,
    ...(owner ? { owner } : {}),
  };
  return [path, method, operationId, tag, access, retry];
}

/** Which repositories there are: what the caller may not see is left out or is not found. */
const discovery: readonly OperationEntry[] = [
  [
    '/api/v1/repositories',
    'get',
    'listRepositories',
    'Repositories',
    {
      kind: 'repository-discovery',
      action: 'repository.read',
      resource: 'visible-repositories',
      legacy: 'own-nonempty-grants',
      invisible: 'omit',
    },
    'read',
  ],
  // ADR 0081 (A1): the handler filters repositories by artifact.list; unreadable ones are skipped.
  ['/api/v1/search', 'get', 'searchAllRepositories', 'Catalog', { kind: 'authenticated' }, 'read'],
  [
    '/api/v1/mirrors',
    'get',
    'listMirrors',
    'Catalog',
    {
      kind: 'repository-discovery',
      action: 'repository.read',
      resource: 'visible-repositories',
      legacy: 'own-nonempty-grants',
      invisible: 'omit',
    },
    'read',
  ],
  [
    root,
    'get',
    'getRepository',
    'Repositories',
    {
      kind: 'repository-discovery',
      action: 'repository.read',
      resource: 'path.repository',
      legacy: 'own-nonempty-grants',
      invisible: 'not_found',
    },
    'read',
  ],
];

const reference = (method: ApiMethod, id: string) =>
  data(
    `${root}/artifacts/{id}/references`,
    method,
    id,
    'Catalog',
    ['reference.write', 'artifact.read'],
    ['read', 'write'],
    'idempotent',
    'reference',
  );
const namedContent = (path: string, id: string) =>
  data(root + path, 'get', id, 'Content', ['content.read'], ['read'], 'read');

/** Registry's operations and their rights: the one name `operation-policy.ts` takes. */
export const registryOperations: ApplicationOperations = {
  beforeEvents: discovery,
  beforeBackups: [
    ...catalogOperations.map(([path, method, id, tag, actions, legacy, retry, owner]) =>
      data(path, method, id, tag, actions, legacy, retry, owner ?? undefined),
    ),
    reference('post', 'addReference'),
    reference('delete', 'removeReference'),
    namedContent('/packages/content', 'downloadPackageContent'),
    namedContent('/asset/content', 'downloadAssetContent'),
    ...attachmentOperations.map(([suffix, method, id, actions, legacy, retry]) =>
      data(
        `${root}/artifacts/{id}/attachments${suffix}`,
        method,
        id,
        'Catalog',
        actions,
        legacy,
        retry,
      ),
    ),
    ...[
      ...promotionOperations,
      ...mirrorOperations,
      ...downloadLinkOperationPolicies,
      ...rawOperationPolicies,
    ].map(([suffix, method, id, actions, legacy, retry]) =>
      data(root + suffix, method, id, 'Catalog', actions, legacy, retry),
    ),
    ...storageOperations.map(([suffix, method, id, actions, retry]) =>
      data(root + suffix, method, id, 'Catalog', actions, null, retry),
    ),
  ],
};

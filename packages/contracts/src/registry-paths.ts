import { attachmentPaths } from './attachments.js';
import { catalogPaths } from './catalog-api.js';
import { downloadLinkParameter, downloadLinkPaths } from './download-link-api.js';
import { globalSearchPaths } from './global-search.js';
import { mirrorPaths } from './mirror-api.js';
import type { ApplicationPaths } from './openapi-application.js';
import { promotionPaths } from './promotion-api.js';
import { rawPaths } from './raw-paths.js';
import { repositoryPaths } from './repositories.js';
import { deletionOperation, retentionPaths } from './retention.js';
import { storagePolicyPaths } from './storage-policy.js';
import { artifactTreePaths } from './tree-api.js';

/** Registry's part of the API description: the one name `native.ts` takes. */
export const registryPaths: ApplicationPaths = {
  afterReadiness: catalogPaths,
  afterDelegation: { ...repositoryPaths, ...globalSearchPaths },
  afterOperations: {
    ...attachmentPaths,
    ...promotionPaths,
    ...retentionPaths,
    ...storagePolicyPaths,
  },
  afterPlacement: artifactTreePaths,
  afterBackups: { ...mirrorPaths, ...downloadLinkPaths, ...rawPaths },
  publishedFile: { delete: deletionOperation },
  contentParameters: [downloadLinkParameter],
};

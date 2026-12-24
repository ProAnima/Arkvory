import type { StorageService } from '@proanima/arkvory-application';
import type { ApplicationRoutes } from './application.js';
import type { RegistryServices } from './registry-services.js';
import { registerArtifactRoutes } from './artifact-routes.js';
import { registerAttachmentRoutes } from './attachment-routes.js';
import { registerCatalogRoutes } from './catalog-routes.js';
import { registerDownloadRoutes } from './download-routes.js';
import { registerLinkRoutes } from './link-routes.js';
import { registerMirrorRoutes } from './mirror-routes.js';
import { registerPromotionRoutes } from './promotion-routes.js';
import { registerProtocolRoutes } from './protocol-routes.js';
import { registerRepositoryRoutes } from './repository-routes.js';
import { registerRetentionRoutes } from './retention-routes.js';
import { registerGlobalSearchRoute } from './search-routes.js';
import { registerStoragePolicyRoutes } from './storage-policy-routes.js';
import { registerTreeRoutes } from './tree-routes.js';

/** Explicit HTTP wiring of Registry: each registrar receives just the services it consumes. */
export function createRegistryRoutes(
  s: Omit<RegistryServices, 'metrics'>,
  storage: StorageService,
): ApplicationRoutes {
  return {
    beforeModules: (app, { modules, ...transfers }) => {
      const { principal, sendContent } = transfers;
      registerRepositoryRoutes(app, principal);
      registerArtifactRoutes(app, storage, principal);
      registerTreeRoutes(app, s.trees, principal);
      registerLinkRoutes(app, s.links, principal);
      const lookup = { resolver: s.resolver, browse: s.browse };
      registerDownloadRoutes(app, lookup, principal, sendContent);
      registerProtocolRoutes(app, s, modules, transfers);
    },
    afterModules: (app, { principal }) => {
      registerStoragePolicyRoutes(app, s.storage, s.storagePolicies, principal);
    },
    afterPlacement: (app, { principal }) => {
      registerRetentionRoutes(app, s.retention, principal);
    },
    afterBackups: (app, { principal }) => {
      registerMirrorRoutes(app, s.mirrors, principal);
      registerAttachmentRoutes(app, s.attachments, principal);
    },
    afterUploads: (app, { principal, modifying }) => {
      registerCatalogRoutes(app, { browse: s.browse, principal, modifying });
      registerGlobalSearchRoute(app, s.search, principal);
      const { promotion, resolver } = s;
      registerPromotionRoutes(app, { promotion, resolver, principal, modifying });
    },
  };
}

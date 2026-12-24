import { moduleCatalogSource } from '@proanima/arkvory-infrastructure';
import type { ApiApplication, ApplicationResources, ServedApplication } from './application.js';
import { createRegistryAccess } from './registry-access.js';
import { createRegistryRoutes } from './registry-routes.js';
import { createRegistryServices } from './registry-services.js';
import { maintainStorage } from './storage-maintenance.js';

/** Registry in the API: repositories, packages, mirrors and the protocols beside /api/v1. */
export const registry: ApiApplication = {
  moduleCatalog: ({ catalog, blobs, pins }) => moduleCatalogSource(catalog, blobs, pins),
  create,
};

const STAGED_FILE_SECONDS = 24 * 60 * 60;

function create(resources: ApplicationResources): ServedApplication {
  const { config, storage, serviceAccounts } = resources;
  const services = createRegistryServices({ ...resources, mirrors: config.mirrors ?? [] });
  const { mirrors, storagePolicies } = services;
  return {
    readOnly: mirrors.readOnlyRepositories,
    access: createRegistryAccess(services.links),
    routes: createRegistryRoutes(services, storage),
    metrics: services.metrics,
    report: { mirrors },
    failures: storagePolicies,
    upkeep: (available) =>
      maintainStorage(storagePolicies, serviceAccounts, available, mirrors.readOnlyRepositories),
    // Abandoned image uploads and their staged bytes (ADR 0063), raw leftovers (ADR 0064).
    sweep: async (available) => {
      if (available()) await services.registry.expireUploads();
      if (available()) await services.rawStaging.prune(STAGED_FILE_SECONDS);
    },
  };
}

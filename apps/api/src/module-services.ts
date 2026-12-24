import { ScopedUploads } from '@proanima/arkvory-application';
import {
  defaultStorageReserveBytes,
  defaultStorageReserveInodes,
  MODULE_READER_CONNECTIONS,
  ModuleHostServices,
  ModuleStorages,
  ModuleUnlinkAdmission,
} from '@proanima/arkvory-infrastructure';
import type {
  PostgresCatalog,
  PostgresContentPins,
  StorageBackends,
  InstallationPlan,
} from '@proanima/arkvory-infrastructure';
import type { LicenseService } from '@proanima/arkvory-extension-api';

import type { ApiApplication } from './application.js';
import type { ApiModuleContext } from './modules.js';
import type { ServerConfig } from './config.js';

/**
 * The host services of the API process's modules (ADR 0083): the catalogue of an application for
 * `catalog-read` and `content-read`, built only when a module uses one, and the data directories
 * on the data volume, read-only on a read gateway, and the licences the writer stored for
 * `license` (ADR 0078, R2).
 */
export function apiHostServices(
  config: ServerConfig,
  role: 'api' | 'reader',
  resources: {
    readonly catalog: PostgresCatalog;
    readonly blobs: StorageBackends;
    readonly pins: PostgresContentPins;
    readonly uploadPins: PostgresContentPins;
    readonly license: () => LicenseService;
  },
  applications: readonly ApiApplication[],
  installation?: InstallationPlan<ApiModuleContext>,
): ModuleHostServices {
  const { catalog, blobs, pins, license } = resources;
  return new ModuleHostServices({
    dataDirectory: config.dataDirectory,
    dataPool: catalog.sessions,
    readerPool: { pool: catalog.moduleReaders, limit: MODULE_READER_CONNECTIONS },
    reserve: {
      bytes: config.storageReserveBytes ?? defaultStorageReserveBytes,
      inodes: config.storageReserveInodes ?? defaultStorageReserveInodes,
    },
    readOnly: role === 'reader',
    uploads: () =>
      new ScopedUploads(catalog, blobs, resources.uploadPins, () => new Date().toISOString()),
    license,

    role,
    compute: (id) => installation?.prepared.get(id)?.compute?.(),
    storage: new ModuleStorages(
      blobs,
      role === 'reader',
      new ModuleUnlinkAdmission(catalog.sessions),
    ),
    catalog: () => {
      const [offered] = applications.flatMap((application) => application.moduleCatalog ?? []);
      if (!offered) throw new Error('No application offers a catalog to modules');
      return offered({ catalog, blobs, pins });
    },
  });
}

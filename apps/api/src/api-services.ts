import { randomUUID } from 'node:crypto';
import {
  StorageService,
  CompletionQueue,
  IdentityService,
  OwnerSetupService,
  ServiceAccess,
  RepositoryCleanup,
  BackupControl,
  EventFeed,
  PlacementControl,
  PolicyPlacement,
} from '@proanima/arkvory-application';
import {
  PostgresIdentity,
  PostgresOwnerSetup,
  PostgresSecurityAudit,
  PostgresServices,
  PostgresJobs,
  PostgresCleanupSettings,
  PostgresOnlineCleanup,
  PostgresBackupCatalog,
  PostgresBackupPlan,
  PostgresBackupRequests,
  PostgresBackupStatus,
  PostgresEventLog,
  PostgresPlacementPolicies,
} from '@proanima/arkvory-infrastructure';
import type { ApplicationMetrics } from './api-metrics.js';
import type { ApiApplication, ApplicationResources } from './application.js';
import { AuthThrottle } from './auth-throttle.js';
import { BackupMetrics } from './backup-metrics.js';
import { EventMetrics } from './event-metrics.js';
import { StorageMetrics } from './storage-metrics.js';
import type {
  PostgresCatalog,
  PostgresContentPins,
  StorageBackends,
} from '@proanima/arkvory-infrastructure';

function backupControl(
  catalog: PostgresCatalog,
  status: PostgresBackupStatus,
  requests: PostgresBackupRequests,
) {
  return new BackupControl({
    status,
    plans: new PostgresBackupPlan(catalog.pool),
    requests,
    jobs: requests,
    catalog: new PostgresBackupCatalog(catalog.pool),
    next: randomUUID,
  });
}

/** Uploads go where placement decides; a storage may assemble them from parts (ADR 0083). */
function storageService(
  catalog: PostgresCatalog,
  blobs: StorageBackends,
  placements: PostgresPlacementPolicies,
  metrics: StorageMetrics,
  maxObjectBytes: number | undefined,
): StorageService {
  return new StorageService(
    catalog,
    blobs,
    { next: randomUUID, now: () => new Date().toISOString() },
    {
      placement: new PolicyPlacement(placements, blobs, (decision) => {
        metrics.fellBack(decision);
      }),
      // Storages that assemble objects from their accepted parts (N1).
      staged: blobs,
      ...(maxObjectBytes === undefined ? {} : { maxObjectBytes }),
    },
  );
}

/** Composition only: each registrar receives just the services it consumes. */
export function createApiServices(
  catalog: PostgresCatalog,
  blobs: StorageBackends,
  pins: PostgresContentPins,
  options: {
    allowRegistration?: boolean;
    maxObjectBytes?: number;
  },
) {
  const { allowRegistration = false, maxObjectBytes } = options;
  const placements = new PostgresPlacementPolicies(catalog.pool);
  const storageMetrics = new StorageMetrics(blobs);
  const service = storageService(catalog, blobs, placements, storageMetrics, maxObjectBytes);
  const serviceAccounts = new PostgresServices(catalog.pool);
  const securityAudit = new PostgresSecurityAudit(catalog.pool);
  const identityStore = new PostgresIdentity(catalog.pool);
  const jobs = new PostgresJobs(catalog.pool);
  const backupStatus = new PostgresBackupStatus(catalog.pool);
  const backupRequests = new PostgresBackupRequests(catalog.pool);
  const events = new PostgresEventLog(catalog.pool);
  return {
    jobs,
    events: new EventFeed(events),
    metricSources: {
      jobs,
      backup: new BackupMetrics(backupStatus, () => performance.now()),
      events: new EventMetrics(events, () => performance.now()),
      storage: storageMetrics,
    },
    backup: backupControl(catalog, backupStatus, backupRequests),
    pins,
    cleanup: new RepositoryCleanup(new PostgresCleanupSettings(catalog.pool)),
    collector: new PostgresOnlineCleanup(catalog.pool, blobs),
    service,
    serviceAccounts,
    placement: new PlacementControl(placements, blobs),
    storageMetrics,
    securityAudit,
    authThrottle: new AuthThrottle(() => Date.now()),
    identity: new IdentityService(identityStore, {
      allowRegistration,
      now: () => new Date(),
      audit: securityAudit,
    }),
    // ADR 0098: a code lives a day; the installer opens the console with it at once.
    ownerSetup: new OwnerSetupService(new PostgresOwnerSetup(catalog.pool), identityStore, {
      now: () => new Date(),
      lifetimeMs: 24 * 60 * 60 * 1000,
    }),
    access: new ServiceAccess(serviceAccounts),
    completion: new CompletionQueue(jobs, randomUUID),
  };
}

/** The applications of the process at work, in the order of their list, and what they add. */
export function serveApplications(
  applications: readonly ApiApplication[],
  resources: ApplicationResources,
) {
  const served = applications.map((application) => application.create(resources));
  const [report] = served.flatMap((one) => one.report ?? []);
  if (!report) throw new Error('No application completes the report of the installation');
  const [failures] = served.flatMap((one) => one.failures ?? []);
  if (!failures) throw new Error('No application keeps the failures of requests');
  return {
    served,
    readOnly: served.flatMap((one) => one.readOnly),
    access: served.map((one) => one.access),
    metrics: served.reduce<ApplicationMetrics>((all, one) => ({ ...all, ...one.metrics }), {}),
    report,
    failures,
  };
}

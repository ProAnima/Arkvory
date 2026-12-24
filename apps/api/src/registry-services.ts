import { randomUUID } from 'node:crypto';
import {
  ArtifactCatalog,
  ArtifactPromotion,
  ArtifactRetention,
  ArtifactTrees,
  BuildAttachments,
  DownloadLinks,
  GlobalSearch,
  MirrorStatus,
  PackageResolver,
  RepositoryStorage,
} from '@proanima/arkvory-application';
import type { MirrorConfiguration, StorageService } from '@proanima/arkvory-application';
import {
  PostgresAttachments,
  PostgresBrowse,
  PostgresGlobalSearch,
  PostgresMirrorConflicts,
  PostgresMirrorState,
  PostgresPackageCandidates,
  PostgresPromotions,
  PostgresRetention,
  PostgresStages,
  PostgresStoragePolicy,
  PostgresTransferLinks,
  PostgresTreeIndexes,
  PostgresWebhookState,
  ZipManifestReader,
} from '@proanima/arkvory-infrastructure';
import type {
  PostgresCatalog,
  PostgresContentPins,
  StagingArea,
  StorageBackends,
} from '@proanima/arkvory-infrastructure';
import { MirrorMetrics } from './mirror-metrics.js';
import { createProtocolServices } from './protocol-services.js';
import { WebhookMetrics } from './webhook-metrics.js';

/** What Registry takes from the process: the objects all its parts share, never copies. */
export interface RegistryResources {
  readonly catalog: PostgresCatalog;
  readonly blobs: StorageBackends;
  readonly pins: PostgresContentPins;
  /** Temporary files of raw and OCI uploads on the data volume (ADR 0083, N9). */
  readonly staging: StagingArea;
  /** Every upload and download of the process goes through this one service. */
  readonly storage: StorageService;
  readonly mirrors: readonly MirrorConfiguration[];
}

/** The use cases of repositories, packages and the protocols beside /api/v1. */
export function createRegistryServices(resources: RegistryResources) {
  const { catalog, blobs, pins, staging, storage: service } = resources;
  const now = () => new Date().toISOString();
  const browse = new ArtifactCatalog(
    service,
    new PostgresBrowse(catalog.pool),
    new ZipManifestReader(blobs, pins),
  );
  const storagePolicies = new PostgresStoragePolicy(catalog.pool);
  const stages = new PostgresStages(catalog.pool);
  const mirrors = new MirrorStatus(
    resources.mirrors,
    new PostgresMirrorState(catalog.pool),
    new PostgresMirrorConflicts(catalog.pool),
    now,
  );
  return {
    mirrors,
    metrics: {
      // No rows without a webhooks file, so an installation without webhooks has no samples.
      webhooks: new WebhookMetrics(new PostgresWebhookState(catalog.pool), () => performance.now()),
      // Only an installation with mirrors exposes mirror gauges.
      ...(resources.mirrors.length > 0
        ? { mirrors: new MirrorMetrics(mirrors, () => performance.now()) }
        : {}),
    },
    promotion: new ArtifactPromotion(
      service,
      stages,
      new PostgresPromotions(catalog.pool, catalog, blobs),
      { next: randomUUID, now },
    ),
    resolver: new PackageResolver(new PostgresPackageCandidates(catalog.pool), stages),
    storagePolicies,
    storage: new RepositoryStorage(storagePolicies),
    browse,
    trees: new ArtifactTrees(service, new PostgresTreeIndexes(catalog.pool)),
    search: new GlobalSearch(new PostgresGlobalSearch(catalog.pool)),
    retention: new ArtifactRetention(new PostgresRetention(catalog.pool), now),
    attachments: new BuildAttachments(service, new PostgresAttachments(catalog.pool)),
    links: new DownloadLinks(service, new PostgresTransferLinks(catalog.pool)),
    ...createProtocolServices(service, browse, catalog, staging, now),
  };
}

export type RegistryServices = ReturnType<typeof createRegistryServices>;

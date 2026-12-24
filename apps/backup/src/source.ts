import { allowResolutionUnder, resolutionConfined } from '@proanima/arkvory-resolution';
import { randomUUID } from 'node:crypto';
import { BackupFailure } from '@proanima/arkvory-domain';
import { defaultCaptureLimits } from '@proanima/arkvory-application';
import type { CaptureDependencies, CaptureEvent } from '@proanima/arkvory-application';
import {
  FileVault,
  ModuleStorages,
  createLicenseService,
  PostgresLicenceStore,
  licenceVerifier,
  processModules,
  loadInstallation,
  readModuleSelections,
  readReleaseVersion,
  PostgresModulePlan,
  LocalContentSource,
  PacedContentSource,
  PostgresBackupJobs,
  PostgresCapturePins,
  PostgresTableSnapshots,
  PostgresUnlinkBarrier,
  SCHEMA_VERSION,
  appliedSchemaVersion,
  backupPool,
  claimBackupSource,
  keyFileSource,
  localStorageBackends,
  PostgresStorageIdentities,
  probeStorageBackends,
} from '@proanima/arkvory-infrastructure';
import type {
  HostedModuleContext,
  BackupPool,
  BackupTables,
  StorageBackends,
  VaultKeySource,
} from '@proanima/arkvory-infrastructure';
import type { SourceConfig } from './config.js';
import { requireVaultApart, sourceVolumes } from './storage-roots.js';

export interface CaptureSource {
  readonly pool: BackupPool;
  /** Every storage of the source; content is read from the storage of its inventory line. */
  readonly blobs: StorageBackends;
  readonly storageId: string;
  /** False once the capture session (maintenance and singleton locks) is lost. */
  readonly active: () => boolean;
  close(): Promise<void>;
}

/**
 * Read-only binding to the running instance: the storage-id file must match the database and
 * the schema must be this release's. The capture session holds 18471/4 shared and 18471/19.
 */
export async function openCaptureSource(config: SourceConfig): Promise<CaptureSource> {
  const installation = await loadInstallation<HostedModuleContext>({
    role: 'backup',
    coreVersion: await readReleaseVersion(new URL('../../../release.json', import.meta.url)),
    selections: await readModuleSelections(config.modulesFile),
    installed: config.installedModules,
    now: Date.now(),
    admit: (directory) => {
      if (resolutionConfined()) allowResolutionUnder(directory);
    },
  });
  const blobs = localStorageBackends(
    config.dataDirectory,
    config.reserveBytes,
    await sourceVolumes(config.dataDirectory, config.modulesFile),
  );
  let storageId: string;
  try {
    await blobs.core.lifecycle.ready();
    storageId = await blobs.core.lifecycle.identity(true);
  } catch (error) {
    throw new BackupFailure('storage_mismatch', 'ARKVORY_DATA_DIR is not an initialized storage', {
      cause: error,
    });
  }
  const pool = backupPool(config.databaseUrl, 6);
  try {
    if ((await appliedSchemaVersion(pool)) !== SCHEMA_VERSION)
      throw new BackupFailure('schema_mismatch', 'Source schema differs from this release');
    const session = await claimBackupSource(pool, storageId);
    try {
      const license = createLicenseService({
        store: new PostgresLicenceStore(pool),
        verifier: licenceVerifier(),
      });
      const host = processModules(
        'backup',
        installation,
        {
          license: () => license,
          dataDirectory: config.dataDirectory,
          dataPool: pool,
          reserve: { bytes: config.reserveBytes, inodes: 0 },
          readOnly: true,
          storage: new ModuleStorages(blobs, true),
          catalog: () => {
            throw new Error('Catalog service is not available in backup');
          },
          compute: (id) => installation.prepared.get(id)?.compute?.(),
        },
        { write: () => undefined },
      );
      try {
        const recorded = await new PostgresModulePlan(pool).read();
        if (
          config.installedModules &&
          recorded?.compatibilityFingerprint !== installation.plan.compatibilityFingerprint
        )
          throw new BackupFailure('busy', 'module_plan_mismatch');
        await host.runtime.start();
        if (host.runtime.blockingFailure()) throw new BackupFailure('busy', 'module_failed');
        await probeStorageBackends(blobs, new PostgresStorageIdentities(pool), { create: false });
      } catch (error) {
        await host.close();
        throw error;
      }
      // Read-only: a storage the writer has not recorded yet holds nothing to copy. Content of a
      // storage that is not available fails the capture as missing content, never silently.
      return {
        pool,
        blobs,
        storageId,
        active: () => session.active,
        close: async () => {
          try {
            await host.close();
          } finally {
            try {
              await session.close();
            } finally {
              await pool.end();
            }
          }
        },
      };
    } catch (error) {
      await session.close();
      throw error;
    }
  } catch (error) {
    await pool.end();
    throw error;
  }
}

/**
 * The key of an encrypted vault (ADR 0070): the file of --key-file, else of
 * ARKVORY_BACKUP_VAULT_KEY_FILE. Absent for a plain vault; reading is lazy, so a plain vault
 * never touches it.
 */
export function vaultKeys(
  keyFile: string | undefined,
  env: NodeJS.ProcessEnv,
): VaultKeySource | undefined {
  const path = keyFile ?? env['ARKVORY_BACKUP_VAULT_KEY_FILE'];
  return path === undefined || path === '' ? undefined : keyFileSource(path);
}

/**
 * Opens a vault and proves its identity; refuses a vault overlapping the storage root or, given
 * every root of the source, any of its volumes.
 */
export async function openVault(
  directory: string,
  storageRoots?: string | readonly string[],
  keys?: VaultKeySource,
): Promise<FileVault> {
  const vault = await FileVault.open(directory, undefined, keys);
  if (storageRoots !== undefined)
    await requireVaultApart(
      vault.root,
      typeof storageRoots === 'string' ? [storageRoots] : storageRoots,
    );
  await vault.identity();
  return vault;
}

export interface CaptureOptions {
  readonly config: SourceConfig;
  readonly release: { readonly version: string; readonly commit: string | null };
  /** The tables of the point. */
  readonly tables: BackupTables;
  readonly progress?: (event: CaptureEvent) => void;
  /** Copy bandwidth cap of the agent (ARKVORY_BACKUP_BYTES_PER_SECOND); absent: unlimited. */
  readonly bytesPerSecond?: number | null;
}

/** The single capture composition, shared by the CLI and acceptance tests. */
export function captureDependencies(
  source: CaptureSource,
  vault: FileVault,
  options: CaptureOptions,
): CaptureDependencies {
  const { config, tables, bytesPerSecond } = options;
  const content = new LocalContentSource(source.blobs);
  return {
    jobs: new PostgresBackupJobs(source.pool, {
      owner: randomUUID(),
      leaseSeconds: config.leaseSeconds,
    }),
    barrier: new PostgresUnlinkBarrier(source.pool, { waitMs: config.barrierSeconds * 1000 }),
    pins: new PostgresCapturePins(source.pool),
    snapshots: new PostgresTableSnapshots(source.pool, tables),
    content: bytesPerSecond ? new PacedContentSource(content, bytesPerSecond) : content,
    vault,
    identity: { next: () => randomUUID(), now: () => new Date().toISOString() },
    release: options.release,
    limits: { ...defaultCaptureLimits, snapshotMilliseconds: config.snapshotSeconds * 1000 },
    ...(options.progress ? { progress: options.progress } : {}),
  };
}

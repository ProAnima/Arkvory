import type { UploadPlacement } from '@proanima/arkvory-application';
import type {
  DiagnosticLogger,
  HostServiceSources,
  PostgresCatalog,
  PostgresContentPins,
  StagingArea,
  StorageBackends,
} from '@proanima/arkvory-infrastructure';

/**
 * What the worker knows of an application: one entrance instead of its separate parts (ADR 0106,
 * step V2.3). `applications.ts` lists the applications of the process.
 */
export interface WorkerApplication {
  /**
   * Reads and checks the settings of the application. The worker calls it before it takes its
   * lock, one application after another in the order of the list, so an error stops the start
   * and no work was taken yet.
   */
  configure(
    environment: Readonly<Record<string, string | undefined>>,
  ): Promise<ConfiguredApplication>;
}

/** An application whose settings are valid; none of its work runs yet. */
export interface ConfiguredApplication {
  /**
   * Uploads the application writes by itself at once. Each holds a write lock for a whole part
   * copy, so the worker adds a connection for it, within a bound of its own (ADR 0073). Zero: it
   * creates no uploads, and the worker does not read the capacity limit for it.
   */
  readonly uploadWriters: number;
  /**
   * The catalogue modules read, built when the first of them asks. Absent when the application
   * has none; `pins` belong to the worker, which closes them after the modules.
   */
  readonly moduleCatalog?: (
    resources: ModuleCatalogResources,
  ) => ReturnType<HostServiceSources['catalog']>;
  /**
   * The loops that exchange data with other servers. They begin first and are waited for first.
   * The loops of Core stand between them and `upkeep`, which is why there are two groups.
   */
  readonly exchange: StartLoops;
  /** The loops that look after stored content; they begin after the moves between storages. */
  readonly upkeep: StartLoops;
}

export interface ModuleCatalogResources {
  readonly catalog: PostgresCatalog;
  readonly blobs: StorageBackends;
  readonly pins: PostgresContentPins;
}

/**
 * Starts loops beside the jobs of the worker and returns a promise for each, in the order the
 * worker waits for them. A loop ends by itself once `stop` is aborted or `catalog` is no longer
 * active, and closes what it opened: the worker closes the catalog after it. The promises are
 * looked at only then, and a rejection left until then would end the process early, so an
 * application reports the failure of a loop itself.
 */
export type StartLoops = (context: LoopContext) => readonly Promise<void>[];

export interface LoopContext {
  readonly catalog: PostgresCatalog;
  readonly blobs: StorageBackends;
  /** Room for part files on the data volume. */
  readonly staging: StagingArea;
  /** The storage of a new upload. */
  readonly placement: UploadPlacement;
  readonly stop: AbortSignal;
  readonly diagnostics: DiagnosticLogger;
}

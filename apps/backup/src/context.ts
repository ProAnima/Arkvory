import type { Cancellation } from '@proanima/arkvory-application';
import type { BackupTables, DiagnosticLogger } from '@proanima/arkvory-infrastructure';

/** What a command receives from the CLI entry; configuration is read only through env. */
export interface CliContext {
  readonly logger: DiagnosticLogger;
  readonly env: NodeJS.ProcessEnv;
  /** Fails with `interrupted` after SIGINT/SIGTERM. */
  readonly cancellation: Cancellation;
  /** Aborted by SIGINT/SIGTERM; the agent stops waiting on it. */
  readonly signal: AbortSignal;
  /** The tables of Core and of the applications of this process. */
  readonly tables: BackupTables;
  readonly release: { readonly version: string; readonly commit: string | null };
}

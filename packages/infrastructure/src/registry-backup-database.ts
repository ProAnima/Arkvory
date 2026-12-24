import type { Pool } from 'pg';
import { BackupTables } from './backup-parts.js';
import { PostgresTableRestore } from './backup-restore-db.js';
import type { RestoreLoadOptions } from './backup-restore-db.js';
import { PostgresTableSnapshots } from './backup-snapshot.js';
import type { SnapshotOptions } from './backup-snapshot.js';
import { registryBackup } from './registry-backup.js';

/**
 * The names this package had before Core and Registry listed their tables apart: the same tables,
 * for callers that name no applications. A process passes its own list to `BackupTables` instead.
 */
const tables = new BackupTables([registryBackup]);

export const exportedTables = tables.exportedTables;
export const excludedTables = tables.excludedTables;
export const tablesAt = (schema: number) => tables.tablesAt(schema);
export const unregisteredTables = (present: readonly string[]) =>
  tables.unregisteredTables(present);

export class PostgresSnapshotSource extends PostgresTableSnapshots {
  constructor(pool: Pool, options?: SnapshotOptions) {
    super(pool, tables, options);
  }
}

export class PostgresRestoreDatabase extends PostgresTableRestore {
  constructor(pool: Pool, options?: RestoreLoadOptions) {
    super(pool, tables, options);
  }
}

import type { PoolClient } from 'pg';
import { BackupFailure } from '@proanima/arkvory-domain';
import type { ExcludedTable } from '@proanima/arkvory-domain';
import { MINIMUM_RESTORE_SCHEMA, coreExcludedTables, coreExportedTables } from './backup-tables.js';
import type { BackupTable } from './backup-tables.js';

/** Tables of an application that stand together, right after one table of Core. */
export interface TableRun<Table> {
  readonly after: string;
  readonly tables: readonly Table[];
}

/**
 * What an application adds to a point and to a restore. Core knows its own tables only; the
 * process hands the parts of its applications to `BackupTables`.
 */
export interface BackupPart {
  /** Follows tables of Core that are exported, in an order that is safe for foreign keys. */
  readonly exported: readonly TableRun<BackupTable>[];
  /** Follows tables of Core that are excluded. */
  readonly excluded: readonly TableRun<ExcludedTable>[];
  readonly normalization: PartNormalization;
}

/**
 * What a restore changes in the rows of an application. It runs in the load transaction on the
 * schema of the point, before the later migrations, so it may name only tables that exist since
 * MINIMUM_RESTORE_SCHEMA.
 */
export interface PartNormalization {
  /** Deletes the copies that were not finished at T and returns their number. */
  readonly dropUnfinished: (client: PoolClient) => Promise<number>;
  /**
   * Tables with the columns `policy` and `revision`: a policy that was enabled comes back disabled,
   * until an operator enables it again.
   */
  readonly policyTables: readonly string[];
}

/** The lists of Core with the runs of the parts put in their places. */
function place<Table extends { readonly name: string }>(
  core: readonly Table[],
  runs: readonly TableRun<Table>[],
): readonly Table[] {
  const waiting = new Map<string, readonly Table[]>();
  for (const { after, tables } of runs)
    waiting.set(after, [...(waiting.get(after) ?? []), ...tables]);
  const placed = core.flatMap((table) => {
    const next = waiting.get(table.name) ?? [];
    waiting.delete(table.name);
    return [table, ...next];
  });
  // Left out in silence, these tables would be missing from every point.
  if (waiting.size)
    throw new BackupFailure(
      'unexpected',
      `Backup tables follow a table Core does not list: ${[...waiting.keys()].join(', ')}`,
    );
  return placed;
}

/**
 * The tables of a point and of a restore: those of Core and of the given applications. The order
 * is part of every point. Tables of several applications after the same table stand in the order
 * of the applications.
 */
export class BackupTables {
  /** In the order they are exported and loaded. */
  readonly exportedTables: readonly BackupTable[];
  readonly excludedTables: readonly ExcludedTable[];
  readonly normalizations: readonly PartNormalization[];
  private readonly known: ReadonlySet<string>;

  constructor(parts: readonly BackupPart[]) {
    this.exportedTables = place(
      coreExportedTables,
      parts.flatMap((part) => part.exported),
    );
    this.excludedTables = place(
      coreExcludedTables,
      parts.flatMap((part) => part.excluded),
    );
    this.normalizations = parts.map((part) => part.normalization);
    const names = [...this.exportedTables, ...this.excludedTables].map((table) => table.name);
    this.known = new Set(names);
    const repeated = names.filter((name, index) => names.indexOf(name) !== index);
    if (repeated.length)
      throw new BackupFailure(
        'unexpected',
        `Backup tables are listed twice: ${repeated.join(', ')}`,
      );
  }

  /**
   * The tables a point of `schema` holds: a restore prepares that schema, loads these, and the
   * migrations after it create the later tables (and backfill them) on the restored data.
   */
  tablesAt(schema: number): readonly BackupTable[] {
    return this.exportedTables.filter((table) => (table.since ?? MINIMUM_RESTORE_SCHEMA) <= schema);
  }

  exportedTable(name: string): BackupTable {
    const table = this.exportedTables.find((candidate) => candidate.name === name);
    if (!table) throw new BackupFailure('unknown_table', 'Table is not exported by this release');
    return table;
  }

  /** Arkvory tables of a database that the lists neither export nor exclude. */
  unregisteredTables(present: readonly string[]): readonly string[] {
    return present.filter((name) => !this.known.has(name)).sort();
  }
}

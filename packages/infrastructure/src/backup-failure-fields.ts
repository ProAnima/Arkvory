import type { BackupFailure } from '@proanima/arkvory-domain';
import type { DiagnosticFields } from './diagnostics.js';
import { failureCause } from './failure-classification.js';

const tableName = /^arkvory_[a-z0-9_]{1,55}$/;
const MAX_TABLES = 10;

/**
 * Table names for the log. The redaction of `reason` hides everything that starts like a key of
 * Arkvory, and so do the names of its tables. Here a name is written only when it has the form of
 * a table, which no key has: every key contains hyphens and a dot.
 */
function tableNames(tables: readonly string[]): string {
  const names = tables
    .slice(0, MAX_TABLES)
    .map((name) => (tableName.test(name) ? name : '<redacted>'));
  const more = tables.length - names.length;
  return names.join(', ') + (more > 0 ? ` and ${String(more)} more` : '');
}

/** What the log says of a failed backup besides its code: identifiers only, never a message. */
export function backupFailureFields(failure: BackupFailure): DiagnosticFields {
  return {
    ...failureCause(failure.cause ?? failure),
    ...(failure.tables.length > 0 ? { unknownTables: tableNames(failure.tables) } : {}),
  };
}

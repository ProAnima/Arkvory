import type { Pool, PoolClient } from 'pg';
import type { CatalogAuditEntry, CatalogFeedPage } from '@proanima/arkvory-application';
import { appendCatalogEvents } from './event-outbox.js';

/**
 * Catalog mutation journal after a decimal sequence cursor; at most 100 entries per call.
 * ORDER BY names the table column: the bare name would sort the text output column ("10" < "9").
 */
export async function readCatalogAudit(
  pool: Pool,
  repository: string,
  after: string,
): Promise<readonly CatalogAuditEntry[]> {
  const result = await pool.query<{
    sequence: string;
    actor: string;
    action: string;
    artifact_id: string;
    occurred_at: Date;
  }>(
    'SELECT sequence::text,actor,action,artifact_id,occurred_at FROM arkvory_audit WHERE repository=$1 AND sequence>$2::bigint ORDER BY arkvory_audit.sequence LIMIT 100',
    [repository, after],
  );
  return result.rows.map((row) => ({
    sequence: row.sequence,
    actor: row.actor,
    action: row.action,
    artifactId: row.artifact_id,
    occurredAt: row.occurred_at.toISOString(),
  }));
}

/**
 * The repository change feed of mirrors (ADR 0058): every row is written under the repository
 * catalog gate, so per repository the sequence order is the commit order and a cursor never
 * skips a row. `head` is the newest committed sequence; the actor is not part of the feed.
 */
export async function readCatalogChanges(
  pool: Pool,
  repository: string,
  after: string,
  limit: number,
): Promise<CatalogFeedPage> {
  // One snapshot for page, head and epoch, even at the end of an empty feed. The epoch is
  // created on the restore target, never copied from the old timeline (ADR 0080, 0094).
  const { rows } = await pool.query<{
    epoch: string;
    head: string;
    sequence: string | null;
    action: string | null;
    artifact_id: string | null;
    detail: string | null;
  }>(
    `SELECT s.epoch, (SELECT COALESCE(max(sequence),0)::text FROM arkvory_audit WHERE repository=$1) AS head,
       a.sequence::text,a.action,a.artifact_id,a.detail
     FROM arkvory_event_state s
     LEFT JOIN (
       SELECT sequence,action,artifact_id,detail FROM arkvory_audit
       WHERE repository=$1 AND sequence>$2::bigint ORDER BY sequence LIMIT $3
     ) a ON true
     ORDER BY a.sequence`,
    [repository, after, limit],
  );
  const state = rows[0];
  if (!state) throw new Error('Missing change feed epoch');
  return {
    epoch: state.epoch,
    head: state.head,
    items: rows.flatMap(({ sequence, action, artifact_id, detail }) => {
      if (sequence === null) return [];
      if (action === null || artifact_id === null) throw new Error('Incomplete change feed row');
      return [{ sequence, action, artifactId: artifact_id, detail }];
    }),
  };
}

export interface CatalogAuditRow {
  readonly repository: string;
  readonly artifactId: string;
  readonly actor: string;
  readonly action: string;
  /** Asset path or stage the change concerns (schema 27); omitted for artifact-level changes. */
  readonly detail?: string;
}
/**
 * Caller owns the transaction: audit rows commit or roll back with the change they describe.
 * Rows receive sequence numbers in array order. requestId is the stored correlation or NULL.
 * The only writer of the journal, so it also writes the events of the rows (ADR 0080): journal
 * and event outbox never disagree about what committed.
 */
export async function appendCatalogAudit(
  client: PoolClient,
  rows: readonly CatalogAuditRow[],
  requestId: string | null,
): Promise<void> {
  await client.query(
    `INSERT INTO arkvory_audit(repository,artifact_id,actor,action,detail,request_id)
     SELECT t.repository, t.artifact_id, t.actor, t.action, t.detail, $6
     FROM unnest($1::text[], $2::uuid[], $3::text[], $4::text[], $5::text[])
       WITH ORDINALITY AS t(repository, artifact_id, actor, action, detail, position)
     ORDER BY t.position`,
    [
      rows.map((row) => row.repository),
      rows.map((row) => row.artifactId),
      rows.map((row) => row.actor),
      rows.map((row) => row.action),
      rows.map((row) => row.detail ?? null),
      requestId,
    ],
  );
  await appendCatalogEvents(
    client,
    rows.map((row) => ({
      repository: row.repository,
      artifactId: row.artifactId,
      action: row.action,
      detail: row.detail ?? null,
    })),
  );
}

/** Owner-scoped retention reference; adding and removing are idempotent in the catalog change. */
export async function writeReference(
  client: PoolClient,
  reference: { repository: string; id: string; owner: string; key: string; remove: boolean },
): Promise<void> {
  const { repository, id, owner, key } = reference;
  if (reference.remove)
    await client.query(
      'DELETE FROM arkvory_references WHERE repository=$1 AND artifact_id=$2 AND owner=$3 AND reference=$4',
      [repository, id, owner, key],
    );
  else
    await client.query(
      'INSERT INTO arkvory_references(repository,artifact_id,owner,reference) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [repository, id, owner, key],
    );
}

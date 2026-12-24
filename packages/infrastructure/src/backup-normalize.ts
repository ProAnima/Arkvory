import type { PoolClient } from 'pg';
import type { RestoreNormalization } from '@proanima/arkvory-application';
import type { PartNormalization } from './backup-parts.js';
import { quoteIdentifier } from './backup-tables.js';
import { recountUploadBytes } from './upload-bytes.js';

/** Version of the transformation below; recorded in the security journal of the target. */
export const RESTORE_NORMALIZATION_VERSION = 2;

/**
 * Normalization 1 for schema 25, run inside the load transaction (ADR 0054). A restored
 * instance continues nothing that was in flight at T and activates no credential by itself:
 *  - pending uploads are cancelled; their parts and staging are not part of a point;
 *  - only published content is restored, so every other row holds no bytes and no quota;
 *  - queued/running completion jobs fail with the permanent code `conflict`;
 *  - unfinished promotion copies are dropped (their target upload is cancelled above);
 *  - personal tokens are revoked and service keys become `revoked`: credentials are re-issued;
 *  - cleanup and retention policies are disabled until an operator enables them again;
 *  - sessions, gateway leases, the download topology and backup state were never exported.
 * Copies and policies of applications are theirs to name: `parts` says which.
 */
export async function normalizeRestore(
  client: PoolClient,
  input: {
    readonly pointId: string;
    readonly storageId: string;
    readonly restoredAt: string;
    readonly toDefaultStorage?: boolean;
  },
  parts: readonly PartNormalization[],
): Promise<RestoreNormalization> {
  const at = input.restoredAt;
  // Content has already been verified in core storage. Rebind all rows atomically with
  // catalog publication, including cancelled uploads, so no stale backend survives recovery.
  if (input.toDefaultStorage) {
    await client.query("UPDATE arkvory_uploads SET storage_backend='default'");
    const placement = await client.query<{ t: string | null }>(
      "SELECT to_regclass('arkvory_storage_placement')::text AS t",
    );
    if (placement.rows[0]?.t) {
      await client.query('DELETE FROM arkvory_storage_placement');
      // Both were introduced in schema 44; no staging data survives a logical restore.
      await client.query('UPDATE arkvory_uploads SET parts_backend=NULL');
    }
  }
  const count = async (sql: string, values: unknown[] = []) =>
    (await client.query(sql, values)).rowCount ?? 0;
  const cancelledUploads = await count(
    `UPDATE arkvory_uploads SET status='cancelled', cancelled_at=COALESCE(cancelled_at,$1)
     WHERE status='pending'`,
    [at],
  );
  await client.query(
    `UPDATE arkvory_uploads SET temp_cleaned=true, reclaimed=(status<>'available'),
      gc_checked_at=$1`,
    [at],
  );
  await client.query(`DELETE FROM arkvory_parts p USING arkvory_uploads u
    WHERE p.upload_id=u.id AND u.status<>'available'`);
  // Counted by the trigger during the load; counted again from the rows when the schema has it.
  const counts = await client.query<{ t: string | null }>(
    "SELECT to_regclass('arkvory_upload_bytes')::text AS t",
  );
  if (counts.rows[0]?.t) await client.query(recountUploadBytes);
  const failedJobs = await count(
    `UPDATE arkvory_jobs SET status='failed', error_code='conflict', lease_until=NULL
     WHERE status IN ('queued','running')`,
  );
  let droppedPromotions = 0;
  for (const part of parts) droppedPromotions += await part.dropUnfinished(client);
  const revokedTokens = await count(
    'UPDATE arkvory_user_tokens SET revoked_at=$1 WHERE revoked_at IS NULL',
    [at],
  );
  const revokedServiceKeys = await count(
    `UPDATE arkvory_api_keys SET state='revoked' WHERE state<>'revoked'`,
  );
  let disabledPolicies = 0;
  for (const table of ['arkvory_cleanup_settings', ...parts.flatMap((part) => part.policyTables)])
    disabledPolicies += await count(
      `UPDATE ${quoteIdentifier(table)} SET policy=jsonb_set(policy,'{enabled}','false'::jsonb),
        revision=revision+1 WHERE policy->>'enabled'='true'`,
    );
  await client.query(
    'INSERT INTO arkvory_storage_identity(singleton, storage_id) VALUES(true, $1)',
    [input.storageId],
  );
  const result = {
    cancelledUploads,
    failedJobs,
    droppedPromotions,
    revokedTokens,
    revokedServiceKeys,
    disabledPolicies,
  };
  await client.query(
    `INSERT INTO arkvory_security_audit(actor, action, target, outcome, details)
     VALUES('backup-restore', 'backup.restored', $1, 'success', $2::jsonb)`,
    [
      input.pointId,
      JSON.stringify({
        normalization: RESTORE_NORMALIZATION_VERSION,
        ...result,
        ...(input.toDefaultStorage ? { toDefaultStorage: true } : {}),
      }),
    ],
  );
  return result;
}

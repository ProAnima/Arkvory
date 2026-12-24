import type { BackupPart } from './backup-parts.js';

/**
 * Registry in a point (ADR 0054). Each run names the table of Core it follows: the two alternate,
 * because rows of Registry point at uploads and keys of Core and the order is part of every point.
 */
export const registryBackup: BackupPart = {
  exported: [
    {
      after: 'arkvory_parts',
      tables: [
        { name: 'arkvory_annotations', key: ['artifact_id'] },
        { name: 'arkvory_packages', key: ['repository', 'package_group', 'name', 'version'] },
        { name: 'arkvory_assets', key: ['repository', 'path'] },
        {
          name: 'arkvory_asset_revisions',
          key: ['repository', 'path', 'revision'],
          deferred: ['source_revision'],
        },
        { name: 'arkvory_references', key: ['repository', 'artifact_id', 'owner', 'reference'] },
        { name: 'arkvory_audit', key: ['sequence'] },
      ],
    },
    {
      after: 'arkvory_jobs',
      tables: [
        { name: 'arkvory_attachment_revisions', key: ['artifact_id', 'revision'] },
        { name: 'arkvory_attachment_targets', key: ['parent_id', 'revision', 'target_id'] },
        { name: 'arkvory_artifact_deletions', key: ['artifact_id'] },
        { name: 'arkvory_storage_policies', key: ['repository'] },
        { name: 'arkvory_storage_events', key: ['sequence'] },
      ],
    },
    {
      after: 'arkvory_cleanup_settings',
      tables: [
        { name: 'arkvory_artifact_stages', key: ['repository', 'artifact_id', 'stage'] },
        { name: 'arkvory_promotion_events', key: ['sequence'] },
        { name: 'arkvory_promotions', key: ['target_artifact_id'] },
      ],
    },
    {
      after: 'arkvory_security_audit',
      tables: [
        // The feed cursor belongs to the mirrored data: restored together, the mirror continues.
        { name: 'arkvory_mirror_state', key: ['repository'], since: 28 },
        // Versions an import took over: with the catalog, so a restored import does not repeat them.
        { name: 'arkvory_mirror_adoptions', key: ['repository', 'artifact_id'], since: 37 },
        // Entries put aside behind the restored cursor: without them they would be passed for good.
        {
          name: 'arkvory_mirror_conflicts',
          key: ['repository', 'artifact_id', 'entry'],
          since: 41,
        },
        // The container registry rows name artifacts restored above (ADR 0063).
        { name: 'arkvory_oci_blobs', key: ['repository', 'digest'], since: 30 },
        { name: 'arkvory_oci_manifests', key: ['repository', 'image', 'digest'], since: 30 },
        { name: 'arkvory_oci_tags', key: ['repository', 'image', 'tag'], since: 30 },
        {
          name: 'arkvory_oci_references',
          key: ['repository', 'image', 'manifest', 'target'],
          since: 30,
        },
        // Git LFS objects name artifacts restored above; locks are the team's coordination (ADR 0065).
        { name: 'arkvory_lfs_objects', key: ['repository', 'oid'], since: 31 },
        { name: 'arkvory_lfs_locks', key: ['id'], since: 31 },
        { name: 'arkvory_npm_versions', key: ['repository', 'name', 'version'], since: 32 },
        { name: 'arkvory_npm_tags', key: ['repository', 'name', 'tag'], since: 32 },
        // The delivery cursor belongs to the feed it follows: restored together, no event repeats or is lost.
        { name: 'arkvory_webhook_state', key: ['subscription'], since: 33 },
      ],
    },
    {
      after: 'arkvory_storage_placement',
      tables: [
        // Tables of contents of archives (ADR 0083, N8): restored, the worker does not read them again.
        { name: 'arkvory_tree_indexes', key: ['upload_id'], since: 46 },
        { name: 'arkvory_tree_entries', key: ['upload_id', 'ordinal'], since: 46 },
      ],
    },
  ],
  excluded: [
    {
      after: 'arkvory_user_sessions',
      tables: [
        {
          name: 'arkvory_transfer_links',
          reason: 'download links live at most a day; never restored',
        },
      ],
    },
    {
      after: 'arkvory_backend_bytes',
      tables: [
        {
          name: 'arkvory_oci_uploads',
          reason: 'image uploads in progress; their staged bytes stay with the source',
        },
      ],
    },
  ],
  normalization: {
    // The target upload of such a copy is a pending one, which Core cancels.
    dropUnfinished: async (client) =>
      (await client.query("DELETE FROM arkvory_promotions WHERE state='pending'")).rowCount ?? 0,
    policyTables: ['arkvory_storage_policies'],
  },
};

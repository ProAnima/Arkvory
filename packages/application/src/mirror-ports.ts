import type { ArtifactDescriptor } from '@proanima/arkvory-domain';
import type { CatalogFeedEntry } from './catalog-ports.js';
import type { Cancellation } from './ports.js';

/*
 * Ports of a pull mirror (ADR 0058). The source is another Arkvory installation read over its
 * public API with a read-only key; the target is the local mirrored repository, changed only by
 * the synchronization. Both work with artifact IDs of the source.
 */
export interface MirrorArtifact {
  readonly id: string;
  readonly descriptor: ArtifactDescriptor;
}
export interface MirrorAnnotation {
  readonly labels: readonly string[];
  readonly metadata: Readonly<Record<string, string>>;
  readonly collections: readonly string[];
}
export interface MirrorStage {
  readonly stage: string;
  readonly comment: string | null;
}
export interface MirrorAsset {
  readonly path: string;
  readonly artifactId: string;
}
export interface MirrorPage<T> {
  readonly items: readonly T[];
  readonly next: string | null;
}
export interface MirrorFeedPage extends MirrorPage<CatalogFeedEntry> {
  readonly epoch: string;
  readonly head: string;
}

export interface MirrorSource {
  changes(after: string, cancellation: Cancellation): Promise<MirrorFeedPage>;
  artifacts(after: string | null, cancellation: Cancellation): Promise<MirrorPage<MirrorArtifact>>;
  /** Artifact IDs of registered packages. */
  packages(after: string | null, cancellation: Cancellation): Promise<MirrorPage<string>>;
  assets(after: string | null, cancellation: Cancellation): Promise<MirrorPage<MirrorAsset>>;
  /** Null when the artifact is not available on the source any more. */
  artifact(id: string, cancellation: Cancellation): Promise<MirrorArtifact | null>;
  annotation(id: string, cancellation: Cancellation): Promise<MirrorAnnotation | null>;
  stages(id: string, cancellation: Cancellation): Promise<readonly MirrorStage[]>;
  asset(path: string, cancellation: Cancellation): Promise<MirrorAsset | null>;
  /** IDs of artifacts that currently carry `stage`, page by page (import mode). */
  staged(
    stage: string,
    after: string | null,
    cancellation: Cancellation,
  ): Promise<MirrorPage<string>>;
  /** Bytes start..end (inclusive) of the immutable artifact; the length is checked by the port. */
  content(
    artifact: MirrorArtifact,
    start: number,
    end: number,
    cancellation: Cancellation,
  ): Promise<AsyncIterable<Uint8Array>>;
}

export interface MirrorTarget {
  /**
   * Makes the artifact available locally under the source ID, resuming a partial copy part by
   * part. Returns the bytes copied now (0 when it was already available), or null when the copy
   * was deleted here: a deleted copy stays deleted even if a restored source lists it again, and
   * the artifact is skipped. Another SHA-256 for the same ID is a MirrorFailure, never an
   * overwrite.
   */
  copy(
    artifact: MirrorArtifact,
    source: MirrorSource,
    cancellation: Cancellation,
  ): Promise<number | null>;
  /** Deletes like a client deletion (tombstone, then GC); absence is success. */
  remove(id: string): Promise<void>;
  annotate(id: string, annotation: MirrorAnnotation): Promise<void>;
  /**
   * Registers the local copy as a UPack package when its bytes are one. Bytes that are no UPack
   * are skipped; a package version this repository holds with other bytes is a MirrorFailure
   * `mirror_package_conflict`: clients asking for that version would get the other bytes.
   */
  register(id: string): Promise<void>;
  /**
   * Import mode: completes a taken-over version without overriding local decisions, then records
   * it as taken over. The annotation applies only while the local one was never changed, the
   * bytes register as UPack (as `register`), stages are only added. Repeatable after a crash.
   */
  adopt(
    id: string,
    annotation: MirrorAnnotation | null,
    stages: readonly MirrorStage[],
  ): Promise<void>;
  /** Import mode: adds stages the version lacks; never removes one. */
  addStages(id: string, stages: readonly MirrorStage[]): Promise<void>;
  /**
   * Import mode: whether the present version is settled here, taken over by an earlier import
   * or made on this installation. Its local stages and annotations are this installation's.
   */
  settled(id: string): Promise<boolean>;
  /**
   * Local copy of a source ID: `deleted` means removed here, never to be imported again. An ID
   * held by another repository here is a MirrorFailure `mirror_id_taken`.
   */
  local(id: string): Promise<'absent' | 'partial' | 'present' | 'deleted'>;
  stages(id: string, stages: readonly MirrorStage[]): Promise<void>;
  asset(asset: MirrorAsset): Promise<void>;
  /** Registry rows of the copy (ADR 0063), over artifacts copied before; all repeatable. */
  ociBlob(digest: string, artifactId: string): Promise<void>;
  /**
   * The manifest held by the local artifact and, with a tag, the tag on it. Skipped when this
   * mirror lacks content it references: the source has deleted that since, and so will the feed.
   */
  ociManifest(image: string, artifactId: string, tag: string | null): Promise<void>;
  ociUntag(image: string, tag: string): Promise<void>;
  ociForget(image: string, digest: string): Promise<void>;
  /** The Git LFS object row of an oid (ADR 0065), over the copied artifact; repeatable. */
  lfsObject(oid: string, artifactId: string): Promise<void>;
  /** The npm version of a copied tarball (ADR 0066), derived from its package.json. */
  npmVersion(artifactId: string): Promise<void>;
  /** Unknown versions are skipped: the source deleted them since. */
  npmTag(name: string, tag: string, version: string): Promise<void>;
  npmUntag(name: string, tag: string): Promise<void>;
}

export type MirrorPhase = 'seeding' | 'following';
export type MirrorSeedStep = 'artifacts' | 'packages' | 'assets';
/** Sequences and byte counts are decimal strings; times are ISO 8601 UTC. */
export interface MirrorState {
  readonly repository: string;
  /** Null before the first seed and on legacy checkpoints that must be reseeded. */
  readonly sourceEpoch: string | null;
  /** `upstream|sourceRepository` the cursor belongs to. */
  readonly source: string;
  readonly phase: MirrorPhase;
  readonly seedStep: MirrorSeedStep | null;
  readonly seedAfter: string | null;
  readonly seedHead: string | null;
  readonly cursor: string;
  readonly head: string | null;
  readonly checkedAt: string | null;
  readonly syncedAt: string | null;
  readonly errorCode: string | null;
  readonly errorAt: string | null;
  readonly copiedArtifacts: number;
  readonly copiedBytes: string;
  /** `action|artifact|detail` of the feed entry at the cursor; null until it was read once. */
  readonly anchor: string | null;
  /** When the repository was detached from its mirror; a detached mirror is never followed. */
  readonly detachedAt: string | null;
}
export interface MirrorStateStore {
  load(repository: string): Promise<MirrorState | null>;
  save(state: MirrorState): Promise<void>;
  /**
   * Clears the detach mark of a repository nobody but `synchronizer` changed since it began to
   * mirror (the mark itself may come after the first local change):
   * the detach never took effect (it was rolled back, or the worker briefly ran without the
   * mirror), so following on from the cursor mixes nothing. True when it was cleared.
   */
  reattach(repository: string, synchronizer: string): Promise<boolean>;
}
/** The principal a synchronization writes as; its own changes do not count as local ones. */
export const mirrorPrincipalId = (repository: string) => `mirror:${repository}`;
/** Where an artifact ID lives on this installation; IDs are global, one repository holds one. */
export interface ArtifactHolder {
  readonly repository: string;
  readonly status: string;
  readonly owner: string;
}
/** The catalog's record of what an import took over (ADR 0058). */
export interface MirrorAdoptionStore {
  holder(id: string): Promise<ArtifactHolder | null>;
  /** Idempotent: a repeated copy after a crash records the same version once. */
  record(repository: string, id: string): Promise<void>;
  /** Taken over by an earlier import, or made here by anyone but the synchronizing principal. */
  settled(repository: string, id: string, synchronizer: string): Promise<boolean>;
}

/** A synchronization stop with a machine code, recorded in the state and the status API. */
export class MirrorFailure extends Error {
  constructor(
    readonly code:
      | 'mirror_mismatch'
      | 'mirror_source_changed'
      | 'mirror_epoch_required'
      | 'mirror_key_unreadable'
      | 'mirror_upload_cancelled'
      | 'mirror_delete_blocked'
      | 'mirror_detached'
      | 'mirror_package_conflict'
      | 'mirror_id_taken',
    message: string,
  ) {
    super(message);
    this.name = 'MirrorFailure';
  }
}

import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { UploadResponse } from '@proanima/arkvory-contracts';
import type { TransferExtensions } from './transfer-extensions.js';
import { ArkvoryClientError, ArkvoryIntegrityError } from './transfer.js';

/** The largest range one `read` call of an extension may ask for. */
const MAX_EXTENSION_READ = 64 * 1024 ** 2;

/**
 * Lets the agreed transfer extension deliver a pending upload its own way (ADR 0079, 5.2).
 * True means the extension confirmed delivery. A session without multipart records can
 * now go straight to the server's verification step. False requires the core transfer.
 */
export async function extensionUpload(
  extensions: TransferExtensions,
  input: {
    readonly repository: string;
    readonly uploadId: string;
    readonly upload: UploadResponse;
    readonly file: Blob;
    readonly signal: AbortSignal | undefined;
  },
): Promise<boolean> {
  const signal = input.signal ?? new AbortController().signal;
  const chosen = await extensions.choose('upload', signal);
  const extension = chosen?.extension;
  if (!chosen || !extension?.upload) {
    extensions.report({ operation: 'upload', extension: null });
    return false;
  }
  const { offer } = chosen;
  try {
    // Read as unknown: an extension written in JavaScript may return anything.
    const sent: unknown = await extension.upload(
      {
        offer,
        channel: extensions.channel(offer),
        repository: input.repository,
        uploadId: input.uploadId,
        size: input.upload.descriptor.size,
        sha256: input.upload.descriptor.sha256,
        read: async (start, end) => {
          if (
            !Number.isSafeInteger(start) ||
            !Number.isSafeInteger(end) ||
            start < 0 ||
            end < start ||
            end >= input.file.size ||
            end - start + 1 > MAX_EXTENSION_READ
          )
            throw new ArkvoryClientError('invalid_argument', 'Invalid extension range');
          return new Uint8Array(await input.file.slice(start, end + 1).arrayBuffer());
        },
      },
      signal,
    );
    if (sent === true) {
      extensions.report({
        operation: 'upload',
        extension: { name: offer.name, version: offer.version },
      });
      return true;
    }
    if (extensions.mode === 'strict')
      throw new ArkvoryClientError('transfer_unavailable', 'The transfer extension declined');
    extensions.report({ operation: 'upload', extension: null, fallback: 'declined' });
    return false;
  } catch (error) {
    if (!extensions.fallsBack(error, signal)) throw error;
    extensions.report({ operation: 'upload', extension: null, fallback: 'failed' });
    return false;
  }
}

/** A descriptor in one spelling: labels and metadata compare as sets, not by their order. */
function descriptorKey(upload: UploadResponse): string {
  const { name, size, sha256, labels, metadata } = upload.descriptor;
  const entries = Object.entries(metadata).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify([
    upload.id,
    upload.repository,
    name,
    size,
    sha256,
    [...labels].sort(),
    entries,
  ]);
}

/** A descriptor just computed for this immutable Blob, e.g. by the console's hash worker. */
export interface PreparedUpload {
  readonly file: Blob;
  readonly descriptor: UploadResponse['descriptor'];
}

/** Before any write or reuse of a receipt, bind the caller's file to this exact session. */
export async function verifyUploadSource(
  upload: UploadResponse,
  repository: string,
  id: string,
  file: Blob,
  prepared: PreparedUpload | undefined,
  signal: AbortSignal | undefined,
) {
  if (upload.id !== id || upload.repository !== repository) throw new ArkvoryIntegrityError();
  if (Number(upload.descriptor.size) !== file.size)
    throw new ArkvoryClientError('size_mismatch', 'File size differs from upload');
  const mismatch = () => new ArkvoryClientError('file_changed', 'File differs from upload');
  if (prepared) {
    // Never reuse a precomputed hash for a second selection, even with the same name and size.
    if (
      prepared.file !== file ||
      descriptorKey(upload) !== descriptorKey({ ...upload, descriptor: prepared.descriptor })
    )
      throw mismatch();
    return;
  }
  if (typeof File !== 'undefined' && file instanceof File && file.name !== upload.descriptor.name)
    throw mismatch();
  const hash = sha256.create();
  try {
    const step = 1024 ** 2;
    for (let at = 0; at < file.size; at += step) {
      signal?.throwIfAborted();
      hash.update(new Uint8Array(await file.slice(at, at + step).arrayBuffer()));
    }
    signal?.throwIfAborted();
    if (bytesToHex(hash.digest()) !== upload.descriptor.sha256) throw mismatch();
  } finally {
    hash.destroy();
  }
}

/**
 * The published upload must be exactly the one that was asked for — the same session,
 * repository and descriptor (name, size, SHA-256, labels, metadata): the SDK checks it itself
 * whichever way the bytes travelled.
 */
export function sameUpload(result: UploadResponse, requested: UploadResponse) {
  if (descriptorKey(result) !== descriptorKey(requested)) throw new ArkvoryIntegrityError();
}

export function publishedAsRequested(result: UploadResponse, requested: UploadResponse) {
  sameUpload(result, requested);
  if (result.status !== 'available') throw new ArkvoryIntegrityError();
  return result;
}

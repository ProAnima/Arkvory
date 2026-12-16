import { readUpload } from '@proanima/arkvory-contracts';
import { ArkvoryClientError, TransferAttempts, delay } from './transfer.js';
import type { TransferOptions } from './transfer.js';
import type { HttpPort } from './http-transport.js';
import { repositoryPath } from './http-transport.js';
import type { transferPolicy } from './transfer.js';
import type { UploadsApi } from './uploads-api.js';
import { TransferExtensions } from './transfer-extensions.js';
import {
  extensionUpload,
  publishedAsRequested,
  sameUpload,
  verifyUploadSource,
} from './upload-extension.js';
import type { PreparedUpload } from './upload-extension.js';

const MIN_PART_BYTES = 8 * 1024 ** 2;
const MAX_PART_BYTES = 1024 ** 3;
/** Above this size assembly may outlive one request; the worker completes it durably instead. */
export const ASYNC_COMPLETION_BYTES = 16 * 1024 ** 3;

export class UploadTransfer {
  constructor(
    private readonly http: HttpPort,
    private readonly policy: ReturnType<typeof transferPolicy>,
    private readonly uploads: Pick<UploadsApi, 'status' | 'parts' | 'complete' | 'enqueue' | 'job'>,
    private readonly extensions: TransferExtensions = new TransferExtensions(http),
  ) {}
  async resume(
    repository: string,
    id: string,
    file: Blob,
    options: TransferOptions & {
      onProgress?: (bytes: number) => void;
      /** Local descriptor freshly hashed for this exact Blob. Never pass a server receipt. */
      prepared?: PreparedUpload;
    } = {},
  ) {
    const attempts = new TransferAttempts(this.policy, options);
    const upload = await attempts.run((signal) => this.uploads.status(repository, id, signal));
    if (upload.status !== 'pending' && upload.status !== 'available')
      throw new ArkvoryClientError('upload_cancelled', 'Upload is cancelled');
    await verifyUploadSource(upload, repository, id, file, options.prepared, options.signal);
    if (upload.status === 'available') return upload;
    if (file.size === 0) {
      const empty = await attempts.run(async (signal) => {
        // PUT /content is not replayed after publication; reconcile a lost response first.
        const current = await this.uploads.status(repository, id, signal);
        if (current.status === 'available') return current;
        sameUpload(current, upload);
        if (current.status !== 'pending')
          throw new ArkvoryClientError('upload_cancelled', 'Upload is cancelled');
        return readUpload(
          await this.http.json(
            await this.http.request(
              repositoryPath(repository, `uploads/${encodeURIComponent(id)}/content`),
              {
                method: 'PUT',
                headers: { 'Content-Type': 'application/octet-stream' },
                body: file,
              },
              signal,
            ),
            signal,
          ),
        );
      });
      return publishedAsRequested(empty, upload);
    }
    const delivered = await extensionUpload(this.extensions, {
      repository,
      uploadId: id,
      upload,
      file,
      signal: options.signal,
    });
    if (delivered) {
      const current = await attempts.run((signal) => this.uploads.status(repository, id, signal));
      if (current.status === 'available') return publishedAsRequested(current, upload);
      sameUpload(current, upload);
      if (current.status !== 'pending')
        throw new ArkvoryClientError('upload_cancelled', 'Upload is cancelled');
    }
    const existing = await attempts.run((signal) => this.uploads.parts(repository, id, signal));
    // A confirmed recipe with no multipart records already owns the whole object. Any
    // existing multipart records select the core's assembly path, which requires all parts.
    const delivery = !delivered ? 'core' : existing.items.length ? 'partial' : 'staged';
    if (delivery !== 'staged')
      await this.sendParts(repository, id, file, attempts, options, existing);
    // Assembly may be substantially slower than one bounded part transfer.
    const result =
      file.size < ASYNC_COMPLETION_BYTES
        ? await attempts.run((signal) => this.uploads.complete(repository, id, signal), 1_800_000)
        : await completeWithWorker(this.uploads, attempts, repository, id, options.signal);
    const published = publishedAsRequested(result, upload);
    if (delivery === 'staged') options.onProgress?.(file.size);
    return published;
  }

  /** Sends every part the server lacks; parts it holds must match the file. */
  private async sendParts(
    repository: string,
    id: string,
    file: Blob,
    attempts: TransferAttempts,
    options: TransferOptions & { onProgress?: (bytes: number) => void },
    existing: Awaited<ReturnType<UploadsApi['parts']>>,
  ) {
    const { partBytes } = existing;
    if (
      !Number.isSafeInteger(partBytes) ||
      partBytes < MIN_PART_BYTES ||
      partBytes > MAX_PART_BYTES ||
      partBytes % MIN_PART_BYTES !== 0
    )
      throw new ArkvoryClientError('invalid_response', 'Unsupported part size');
    const indices = new Set<number>();
    if (existing.items.length > Math.ceil(file.size / existing.partBytes))
      throw new ArkvoryClientError('invalid_response', 'Invalid server parts');
    for (const part of existing.items) {
      if (
        indices.has(part.index) ||
        part.index >= Math.ceil(file.size / existing.partBytes) ||
        part.size !== Math.min(existing.partBytes, file.size - part.index * existing.partBytes) ||
        !/^[a-f0-9]{64}$/.test(part.sha256)
      )
        throw new ArkvoryClientError('invalid_response', 'Invalid server parts');
      indices.add(part.index);
    }
    for (let offset = 0, index = 0; offset < file.size; offset += existing.partBytes, index++) {
      options.signal?.throwIfAborted();
      const part = file.slice(offset, Math.min(file.size, offset + existing.partBytes));
      const digest = await crypto.subtle.digest('SHA-256', await part.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest), (value) =>
        value.toString(16).padStart(2, '0'),
      ).join('');
      const prior = existing.items.find((value) => value.index === index);
      if (prior && prior.sha256 !== sha256)
        throw new ArkvoryClientError('file_changed', 'Selected file does not match uploaded parts');
      if (!prior)
        await attempts.run(async (signal) => {
          const response = await this.http.request(
            repositoryPath(repository, `uploads/${encodeURIComponent(id)}/parts/${String(index)}`),
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/octet-stream', 'X-Content-SHA256': sha256 },
              body: part,
            },
            signal,
          );
          await response.body?.cancel();
        });
      options.onProgress?.(Math.min(file.size, offset + existing.partBytes));
    }
  }
}

/** Waits for the worker; the job is keyed by upload, so a repeated enqueue returns the same job. */
export async function completeWithWorker(
  uploads: Pick<UploadsApi, 'status' | 'enqueue' | 'job'>,
  attempts: Pick<TransferAttempts, 'run'>,
  repository: string,
  id: string,
  signal: AbortSignal | undefined,
  pollMs = 1000,
) {
  // The attempt signal carries the per-attempt timeout and the caller's cancellation.
  const job = await attempts.run((s) => uploads.enqueue(repository, id, s));
  for (let wait = pollMs; ; wait = Math.min(wait * 2, 15 * pollMs)) {
    const current = await attempts.run((s) => uploads.job(job.id, s));
    if (current.status === 'completed')
      return attempts.run((s) => uploads.status(repository, id, s));
    if (current.status === 'failed')
      throw new ArkvoryClientError(
        'completion_failed',
        `Upload completion failed: ${current.errorCode ?? 'unknown'}`,
        current.errorCode ?? undefined,
      );
    await delay(wait, signal);
  }
}

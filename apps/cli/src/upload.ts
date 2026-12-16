import { openAsBlob } from 'node:fs';
import { basename, resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { record, text, readUpload, readAnnotations } from '@proanima/arkvory-contracts';
import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { exists, exclusive, readJson, saveJson } from './local-files.js';
import { CliError } from './errors.js';

export interface UploadInput {
  client: Pick<ArkvoryClient, 'create' | 'status' | 'resume'>;
  server: string;
  repository: string;
  path: string;
  state?: string;
  annotations?: string;
  label?: string;
  signal: AbortSignal;
  progress: (bytes: number, total: number) => void;
  requestTimeoutMs?: number;
  /** The artifact's name; the file's own name when absent (`tree push` names its archive). */
  name?: string;
  /** Already computed by the caller (put): the file is not read twice. */
  sha256?: string;
  /** The source already open (`mcp`): read through it instead of opening `path` again. */
  blob?: Blob;
  /** Labels and metadata as values (`mcp`) instead of an `annotations` file. */
  values?: { readonly labels?: readonly string[]; readonly metadata?: Record<string, string> };
}
export async function digest(blob: Blob, signal: AbortSignal) {
  const hash = createHash('sha256'),
    reader = blob.stream().getReader();
  try {
    for (;;) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      if (chunk.done) return hash.digest('hex');
      const bytes: unknown = chunk.value;
      if (!(bytes instanceof Uint8Array)) throw new CliError('invalid_file_stream');
      hash.update(bytes);
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}
export async function upload(input: UploadInput) {
  const path = resolve(input.path),
    state = resolve(input.state ?? path + '.arkvory-upload.json');
  if (state === path) throw new CliError('invalid_state_path');
  return exclusive(state, async () => {
    const blob = input.blob ?? (await openAsBlob(path));
    const sha256 = input.sha256 ?? (await digest(blob, input.signal));
    const annotations = readAnnotations({
      revision: 0,
      labels: input.label ? [input.label] : [],
      metadata: {},
      collections: [],
      ...(input.values ?? (input.annotations ? record(await readJson(input.annotations)) : {})),
    });
    const descriptor = {
      name: input.name ?? basename(path),
      size: String(blob.size),
      sha256,
      labels: annotations.labels,
      metadata: annotations.metadata,
    };
    let key: string = randomUUID();
    let id: string | undefined;
    if (await exists(state)) {
      const row = record(await readJson(state));
      if (
        row['format'] !== 1 ||
        row['kind'] !== 'upload' ||
        row['server'] !== input.server ||
        row['repository'] !== input.repository ||
        row['path'] !== path ||
        JSON.stringify(row['descriptor']) !== JSON.stringify(descriptor)
      )
        throw new CliError('checkpoint_mismatch', 6);
      const savedKey = text(row['key']);
      if (!/^[0-9a-f-]{36}$/.test(savedKey)) throw new CliError('invalid_checkpoint');
      key = savedKey;
      if (row['id'] !== undefined) id = text(row['id']);
    }
    const checkpoint = {
      format: 1,
      kind: 'upload',
      server: input.server,
      repository: input.repository,
      path,
      descriptor,
      key,
    };
    // Persist idempotency before the request: losing the create response must not duplicate bytes.
    await saveJson(state, { ...checkpoint, ...(id ? { id } : {}) });
    const session = id
      ? await input.client.status(
          input.repository,
          id,
          AbortSignal.any([input.signal, AbortSignal.timeout(input.requestTimeoutMs ?? 60000)]),
        )
      : await input.client.create(input.repository, key, descriptor, input.signal);
    const checked = readUpload(session);
    if (
      checked.repository !== input.repository ||
      (id && checked.id !== id) ||
      checked.descriptor.sha256 !== sha256 ||
      checked.descriptor.size !== descriptor.size
    )
      throw new CliError('checkpoint_mismatch', 6);
    await saveJson(state, { ...checkpoint, id: session.id });
    const result = await input.client.resume(input.repository, session.id, blob, {
      signal: input.signal,
      prepared: { file: blob, descriptor },
      onProgress: (bytes) => {
        input.progress(bytes, blob.size);
      },
    });
    // The receipt must name exactly the bytes that were read; nothing builds on any other. The
    // contract's code for a size or SHA-256 mismatch, not the download's `integrity_failed`.
    if (
      result.status !== 'available' ||
      result.id !== session.id ||
      result.repository !== input.repository ||
      result.descriptor.sha256 !== sha256 ||
      result.descriptor.size !== descriptor.size
    )
      throw new CliError('integrity_mismatch', 5);
    // Retain the receipt so retrying the same command after a lost success is idempotent.
    return { ...result, checkpoint: state };
  });
}

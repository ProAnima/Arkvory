import { randomUUID } from 'node:crypto';
import { BackupFailure } from '@proanima/arkvory-domain';
import { CaptureBackup } from '@proanima/arkvory-application';
import type { BackupCommand } from './arguments.js';
import type { CliContext } from './context.js';
import { sourceConfig } from './config.js';
import { captureDependencies, openCaptureSource, openVault, vaultKeys } from './source.js';
import { captureObserver } from './capture-progress.js';
import { sourceStorageRoots } from './storage-roots.js';

export async function runCapture(
  command: Extract<BackupCommand, { kind: 'capture' }>,
  context: CliContext,
): Promise<number> {
  const config = sourceConfig(context.env);
  const vault = await openVault(
    command.vault,
    await sourceStorageRoots(config.dataDirectory, config.modulesFile),
    vaultKeys(command.keyFile, context.env),
  );
  const { vaultId } = await vault.identity();
  const started = performance.now();
  const source = await openCaptureSource(config);
  try {
    context.logger.write({
      level: 'info',
      component: 'backup',
      code: 'backup.capture.started',
      vaultId,
    });
    const observer = captureObserver(source.pool, context.logger);
    const capture = new CaptureBackup(
      captureDependencies(source, vault, {
        config,
        release: context.release,
        tables: context.tables,
        progress: (event) => {
          observer.record(event);
        },
      }),
    );
    // Without a key every invocation is a new job; a key makes a retry reuse the same job.
    const result = await capture
      .run(command.idempotencyKey ?? `manual-${randomUUID()}`, {
        throwIfAborted() {
          context.cancellation.throwIfAborted();
          if (!source.active())
            throw new BackupFailure('lease_lost', 'Capture session to the database was lost');
        },
      })
      .finally(() => observer.flush());
    context.logger.write({
      level: 'info',
      component: 'backup',
      code: 'backup.capture.completed',
      jobId: result.jobId,
      pointId: result.pointId,
      vaultId,
      outcome: result.outcome,
      ...(result.snapshotAt === null ? {} : { snapshotAt: result.snapshotAt }),
      blobs: result.blobs,
      copied: result.copied,
      reused: result.reused,
      copiedBytes: result.copiedBytes,
      tables: result.tables,
      rows: result.rows,
      contentBytes: result.contentBytes,
      durationMs: Math.round(performance.now() - started),
    });
    return 0;
  } finally {
    await source.close();
  }
}

import { open } from 'node:fs/promises';

/** The file this process runs from, also after an update has replaced it at its path. */
const OWN_PROGRAM = '/proc/self/exe';
const CHUNK_BYTES = 1024 * 1024;

async function readThrough(path: string): Promise<void> {
  const file = await open(path, 'r');
  try {
    const buffer = Buffer.allocUnsafe(CHUNK_BYTES);
    while ((await file.read(buffer, 0, buffer.length)).bytesRead > 0);
  } finally {
    await file.close();
  }
}

/**
 * Keeps the running Node.js program in the page cache of a cluster server (ADR 0072).
 *
 * There the program lies on the replicated volume, and after the loss of a server DRBD holds all
 * I/O of the volume until that server is fenced, up to a minute. The kernel loads a program page
 * by page on first use: code that has not run yet, of the first download say, stopped the whole
 * process on such a page, not one request. No timer ran, the storage ownership expired (ADR 0042)
 * and a healthy API ended itself in the middle of its transfers.
 *
 * The pass is repeated because large transfers push unused pages out again; pages read more than
 * once are kept longer, and a pass over cached pages costs a memory copy. It runs outside the
 * event loop, never overlaps and never keeps the process alive by itself. A failed pass changes
 * nothing for requests; the next one tries again.
 */
export function keepProgramResident(
  options: {
    readonly path?: string;
    readonly intervalMs?: number;
    readonly read?: (path: string) => Promise<void>;
  } = {},
): { stop(): void } {
  const path = options.path ?? OWN_PROGRAM;
  const intervalMs = options.intervalMs ?? 60_000;
  const read = options.read ?? readThrough;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const pass = () => {
    void read(path)
      .catch(() => undefined)
      .finally(() => {
        if (stopped) return;
        timer = setTimeout(pass, intervalMs);
        timer.unref();
      });
  };
  pass();
  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

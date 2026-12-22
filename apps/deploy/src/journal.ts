import { join } from 'node:path';
import { jsonFile } from './files.js';
import { record } from './model.js';

/** Journal phases after which no deployment is in flight. */
export const settledPhases: readonly string[] = ['committed', 'rolled-back', 'recovered'];

/** Refuses to start over an interrupted deployment: only `recover` continues it. */
export async function checkJournal(root: string): Promise<void> {
  let journal: Record<string, unknown>;
  try {
    journal = record(await jsonFile(join(root, 'journal.json')));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
  if (!settledPhases.includes(String(journal['phase'])))
    throw new Error('Interrupted deployment; use recover after inspecting journal.json');
}

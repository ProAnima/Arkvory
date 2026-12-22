import type { Installation, Release } from './model.js';
import { updateDecision } from './model.js';
import { switchUnderJournal } from './journalled-switch.js';

export interface UpdatePort {
  stage(release: Release): Promise<void>;
  beforeStop?(): Promise<void>;
  stop(): Promise<void>;
  start(release: Release): Promise<void>;
  healthy(): Promise<void>;
  save(state: Installation): Promise<void>;
  journal(value: {
    phase: string;
    previous: Release;
    next: Release;
    backup?: string;
  }): Promise<void>;
}
export async function applyUpdate(
  state: Installation,
  next: Release,
  scheduled: boolean,
  port: UpdatePort,
): Promise<boolean> {
  const decision = updateDecision(state, next, scheduled);
  if (decision === 'unchanged') return false;
  if (decision === 'migrate') throw new Error('Schema change requires a verified backup first');
  // Complete download, verification and extraction before interrupting active transfers.
  await port.stage(next);
  await port.beforeStop?.();
  const start = async (release: Release): Promise<void> => {
    await port.start(release);
    await port.healthy();
  };
  // Same-schema updates never run migrations; restoration of the old executable is safe.
  await switchUnderJournal(
    {
      stop: () => port.stop(),
      activate: () => port.save({ ...state, current: next }),
      restore: () => port.save(state),
      start: (version) => start(version === 'next' ? next : state.current),
      journal: (phase) => port.journal({ phase, previous: state.current, next }),
    },
    { action: 'Update', previous: 'previous release' },
  );
  return true;
}

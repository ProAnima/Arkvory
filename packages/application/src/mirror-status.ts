import { ArkvoryError, authorizeAction } from '@proanima/arkvory-domain';
import type { Principal } from '@proanima/arkvory-domain';
import type { MirrorState, MirrorStateStore } from './mirror-ports.js';
import { initialMirrorState } from './mirror-sync.js';
import type { MirrorConflictReader, MirrorConflictSummary } from './mirror-conflicts.js';

/** A configured mirror as the status API shows it; the source key never leaves the worker. */
export interface MirrorConfiguration {
  readonly repository: string;
  readonly upstream: string;
  readonly sourceRepository: string;
  /** Import mode: versions with these stages are taken over into an ordinary repository. */
  readonly stages?: readonly string[];
}
export interface MirrorStatusEntry extends MirrorConfiguration {
  /** Null while waiting for the worker's first step. */
  readonly state: (Omit<MirrorState, 'phase'> & { phase: MirrorState['phase'] | 'pending' }) | null;
  /** Entries of the source put aside on a conflict while the rest goes on. */
  readonly conflicts: MirrorConflictSummary;
}

/** The status names at most this many entries set aside; the count covers all of them. */
export const CONFLICT_SAMPLE = 10;

/** Matches the default monitoring window of ArkvoryMirrorStale. */
const staleMs = 60 * 60 * 1000;

/** Project health at read time. Never overwrite the worker's checkpoint or invent a sync time. */
function health(
  mirror: MirrorConfiguration,
  state: MirrorState | null,
  active: boolean,
  now: string,
): MirrorStatusEntry['state'] {
  if (!active) {
    const pending = { ...initialMirrorState(mirror.repository, ''), phase: 'pending' as const };
    return { ...(state ?? pending), errorCode: 'mirror_worker_offline', errorAt: null };
  }
  if (!state || (state.errorCode !== null && state.errorCode !== 'mirror_source_behind'))
    return state;
  const age = state.checkedAt === null ? null : Date.parse(now) - Date.parse(state.checkedAt);
  if (
    (age === null && state.phase === 'following') ||
    (age !== null && (!Number.isFinite(age) || age < -staleMs || age >= staleMs))
  )
    return { ...state, errorCode: 'mirror_stale', errorAt: null };
  return state;
}

/** Mirror status of one repository for the console and CLI (ADR 0058). */
export class MirrorStatus {
  constructor(
    private readonly mirrors: readonly MirrorConfiguration[],
    private readonly states: Pick<MirrorStateStore, 'load'> & { workerActive(): Promise<boolean> },
    private readonly conflicts: MirrorConflictReader,
    private readonly now: () => string,
  ) {}

  /** Mirrored repositories of this installation: writes there are refused for every client. */
  get readOnlyRepositories(): readonly string[] {
    return this.mirrors.filter((mirror) => !mirror.stages).map((mirror) => mirror.repository);
  }

  /** States of every configured mirror, for the process metrics; no principal involved. */
  async all(): Promise<readonly MirrorStatusEntry[]> {
    return this.entries(this.mirrors);
  }

  private async entries(
    mirrors: readonly MirrorConfiguration[],
  ): Promise<readonly MirrorStatusEntry[]> {
    if (!mirrors.length) return [];
    const active = await this.states.workerActive();
    return Promise.all(mirrors.map((mirror) => this.entry(mirror, active)));
  }

  /** The mirrors whose repository the principal may read; others are left out, not refused. */
  async list(principal: Principal): Promise<readonly MirrorStatusEntry[]> {
    const visible = this.mirrors.filter((mirror) => {
      try {
        authorizeAction(principal, mirror.repository, 'repository.read', ['read']);
        return true;
      } catch {
        return false;
      }
    });
    return this.entries(visible);
  }

  async get(principal: Principal, repository: string): Promise<MirrorStatusEntry> {
    authorizeAction(principal, repository, 'repository.read', ['read']);
    const mirror = this.mirrors.find((entry) => entry.repository === repository);
    if (!mirror) throw new ArkvoryError('not_found', 'The repository is not a mirror');
    return this.entry(mirror, await this.states.workerActive());
  }

  private async entry(mirror: MirrorConfiguration, active: boolean): Promise<MirrorStatusEntry> {
    const { repository, upstream, sourceRepository } = mirror;
    return {
      repository,
      upstream,
      sourceRepository,
      ...(mirror.stages ? { stages: mirror.stages } : {}),
      state: health(mirror, await this.states.load(repository), active, this.now()),
      conflicts: await this.conflicts.summary(repository, CONFLICT_SAMPLE),
    };
  }
}

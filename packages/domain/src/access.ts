import type { CredentialKind, TokenScope } from './credentials.js';
import { ArkvoryError } from './errors.js';
import { requireRepository } from './identifiers.js';
import type { ManagedCredential, ServiceAction } from './service-policy.js';

export interface Principal {
  /** Every producer declares how the caller authenticated; policies must not guess from IDs. */
  readonly credential: CredentialKind;
  /** Present only for personal tokens; grants are already narrowed to this scope. */
  readonly tokenScope?: TokenScope;
  readonly managed?: ManagedCredential;
  readonly serviceAdministrator?: boolean;
  readonly id: string;
  readonly repositories: readonly string[];
  readonly permissions: readonly ('read' | 'write')[];
  readonly grants?: readonly {
    readonly repository: string;
    readonly permissions: readonly ('read' | 'write')[];
  }[];
  readonly administrator?: boolean;
  /**
   * Correlation ID of the request (or job) this principal was resolved for. Set only by a
   * composition root; authorization never reads it. Audit and job adapters persist it.
   */
  readonly requestId?: string;
  /**
   * Mirrored repositories of this installation (ADR 0058), set by the API composition root for
   * every request: changes there come only from synchronization, whatever the grants say.
   */
  readonly readOnlyRepositories?: readonly string[];
}

/** A mirrored repository refuses changes with a distinct reason instead of a missing grant. */
export function requireWritable(principal: Principal, repository: string): void {
  if (principal.readOnlyRepositories?.includes(repository))
    throw new ArkvoryError('conflict', 'This repository is a read-only mirror', {
      reason: 'mirror_read_only',
    });
}

export function authorize(
  principal: Principal,
  repository: string,
  permission: 'read' | 'write',
): void {
  if (principal.managed)
    throw new ArkvoryError('forbidden', 'Explicit service action required', {
      reason: 'permission_missing',
    });
  requireRepositoryGrant(principal, repository, permission);
  if (permission === 'write') requireWritable(principal, repository);
}

/** The repository grant alone, for a reading action that legacy credentials hold by `write`. */
export function requireRepositoryGrant(
  principal: Principal,
  repository: string,
  permission: 'read' | 'write',
): void {
  requireRepository(repository);
  const allowed = principal.grants
    ? principal.grants.some(
        (grant) => grant.repository === repository && grant.permissions.includes(permission),
      )
    : principal.repositories.includes(repository) && principal.permissions.includes(permission);
  if (!allowed)
    throw new ArkvoryError('forbidden', 'Repository access denied', {
      reason: 'permission_missing',
    });
}

export interface MutationAccess {
  readonly principal: Principal;
  readonly repository: string;
  readonly actions: readonly ServiceAction[];
}

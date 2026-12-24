import type { BackupPermissionName } from './backup-wire.js';
import type { AdministrationPermission } from './delegation-api.js';
import type { servicePermissionNames } from './service-api.js';

export type ServicePermission = (typeof servicePermissionNames)[number];
export type ApiMethod = 'get' | 'head' | 'post' | 'put' | 'patch' | 'delete';
export interface OperationPolicy {
  operationId: string;
  tag: string;
  access:
    | {
        kind:
          | 'public'
          | 'authenticated'
          | 'account-session'
          | 'administrator'
          | 'service-bootstrap'
          | 'bootstrap-or-own-key'
          | 'pending-or-active-key';
      }
    | {
        kind: 'repository-discovery';
        action: 'repository.read';
        resource: 'visible-repositories' | 'path.repository';
        legacy: 'own-nonempty-grants';
        invisible: 'omit' | 'not_found';
      }
    | { kind: 'system'; action: BackupPermissionName }
    | {
        kind: 'service-administration';
        action: AdministrationPermission;
        resource: 'visible-accounts' | 'path.id' | 'key.accountId';
        bootstrapAlternative: true;
      }
    | {
        kind: 'repository';
        resource: 'path.repository' | 'job.repository';
        actions: readonly ServicePermission[];
        legacy: readonly ('read' | 'write')[] | null;
        owner?: 'upload' | 'job' | 'reference';
      };
  retry:
    | 'read'
    | 'never-automatic'
    | 'idempotent'
    | 'idempotency-key'
    | 'compare-and-swap'
    | 'reconcile-upload'
    | 'reconcile-job';
}

/** One line of the table of rights: address, method, operationId, tag, access and retry. */
export type OperationEntry = readonly [
  path: string,
  method: ApiMethod,
  operationId: string,
  tag: string,
  access: OperationPolicy['access'],
  retry: OperationPolicy['retry'],
];

/**
 * The operations of an application with their rights. The table keeps the order in which they are
 * added, so the application gives two groups, each named after the part of the core it precedes.
 */
export interface ApplicationOperations {
  readonly beforeEvents: readonly OperationEntry[];
  readonly beforeBackups: readonly OperationEntry[];
}

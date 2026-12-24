import { accountAdministrationOperations } from './account-operation-policies.js';
import { backupOperations } from './backup-api.js';
import { feedbackOperations } from './feedback-api.js';
import { updateOperations } from './updates-api.js';
import { fleetOperations } from './fleet-api.js';
import { downloadSettingsOperations } from './download-settings-api.js';
import { siteChangeOperations } from './site-changes-api.js';
import { eventOperations } from './events/feed.js';
import { moduleOperations } from './modules-api.js';
import { licenseOperations } from './license-api.js';
import { registryOperations } from './registry-operations.js';
import type { AdministrationPermission } from './delegation-api.js';
import type { ApiMethod, OperationPolicy } from './operation-types.js';
export type { ApiMethod, OperationPolicy } from './operation-types.js';

const policies: Record<string, Partial<Record<ApiMethod, OperationPolicy>>> = {};
function add(
  path: string,
  method: ApiMethod,
  operationId: string,
  tag: string,
  access: OperationPolicy['access'],
  retry: OperationPolicy['retry'] = 'never-automatic',
) {
  const entry = policies[path] ?? {};
  if (entry[method]) throw new Error(`Duplicate operation policy: ${method} ${path}`);
  entry[method] = { operationId, tag, access, retry };
  policies[path] = entry;
}
add('/health/live', 'get', 'getLiveness', 'System', { kind: 'public' }, 'read');
add('/health/status', 'get', 'getReadinessStatus', 'System', { kind: 'public' }, 'read');
for (const [tag, operations] of [
  ['Updates', updateOperations],
  ['Fleet', fleetOperations],
  ['Downloads', downloadSettingsOperations],
  ['Changes', siteChangeOperations],
  ['Feedback', feedbackOperations],
  ['System', moduleOperations],
  ['System', licenseOperations],
] as const)
  for (const [path, method, id, kind, retry] of operations)
    add(`/api/v1${path}`, method, id, tag, { kind }, retry);
for (const operation of registryOperations.beforeEvents) add(...operation);
// ADR 0080: every caller may read; each event is filtered by the caller's permissions.
for (const [path, method, id, retry] of eventOperations)
  add(`/api/v1${path}`, method, id, 'Events', { kind: 'authenticated' }, retry);
add('/health/ready', 'get', 'getReadiness', 'System', { kind: 'authenticated' }, 'read');
add('/health/metrics', 'get', 'getMetrics', 'System', { kind: 'authenticated' }, 'read');
add('/api/v1/openapi.json', 'get', 'getOpenApi', 'System', { kind: 'authenticated' }, 'read');
add('/api/v1/capabilities', 'get', 'getCapabilities', 'System', { kind: 'authenticated' }, 'read');
add(
  '/api/v1/operations',
  'get',
  'listVisibleOperations',
  'System',
  { kind: 'authenticated' },
  'read',
);
add(
  '/api/v1/auth/permissions',
  'get',
  'getOwnPermissions',
  'Identity',
  { kind: 'authenticated' },
  'read',
);
add('/api/v1/auth/login', 'post', 'login', 'Identity', { kind: 'public' });
add('/api/v1/auth/register', 'post', 'registerAccount', 'Identity', { kind: 'public' });
add('/api/v1/auth/options', 'get', 'getAuthOptions', 'Identity', { kind: 'public' }, 'read');
// ADR 0098: the recovery key issues a one-time code; the code is the credential of the claim.
add('/api/v1/setup/owner-code', 'post', 'issueOwnerSetupCode', 'Identity', {
  kind: 'service-bootstrap',
});
add('/api/v1/setup/owner', 'post', 'claimOwnerSetup', 'Identity', { kind: 'public' });
add(
  '/api/v1/auth/tokens',
  'get',
  'listUserTokens',
  'Identity',
  { kind: 'account-session' },
  'read',
);
add('/api/v1/auth/tokens', 'post', 'createUserToken', 'Identity', { kind: 'account-session' });
add(
  '/api/v1/auth/tokens/{id}',
  'delete',
  'revokeUserToken',
  'Identity',
  { kind: 'account-session' },
  'idempotent',
);
add('/api/v1/auth/me', 'get', 'getCurrentPrincipal', 'Identity', { kind: 'authenticated' }, 'read');
add('/api/v1/auth/logout', 'post', 'logout', 'Identity', { kind: 'authenticated' }, 'idempotent');
add('/api/v1/auth/password', 'post', 'changeOwnPassword', 'Identity', { kind: 'account-session' });
for (const [path, method, id] of accountAdministrationOperations)
  add(
    `/api/v1${path}`,
    method,
    id,
    'Identity',
    { kind: 'administrator' },
    method === 'get'
      ? 'read'
      : method === 'put' || method === 'delete'
        ? 'idempotent'
        : 'never-automatic',
  );
for (const [path, method, id, retry] of [
  ['/service-accounts', 'get', 'listServiceAccounts', 'read'],
  ['/service-accounts', 'post', 'createServiceAccount', 'never-automatic'],
  ['/service-accounts/{id}', 'get', 'getServiceAccount', 'read'],
  ['/service-accounts/{id}', 'patch', 'updateServiceAccount', 'compare-and-swap'],
  ['/service-accounts/{id}/policy', 'get', 'getServicePolicy', 'read'],
  ['/service-accounts/{id}/policy', 'put', 'setServicePolicy', 'compare-and-swap'],
  ['/service-accounts/{id}/keys', 'get', 'listServiceKeys', 'read'],
  ['/service-accounts/{id}/keys', 'post', 'issueServiceKey', 'idempotency-key'],
  ['/service-accounts/{id}/audit', 'get', 'getServiceAudit', 'read'],
  ['/api-keys/{id}', 'get', 'getServiceKey', 'read'],
  ['/api-keys/{id}/rotate', 'post', 'rotateServiceKey', 'idempotency-key'],
  ['/api-keys/{id}/revoke', 'post', 'revokeServiceKey', 'idempotent'],
] as const) {
  const actions: Record<string, AdministrationPermission> = {
    listServiceAccounts: 'service-account.read',
    getServiceAccount: 'service-account.read',
    updateServiceAccount: 'service-account.manage',
    getServicePolicy: 'policy.read',
    setServicePolicy: 'policy.manage',
    listServiceKeys: 'credential.read',
    issueServiceKey: 'credential.manage',
    getServiceAudit: 'service-audit.read',
    getServiceKey: 'credential.read',
    rotateServiceKey: 'credential.manage',
    revokeServiceKey: 'credential.manage',
  };
  const action = actions[id];
  add(
    `/api/v1${path}`,
    method,
    id,
    'Services',
    action
      ? {
          kind: 'service-administration',
          action,
          resource:
            id === 'listServiceAccounts'
              ? 'visible-accounts'
              : path.startsWith('/api-keys')
                ? 'key.accountId'
                : 'path.id',
          bootstrapAlternative: true,
        }
      : { kind: 'service-bootstrap' },
    retry,
  );
}
add(
  '/api/v1/api-keys/{id}/delegations',
  'get',
  'listServiceDelegations',
  'Services',
  { kind: 'bootstrap-or-own-key' },
  'read',
);
add(
  '/api/v1/api-keys/{id}/delegations/{accountId}',
  'put',
  'setServiceDelegation',
  'Services',
  { kind: 'service-bootstrap' },
  'compare-and-swap',
);
add(
  '/api/v1/api-keys/{id}/delegations/{accountId}',
  'delete',
  'removeServiceDelegation',
  'Services',
  { kind: 'service-bootstrap' },
  'compare-and-swap',
);
add(
  '/api/v1/auth/activate-key',
  'post',
  'activateServiceKey',
  'Services',
  { kind: 'pending-or-active-key' },
  'idempotent',
);
for (const operation of registryOperations.beforeBackups) add(...operation);
for (const [path, method, id, action, retry] of backupOperations)
  add(`/api/v1${path}`, method, id, 'Backups', { kind: 'system', action }, retry);
export const operationPolicies: Readonly<typeof policies> = policies;

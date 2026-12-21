const str = { type: 'string' } as const;
const id = { type: 'string', format: 'uuid' } as const;
const account = {
  type: 'object',
  required: ['id', 'name', 'administrator', 'enabled'],
  properties: { id, name: str, administrator: { type: 'boolean' }, enabled: { type: 'boolean' } },
};
const grant = {
  type: 'object',
  required: ['repository', 'access'],
  properties: { repository: str, access: { type: 'string', enum: ['read', 'write'] } },
};
const group = {
  type: 'object',
  required: ['id', 'name', 'members', 'grants'],
  properties: {
    id,
    name: str,
    members: { type: 'array', items: id },
    grants: { type: 'array', items: grant },
  },
};
const tokenScope = { type: 'string', enum: ['read', 'read-write'] } as const;
const userToken = {
  type: 'object',
  required: ['id', 'name', 'prefix', 'scope', 'createdAt', 'revoked'],
  properties: {
    id,
    name: str,
    prefix: str,
    scope: tokenScope,
    createdAt: { type: 'string', format: 'date-time' },
    expiresAt: { type: 'string', format: 'date-time', nullable: true },
    lastUsedAt: { type: 'string', format: 'date-time', nullable: true },
    revoked: { type: 'boolean' },
  },
};
const createdUserToken = {
  type: 'object',
  required: [...userToken.required, 'token'],
  properties: { ...userToken.properties, token: str },
};
const body = (schema: unknown) => ({ required: true, content: { 'application/json': { schema } } });
const response = (schema: unknown) => ({
  description: 'Success',
  content: { 'application/json': { schema } },
});
const error = { description: 'Error with code, message and requestId' };
const tokenList = response({
  type: 'object',
  required: ['items'],
  properties: { items: { type: 'array', maxItems: 100, items: userToken } },
});
const throttled =
  'Anonymous attempts are throttled per client address and per account; 429 rate_limited carries Retry-After.';
const path = (name: string) => ({
  name,
  in: 'path',
  required: true,
  schema: name === 'repository' ? str : id,
});
export const identityPaths = {
  '/api/v1/auth/login': {
    post: {
      security: [],
      summary: 'Exchange account credentials for a 12-hour bearer session',
      description: throttled,
      requestBody: body({
        type: 'object',
        additionalProperties: false,
        required: ['name', 'password'],
        properties: { name: str, password: { type: 'string', format: 'password' } },
      }),
      responses: {
        200: response({
          type: 'object',
          required: ['token', 'expiresAt', 'account'],
          properties: { token: str, expiresAt: { type: 'string', format: 'date-time' }, account },
        }),
        default: error,
      },
    },
  },
  '/api/v1/auth/register': {
    post: {
      security: [],
      summary: 'Register a new account and exchange credentials for a 12-hour session',
      description: throttled,
      requestBody: body({
        type: 'object',
        additionalProperties: false,
        required: ['name', 'password'],
        properties: { name: str, password: { type: 'string', format: 'password' } },
      }),
      responses: {
        201: response({
          type: 'object',
          required: ['token', 'expiresAt', 'account'],
          properties: { token: str, expiresAt: { type: 'string', format: 'date-time' }, account },
        }),
        default: error,
      },
    },
  },
  '/api/v1/setup/owner-code': {
    post: {
      summary:
        'Issue a one-time code for the first owner; the recovery key only, before any account',
      description:
        'The code works for 24 hours and replaces any code issued before it. 409 owner_exists once an account exists. The code is shown once and kept only as a digest.',
      responses: {
        201: response({
          type: 'object',
          required: ['code', 'expiresAt'],
          properties: {
            code: { type: 'string', pattern: '^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$' },
            expiresAt: { type: 'string', format: 'date-time' },
          },
        }),
        default: error,
      },
    },
  },
  '/api/v1/setup/owner': {
    post: {
      security: [],
      summary: 'Create the first owner with a one-time code and start a 12-hour session',
      description:
        'The code is compared in upper case without separators. The owner is an administrator with write access to releases through the access group arkvory-owners. 401 setup_code_invalid for an unknown, used or expired code, 409 owner_exists once an account exists, 429 setup_attempts with Retry-After.',
      requestBody: body({
        type: 'object',
        additionalProperties: false,
        required: ['code', 'name', 'password'],
        properties: {
          code: str,
          name: str,
          password: { type: 'string', format: 'password' },
        },
      }),
      responses: {
        201: response({
          type: 'object',
          required: ['token', 'expiresAt', 'account'],
          properties: { token: str, expiresAt: { type: 'string', format: 'date-time' }, account },
        }),
        default: error,
      },
    },
  },
  '/api/v1/auth/options': {
    get: {
      security: [],
      summary: 'Public sign-in options for a console before authentication',
      responses: {
        200: response({
          type: 'object',
          required: ['selfRegistration'],
          properties: { selfRegistration: { type: 'boolean' } },
        }),
        default: error,
      },
    },
  },
  '/api/v1/auth/tokens': {
    get: {
      summary: 'List personal access tokens of the signed-in account; session only, active first',
      responses: { 200: tokenList, default: error },
    },
    post: {
      summary: 'Create a personal access token; requires an interactive session, not a token',
      description:
        'expiresAt defaults to 90 days and must be in the future and within 365 days. scope defaults to read-write; read tokens never write. Tokens never carry administrator rights.',
      requestBody: body({
        type: 'object',
        additionalProperties: false,
        required: ['name'],
        properties: {
          name: str,
          expiresAt: { type: 'string', format: 'date-time' },
          scope: tokenScope,
        },
      }),
      responses: {
        201: response(createdUserToken),
        default: error,
      },
    },
  },
  '/api/v1/auth/tokens/{id}': {
    parameters: [path('id')],
    delete: {
      summary: 'Revoke a personal access token for the signed-in account',
      responses: { 204: { description: 'Token revoked' }, default: error },
    },
  },
  '/api/v1/auth/logout': {
    post: {
      summary: 'Revoke current account session',
      responses: { 204: { description: 'Revoked' }, default: error },
    },
  },
  '/api/v1/auth/password': {
    post: {
      summary:
        'Change own password; requires an interactive session and revokes all sessions and personal tokens',
      requestBody: body({
        type: 'object',
        additionalProperties: false,
        required: ['currentPassword', 'newPassword'],
        properties: {
          currentPassword: { type: 'string', format: 'password' },
          newPassword: { type: 'string', format: 'password' },
        },
      }),
      responses: { 204: { description: 'Password changed; sign in again' }, default: error },
    },
  },
  '/api/v1/auth/me': {
    get: {
      summary: 'Current principal and repository grants',
      responses: {
        200: response({
          type: 'object',
          required: ['id', 'administrator', 'grants'],
          properties: {
            id: str,
            administrator: { type: 'boolean' },
            credential: {
              type: 'string',
              enum: ['session', 'personal-token', 'service-key', 'file-key'],
            },
            tokenScope: tokenScope,
            grants: {
              type: 'array',
              items: {
                type: 'object',
                required: ['repository', 'permissions'],
                properties: {
                  repository: str,
                  permissions: {
                    type: 'array',
                    items: { type: 'string', enum: ['read', 'write'] },
                  },
                },
              },
            },
          },
        }),
        default: error,
      },
    },
  },
  '/api/v1/users': {
    get: {
      summary: 'List accounts; administrator only',
      responses: {
        200: response({ type: 'object', properties: { items: { type: 'array', items: account } } }),
        default: error,
      },
    },
    post: {
      summary: 'Create account; administrator only',
      requestBody: body({
        type: 'object',
        additionalProperties: false,
        required: ['name', 'password'],
        properties: {
          name: str,
          password: { type: 'string', format: 'password' },
          administrator: { type: 'boolean' },
        },
      }),
      responses: { 201: response(account), default: error },
    },
  },
  '/api/v1/users/{id}': {
    parameters: [path('id')],
    patch: {
      summary:
        'Enable, disable or reset an account password; administrator only; revokes sessions when disabled or reset and personal tokens when reset',
      requestBody: body({
        type: 'object',
        additionalProperties: false,
        properties: {
          enabled: { type: 'boolean' },
          password: { type: 'string', format: 'password' },
        },
      }),
      responses: { 200: response(account), default: error },
    },
  },
  '/api/v1/users/{id}/tokens': {
    parameters: [path('id')],
    get: {
      summary: 'List personal access tokens of an account; administrator session or key only',
      responses: { 200: tokenList, default: error },
    },
  },
  '/api/v1/users/{id}/tokens/{tokenId}': {
    parameters: [path('id'), path('tokenId')],
    delete: {
      summary: 'Revoke a personal access token of an account; administrator session or key only',
      responses: { 204: { description: 'Token revoked' }, default: error },
    },
  },
  '/api/v1/access-groups': {
    get: {
      summary: 'List groups, members and grants; administrator only',
      responses: {
        200: response({ type: 'object', properties: { items: { type: 'array', items: group } } }),
        default: error,
      },
    },
    post: {
      summary: 'Create access group; administrator only',
      requestBody: body({
        type: 'object',
        additionalProperties: false,
        required: ['name'],
        properties: { name: str },
      }),
      responses: { 201: response(group), default: error },
    },
  },
  '/api/v1/access-groups/{id}/members/{userId}': {
    parameters: [path('id'), path('userId')],
    put: {
      summary: 'Add account to group; administrator only',
      responses: { 204: { description: 'Member added' }, default: error },
    },
    delete: {
      summary: 'Remove account from group; administrator only',
      responses: { 204: { description: 'Member removed' }, default: error },
    },
  },
  '/api/v1/access-groups/{id}/grants/{repository}': {
    parameters: [path('id'), path('repository')],
    put: {
      summary: 'Set repository group access; administrator only',
      requestBody: body({
        type: 'object',
        additionalProperties: false,
        required: ['access'],
        properties: { access: { type: 'string', enum: ['read', 'write'] } },
      }),
      responses: { 204: { description: 'Grant set' }, default: error },
    },
    delete: {
      summary: 'Remove repository group access; administrator only',
      responses: { 204: { description: 'Grant removed' }, default: error },
    },
  },
};

import {
  ArkvoryError,
  requireAccountName,
  requirePassword,
  withField,
} from '@proanima/arkvory-domain';
import type { Principal } from '@proanima/arkvory-domain';
import { anonymousActor, securityActor } from './security-audit.js';
import type { SecurityActor } from './security-audit.js';
import type { Account, IdentityStore, LoginResult } from './identity.js';

/** A setup code as it is shown once: the value and when it stops working. */
export interface OwnerSetupCode {
  readonly code: string;
  readonly expiresAt: string;
}

/**
 * The first owner of an installation (ADR 0098). The store keeps codes only as digests and does
 * both operations atomically with the account table, so a code never outlives the first account.
 */
export interface OwnerSetupStore {
  /**
   * Replaces any earlier code with a new one, valid until `expiresAt`. Refuses with conflict
   * `owner_exists` once any account exists; the success is audited in the same transaction.
   */
  issue(expiresAt: Date, actor: SecurityActor): Promise<OwnerSetupCode>;
  /**
   * Trades a live code for an administrator account with write access to `releases`, once. The
   * code, the account check, the account, its access group and the audit rows are one
   * transaction: two callers with the same code get one account. An unknown, used or expired
   * code is unauthorized `setup_code_invalid` and is audited as a failure.
   */
  claim(code: string, name: string, password: string, actor: SecurityActor): Promise<Account>;
}

export interface OwnerSetupOptions {
  readonly now: () => Date;
  /** How long a code works; the installer opens the console with it at once. */
  readonly lifetimeMs: number;
}

/** Normal form of a code: upper case without separators; 20 Crockford base32 characters. */
export function normalSetupCode(value: string): string {
  return value.toUpperCase().replace(/[^0-9A-Z]/g, '');
}
const CODE = /^[0-9A-HJKMNP-TV-Z]{20}$/;

export class OwnerSetupService {
  constructor(
    private readonly store: OwnerSetupStore,
    /** Signs the new owner in, as registration does: the console needs no second form. */
    private readonly sessions: Pick<IdentityStore, 'login'>,
    private readonly options: OwnerSetupOptions,
  ) {}

  /** Only the recovery key of the installation may issue a code: no account exists yet. */
  async issue(principal: Principal, clientIp: string | null): Promise<OwnerSetupCode> {
    if (principal.managed || principal.serviceAdministrator !== true)
      throw new ArkvoryError('forbidden', 'The recovery key of the installation is required', {
        reason: 'permission_missing',
      });
    const expiresAt = new Date(this.options.now().getTime() + this.options.lifetimeMs);
    return this.store.issue(expiresAt, securityActor(principal, clientIp));
  }

  async claim(
    code: unknown,
    name: unknown,
    password: unknown,
    clientIp: string | null,
    requestId?: string,
  ): Promise<LoginResult> {
    const normal = withField('/code', () => {
      if (typeof code !== 'string' || !CODE.test(normalSetupCode(code)))
        throw new ArkvoryError('invalid_input', 'Setup code has 20 letters and digits');
      return normalSetupCode(code);
    });
    // Field locations mirror the request members of the operation (ADR 0051).
    const validName = withField('/name', () => requireAccountName(name));
    const validPassword = withField('/password', () => requirePassword(password));
    const actor = anonymousActor(clientIp, requestId);
    await this.store.claim(normal, validName, validPassword, actor);
    return this.sessions.login(validName, validPassword, actor);
  }
}

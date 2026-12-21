import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { ArkvoryError } from '@proanima/arkvory-domain';
import type {
  Account,
  OwnerSetupCode,
  OwnerSetupStore,
  SecurityActor,
} from '@proanima/arkvory-application';
import { passwordHash } from './password-login.js';
import { inTransaction } from './pg-transaction.js';
import { appendSecurityEvent } from './security-audit.js';
import { capacityMutation, success } from './identity-mutation.js';

/** Schema version of the setup code table (ADR 0098). */
export const OWNER_SETUP_MIGRATION = 53;

/** Crockford base32 without I, L, O, U: read aloud or typed without confusion. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** The access group the first owner writes `releases` through, as the installers always made. */
const OWNER_GROUP = 'arkvory-owners';

const digest = (normal: string) => createHash('sha256').update(normal).digest();

/**
 * `XXXXX-XXXXX-XXXXX-XXXXX`: 100 random bits. Each byte gives 5 bits (256 is a multiple of 32),
 * so every character is uniform.
 */
function setupCode(): { shown: string; normal: string } {
  const normal = Array.from(randomBytes(20), (byte) => ALPHABET[byte % 32] ?? '0').join('');
  const shown = [0, 5, 10, 15].map((at) => normal.slice(at, at + 5)).join('-');
  return { shown, normal };
}

async function anyAccount(client: PoolClient): Promise<boolean> {
  return ((await client.query('SELECT 1 FROM arkvory_users LIMIT 1')).rowCount ?? 0) > 0;
}

const ownerExists = () =>
  new ArkvoryError('conflict', 'An account already exists; sign in or use account recovery', {
    reason: 'owner_exists',
  });

/**
 * The first owner by a one-time code (ADR 0098). Every change runs under the account lock of
 * `capacityMutation`, so "no account yet" stays true until the transaction commits: a code
 * cannot be issued or traded beside a concurrent account creation. Codes live only as SHA-256.
 */
export class PostgresOwnerSetup implements OwnerSetupStore {
  constructor(private readonly pool: Pool) {}

  async issue(expiresAt: Date, actor: SecurityActor): Promise<OwnerSetupCode> {
    const code = setupCode();
    await capacityMutation(this.pool, async (client) => {
      if (await anyAccount(client)) throw ownerExists();
      // One live code: a new one replaces the codes issued before it.
      await client.query('DELETE FROM arkvory_owner_setup_codes');
      await client.query(
        'INSERT INTO arkvory_owner_setup_codes(code_sha256, created_by, expires_at) VALUES ($1,$2,$3)',
        [digest(code.normal), actor.id ?? 'unknown', expiresAt],
      );
      await appendSecurityEvent(
        client,
        actor,
        success('owner.setup.issue', 'owner-setup', { expiresAt: expiresAt.toISOString() }),
      );
    });
    return { code: code.shown, expiresAt: expiresAt.toISOString() };
  }

  async claim(code: string, name: string, password: string, actor: SecurityActor) {
    const salt = randomBytes(16).toString('hex');
    // Hashing happens before the lock: the transaction holds it only for the inserts.
    const hash = (await passwordHash(password, salt)).toString('hex');
    const owner: Account = { id: randomUUID(), name, administrator: true, enabled: true };
    const refused = await capacityMutation(this.pool, async (client) => {
      if (await anyAccount(client)) throw ownerExists();
      const used = await client.query(
        'DELETE FROM arkvory_owner_setup_codes WHERE code_sha256=$1 AND expires_at>=now()',
        [digest(code)],
      );
      if (!used.rowCount) return true;
      await createOwner(client, owner, salt, hash, actor);
      return false;
    });
    if (refused) {
      // The failure is audited outside the refused transaction, which changed nothing.
      await inTransaction(this.pool, (client) =>
        appendSecurityEvent(client, actor, {
          action: 'owner.setup.claim',
          target: 'owner-setup',
          outcome: 'failure',
          code: 'setup_code_invalid',
        }),
      );
      throw new ArkvoryError('unauthorized', 'Setup code is unknown, used or expired', {
        reason: 'setup_code_invalid',
      });
    }
    return owner;
  }
}

async function createOwner(
  client: PoolClient,
  owner: Account,
  salt: string,
  hash: string,
  actor: SecurityActor,
): Promise<void> {
  const group = randomUUID();
  await client.query(
    `INSERT INTO arkvory_users(id,name,password_salt,password_hash,administrator)
     VALUES ($1,$2,$3,$4,true)`,
    [owner.id, owner.name, salt, hash],
  );
  await client.query(
    `INSERT INTO arkvory_access_groups(id,name) VALUES ($1,$2)
     ON CONFLICT DO NOTHING`,
    [group, OWNER_GROUP],
  );
  // A group of that name left by an earlier attempt is reused; ids are looked up by name.
  const found = await client.query<{ id: string }>(
    'SELECT id FROM arkvory_access_groups WHERE lower(name)=lower($1)',
    [OWNER_GROUP],
  );
  const groupId = found.rows[0]?.id ?? group;
  await client.query(
    `INSERT INTO arkvory_group_grants(group_id,repository,access) VALUES ($1,'releases','write')
     ON CONFLICT (group_id,repository) DO UPDATE SET access='write'`,
    [groupId],
  );
  await client.query(
    'INSERT INTO arkvory_group_members(group_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
    [groupId, owner.id],
  );
  const target = `user:${owner.id}`;
  await appendSecurityEvent(
    client,
    actor,
    success('owner.setup.claim', target, { name: owner.name }),
  );
  await appendSecurityEvent(
    client,
    actor,
    success('user.create', target, { name: owner.name, administrator: true }),
  );
  await appendSecurityEvent(
    client,
    actor,
    success('group.member.add', `group:${groupId}`, {
      userId: owner.id,
    }),
  );
}

export async function migrateOwnerSetup(client: PoolClient): Promise<void> {
  if (
    (
      await client.query('SELECT version FROM arkvory_migrations WHERE version=$1', [
        OWNER_SETUP_MIGRATION,
      ])
    ).rowCount
  )
    return;
  await client.query(`
    CREATE TABLE IF NOT EXISTS arkvory_owner_setup_codes(
      code_sha256 bytea PRIMARY KEY CHECK (length(code_sha256) = 32),
      created_by varchar(160) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL
    )`);
  await client.query('INSERT INTO arkvory_migrations(version) VALUES($1)', [OWNER_SETUP_MIGRATION]);
}

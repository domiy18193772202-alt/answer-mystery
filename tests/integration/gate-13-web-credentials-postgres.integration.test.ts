import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAccountLifecycleService } from '../../packages/application/src';
import { createOpaqueTokenCodec, createWebCredentialAuthAdapter } from '../../packages/auth/src';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';

const postgresSuite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
const NOW = '2026-09-20T08:00:00.000Z';

postgresSuite.sequential('Gate 13 Web credentials on isolated PostgreSQL', () => {
  let db: Gate6Database;

  beforeAll(async () => {
    db = await openGate6Database();
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  it('applies accepted 0014 plus the F2 lifecycle schema and reports exact compatibility', async () => {
    const migrations = await db.sql`
      select created_at as "createdAt"
      from drizzle.__drizzle_migrations
      order by created_at
    `;
    expect(migrations).toHaveLength(18);
    expect(migrations.map((row) => Number(row.createdAt))).toContain(1789874359958);
    expect(migrations.map((row) => Number(row.createdAt))).toContain(1789910577185);
    expect(migrations.map((row) => Number(row.createdAt))).toContain(1789953108335);
    expect(Number(migrations.at(-1)?.createdAt)).toBe(1790899200000);
    await expect(db.cloud.schemaCompatibility()).resolves.toMatchObject({
      compatible: true,
      requiredMigrationTag: '0017_gate14a_admin_governance',
      requiredMigrationTimestamp: 1790899200000,
      currentMigrationTimestamp: 1790899200000,
      appliedMigrationCount: 18,
    });
  });

  it('persists only verifiers, revokes every session on recovery, and deletes through the shared lifecycle', async () => {
    const tokenCodec = createOpaqueTokenCodec({
      keys: [{ version: 'gate13-auth-v1', secret: 'gate13-auth-token-secret-material-32-bytes' }],
      activeKeyVersion: 'gate13-auth-v1',
    });
    const provider = createWebCredentialAuthAdapter({
      unitOfWork: db.cloud.unitOfWork,
      tokenCodec,
      credentialPepper: Buffer.from('gate13-postgres-pepper-material-32-bytes'),
      now: () => NOW,
      sessionExpiresAt: () => '2026-10-20T08:00:00.000Z',
      nextId: (kind) => `${kind}-gate13-${randomUUID()}`,
    });
    const registration = await provider.register({
      displayName: 'PostgreSQL 旅人',
      loginName: 'gate13.postgres',
      password: 'Postgres-Pass-13',
    });
    const secondSession = await provider.login({
      loginName: 'gate13.postgres',
      password: 'Postgres-Pass-13',
    });

    const rows = await db.sql`
      select
        login_name_normalized as "loginName",
        password_hash as "passwordHash",
        password_salt as "passwordSalt",
        recovery_hash as "recoveryHash",
        recovery_salt as "recoverySalt"
      from web_credentials
      where login_name_normalized = 'gate13.postgres'
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.passwordHash).not.toContain('Postgres-Pass-13');
    expect(rows[0]?.recoveryHash).not.toContain(registration.recoveryKey);
    expect(rows[0]?.passwordSalt).not.toBe(rows[0]?.recoverySalt);

    const recovery = await provider.recover({
      loginName: 'gate13.postgres',
      recoveryKey: registration.recoveryKey,
      newPassword: 'Postgres-New-Pass-13',
    });
    expect(recovery.recoveryKey).not.toBe(registration.recoveryKey);
    await expect(provider.resolve(registration.rawSessionToken)).resolves.toBeNull();
    await expect(provider.resolve(secondSession.rawSessionToken)).resolves.toBeNull();
    await expect(
      provider.login({ loginName: 'gate13.postgres', password: 'Postgres-Pass-13' }),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });

    const current = await provider.login({
      loginName: 'gate13.postgres',
      password: 'Postgres-New-Pass-13',
    });
    const lifecycle = createAccountLifecycleService({
      persistence: db.cloud.accountLifecycle,
      authority: provider,
      now: () => NOW,
    });
    await expect(
      lifecycle.requestDeletion({
        rawSessionToken: current.rawSessionToken,
        idempotencyKey: 'gate13-postgres-delete-0001',
      }),
    ).resolves.toMatchObject({ state: 'ACCOUNT_DELETED', outcome: 'deleted' });
    await expect(provider.resolve(current.rawSessionToken)).resolves.toBeNull();
    const remaining = await db.sql`
      select count(*)::integer as count
      from web_credentials
      where login_name_normalized = 'gate13.postgres'
    `;
    expect(remaining[0]?.count).toBe(0);
  }, 30_000);
});

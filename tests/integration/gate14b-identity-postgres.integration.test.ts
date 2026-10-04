import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPostgresStudioPersistence } from '../../packages/database/src';
import { StudioAuthService } from '../../packages/application/src/studio-auth-service';
import { StudioAdminGovernanceService } from '../../packages/application/src/studio-admin-governance-service';

const rootUrl = process.env.TEST_DATABASE_URL;
const suite = rootUrl ? describe : describe.skip;
suite.sequential('Gate14B disposable PostgreSQL identity transactions', () => {
  const name = `answer_mystery_gate14b_test_${randomUUID().replaceAll('-', '')}`;
  const keys = generateKeyPairSync('ed25519');
  const nonce = randomBytes(32).toString('base64url');
  const trust = {
    issuer: 'https://isolated-identity.answer.cn',
    audience: 'https://isolated-studio.answer.cn',
    keyId: 'local-v1',
    publicKey: keys.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    bootstrapSubject: 'first-owner',
  };
  let root: ReturnType<typeof postgres>;
  let database: ReturnType<typeof postgres>;
  let persistence: ReturnType<typeof createPostgresStudioPersistence>;
  let auth: StudioAuthService;
  let ownerToken: string;
  let created = false;
  function ticket(sub = 'first-owner', purpose = 'login') {
    const seconds = Math.floor(Date.now() / 1000);
    const header = Buffer.from(
      JSON.stringify({ alg: 'EdDSA', typ: `studio-${purpose}+jwt`, kid: trust.keyId }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: trust.issuer,
        aud: trust.audience,
        sub,
        nonce,
        jti: randomUUID(),
        iat: seconds,
        exp: seconds + 120,
      }),
    ).toString('base64url');
    return `${header}.${payload}.${sign(null, Buffer.from(`${header}.${payload}`), keys.privateKey).toString('base64url')}`;
  }
  beforeAll(async () => {
    const url = new URL(rootUrl!);
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !url.pathname.includes('answer_mystery') ||
      !url.pathname.includes('test')
    )
      throw new Error('Only a loopback answer_mystery test root is admitted');
    root = postgres(url.toString(), { max: 1 });
    await root.unsafe(`CREATE DATABASE "${name}"`);
    created = true;
    url.pathname = '/' + name;
    database = postgres(url.toString(), { max: 1 });
    await migrate(drizzle(database), {
      migrationsFolder: fileURLToPath(new URL('../../packages/database/drizzle', import.meta.url)),
    });
    persistence = createPostgresStudioPersistence({
      databaseUrl: url.toString(),
      maximumConnections: 4,
    });
    auth = new StudioAuthService({
      persistence,
      environment: 'test',
      mockAdminEnabled: false,
      identity: trust,
      ownerBootstrapEnabled: true,
    });
  }, 30000);
  afterAll(async () => {
    await persistence?.close();
    await database?.end();
    if (root) {
      try {
        if (created) await root.unsafe(`DROP DATABASE "${name}"`);
      } finally {
        await root.end();
      }
    }
  });
  it('serializes concurrent first-owner bootstrap and durable replay receipts', async () => {
    const assertion = ticket('first-owner', 'bootstrap');
    const results = await Promise.allSettled([
      auth.createOwnerBootstrap(assertion, nonce),
      auth.createOwnerBootstrap(assertion, nonce),
    ]);
    const accepted = results.filter((result) => result.status === 'fulfilled');
    expect(accepted).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const loginAssertion = ticket();
    ownerToken = (await auth.createIdentitySession(loginAssertion, nonce)).token;
    expect(await persistence.listAdmins()).toHaveLength(1);
    const rows = await persistence.listAudit(undefined, 50);
    expect(rows.map((row) => row.action).sort()).toEqual([
      'ADMIN_BOOTSTRAP',
      'ADMIN_BOOTSTRAP',
      'ADMIN_LOGIN',
      'CREATE_ADMIN',
    ]);
    expect(rows.every((row) => !!row.requestId)).toBe(true);
    expect(await persistence.hasCompletedOwnerBootstrap()).toBe(true);
    expect(
      (await database`select count(*)::int as count from studio_admin_sessions`)[0].count,
    ).toBe(2);
    const fresh = new StudioAuthService({
      persistence,
      environment: 'test',
      mockAdminEnabled: false,
      identity: trust,
      ownerBootstrapEnabled: true,
    });
    await expect(fresh.createOwnerBootstrap(assertion, nonce)).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
    await expect(fresh.createIdentitySession(loginAssertion, nonce)).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
  });
  it('uses all six persisted roles, applies role changes and revokes disabled identities', async () => {
    const owner = await auth.authenticate(ownerToken);
    const governance = new StudioAdminGovernanceService(persistence);
    for (const role of ['admin', 'editor', 'finance', 'support', 'analyst'] as const) {
      const admin = await governance.execute(owner, {
        action: 'create',
        displayName: `隔离${role}岗位`,
        role,
        reason: '创建隔离角色回归账号',
      });
      const session = await auth.createIdentitySession(ticket(admin.id), nonce);
      expect((await auth.authenticate(session.token)).role).toBe(role);
      if (role === 'editor') {
        await governance.execute(owner, {
          action: 'assignRole',
          adminId: admin.id,
          role: 'analyst',
          reason: '调整为只读数据岗位',
        });
        expect((await auth.authenticate(session.token)).role).toBe('analyst');
        await governance.execute(owner, {
          action: 'disable',
          adminId: admin.id,
          reason: '停止临时测试管理员',
        });
        await expect(auth.authenticate(session.token)).rejects.toMatchObject({
          code: 'AUTH_REQUIRED',
        });
        await expect(auth.createIdentitySession(ticket(admin.id), nonce)).rejects.toMatchObject({
          code: 'AUTH_REQUIRED',
        });
      } else {
        await auth.revokeSession(session.token);
        await expect(auth.authenticate(session.token)).rejects.toMatchObject({
          code: 'AUTH_REQUIRED',
        });
      }
    }
  });
  it('rolls back both session inserts when the real audit transaction fails', async () => {
    const before = (await database`select count(*)::int as count from studio_admin_sessions`)[0]
      .count;
    await database`create function gate14b_reject_login() returns trigger language plpgsql as $$ begin if NEW.action = 'ADMIN_LOGIN' then raise exception 'isolated audit failure'; end if; return NEW; end $$`;
    await database`create trigger gate14b_reject_login before insert on studio_audit_logs for each row execute function gate14b_reject_login()`;
    try {
      await expect(auth.createIdentitySession(ticket(), nonce)).rejects.toThrow();
      expect(
        (await database`select count(*)::int as count from studio_admin_sessions`)[0].count,
      ).toBe(before);
    } finally {
      await database`drop trigger gate14b_reject_login on studio_audit_logs`;
      await database`drop function gate14b_reject_login()`;
    }
  });
  it('denies production admission to the disposable superuser/test database', async () => {
    await expect(persistence.assertProductionAdmission()).rejects.toThrow();
  });
});

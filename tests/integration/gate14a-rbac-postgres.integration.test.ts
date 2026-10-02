import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createPostgresStudioPersistence } from '../../packages/database/src';
import { StudioAuthService } from '../../packages/application/src/studio-auth-service';
import { StudioAdminGovernanceService } from '../../packages/application/src/studio-admin-governance-service';
import type { StudioActor, StudioPersistence } from '../../packages/domain/src/studio-authoring';

// Deliberately no DATABASE_URL fallback. Only an explicitly configured loopback test root.
const rootUrl = process.env.TEST_DATABASE_URL;
const suite = rootUrl ? describe : describe.skip;
suite.sequential('Gate14A PostgreSQL governance transactions', () => {
  const name = `answer_mystery_gate14a_test_${randomUUID().replaceAll('-', '')}`;
  let root: ReturnType<typeof postgres>;
  let persistence: StudioPersistence;
  let actor: StudioActor;
  let auth: StudioAuthService;
  let governance: StudioAdminGovernanceService;
  let created = false;
  beforeAll(async () => {
    const url = new URL(rootUrl!);
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !url.pathname.toLowerCase().includes('answer_mystery') ||
      !url.pathname.toLowerCase().includes('test')
    )
      throw new Error('Gate14A requires a loopback answer_mystery test root');
    root = postgres(url.toString(), { max: 1 });
    await root.unsafe(`CREATE DATABASE "${name}"`);
    created = true;
    url.pathname = '/' + name;
    const connection = postgres(url.toString(), { max: 1 });
    try {
      await migrate(drizzle(connection), {
        migrationsFolder: fileURLToPath(
          new URL('../../packages/database/drizzle', import.meta.url),
        ),
      });
    } finally {
      await connection.end();
    }
    persistence = createPostgresStudioPersistence({
      databaseUrl: url.toString(),
      maximumConnections: 2,
    });
    auth = new StudioAuthService({ persistence, environment: 'test', mockAdminEnabled: true });
    actor = (await auth.createDevelopmentSession()).actor;
    governance = new StudioAdminGovernanceService(persistence);
  }, 30000);
  afterAll(async () => {
    await persistence?.close();
    if (root) {
      try {
        if (created) await root.unsafe(`DROP DATABASE "${name}"`);
      } finally {
        await root.end();
      }
    }
  });
  it('persists role assignment, sanitized audit fields and request correlation', async () => {
    const editor = await governance.execute(actor, {
      action: 'create',
      displayName: '本地测试编辑',
      role: 'editor',
      reason: '创建本地测试编辑岗位',
    });
    await governance.execute(
      { ...actor, requestId: 'gate14a-local-request' },
      {
        action: 'assignRole',
        adminId: editor.id,
        role: 'analyst',
        reason: '岗位转为只读分析 password=do-not-store',
      },
    );
    const rows = await persistence.listAudit(undefined, 50);
    const audit = rows.find((row) => row.action === 'ASSIGN_ADMIN_ROLE')!;
    expect(audit).toMatchObject({
      actorAdminId: actor.id,
      roleSnapshot: 'owner',
      requestId: 'gate14a-local-request',
      resourceType: 'ADMIN',
      resourceId: editor.id,
    });
    expect(audit.oldValue).toMatchObject({ role: 'editor' });
    expect(audit.newValue).toMatchObject({ role: 'analyst' });
    expect(JSON.stringify(audit)).not.toContain('do-not-store');
  });
  it('revokes persisted sessions when disabling an administrator', async () => {
    const editor = await governance.execute(actor, {
      action: 'create',
      displayName: '临时测试编辑',
      role: 'editor',
      reason: '创建临时权限验证账号',
    });
    const now = new Date();
    await persistence.createAdminSession({
      id: randomUUID(),
      adminUserId: editor.id,
      tokenHash: createHash('sha256').update('local-editor-session').digest('hex'),
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 60000).toISOString(),
      revokedAt: null,
    });
    expect((await auth.authenticate('local-editor-session')).role).toBe('editor');
    await governance.execute(actor, {
      action: 'disable',
      adminId: editor.id,
      reason: '验证停用后会话立即失效',
    });
    await expect(auth.authenticate('local-editor-session')).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
  });
  it('rolls back the actual database mutation if appendAudit fails', async () => {
    const editor = await governance.execute(actor, {
      action: 'create',
      displayName: '回滚验证编辑',
      role: 'editor',
      reason: '创建事务原子性验证账号',
    });
    const failed = new StudioAdminGovernanceService({
      ...persistence,
      unitOfWork: {
        run: (work) =>
          persistence.unitOfWork.run((tx) =>
            work({
              ...tx,
              appendAudit: async () => {
                throw new Error('injected audit failure');
              },
            }),
          ),
      },
    });
    await expect(
      failed.execute(actor, {
        action: 'disable',
        adminId: editor.id,
        reason: '验证审计失败必须回滚',
      }),
    ).rejects.toThrow('injected audit failure');
    expect((await persistence.findAdminById(editor.id))?.status).toBe('active');
  });
});

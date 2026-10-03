import { randomUUID, createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdtemp, readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import {
  PostgresStudioOperations,
  createPostgresStudioPersistence,
  createPostgresCloudIdentityPersistence,
  allocateBusinessNumber,
  createPostgresGrowthPersistence,
} from '../../packages/database/src';
import { AccessResolver } from '../../packages/application/src/access-resolver';
import { StudioAuthService } from '../../packages/application/src/studio-auth-service';
import {
  legacyPermissions,
  type StudioActor,
  type StudioRole,
  type OperationsCommand,
  type OperationsState,
} from '../../packages/domain/src/studio-authoring';
import { readMigrationStatus } from '../../packages/database/scripts/migration-support.mjs';
import { responseKeys, forbiddenSupportKeys } from '../fixtures/gate14a-sensitive-user';

const rootUrl = process.env.TEST_DATABASE_URL;
const folder = resolve('packages/database/drizzle');
const actor = (role: StudioRole, id: string = role): StudioActor => ({
  id: 'phase1c:' + id,
  role,
  displayName: role,
  permissions: legacyPermissions(role),
});
const owner = actor('owner'),
  finance = actor('finance'),
  lead = actor('support_lead'),
  a = actor('support', 'a'),
  b = actor('support', 'b'),
  analyst = actor('analyst'),
  editor = actor('editor'),
  admin = actor('admin');
const tier = {
  id: '',
  name: '隔离会员测试',
  enabled: true,
  sortOrder: 1,
  revision: 0,
  priceCents: 7900,
  days: 30,
  rights: '必要客服权益',
  discountBps: 1000,
  pointsMultiplierBps: 15000,
  testAccessIds: ['isolated-test'],
  contentAccessIds: ['isolated-report'],
};
describe.sequential('Gate14B Phase1C disposable PostgreSQL16 migration and operations', () => {
  let root: Sql,
    db: Sql,
    url: string,
    ops: PostgresStudioOperations,
    ops2: PostgresStudioOperations,
    temp: string,
    oldFolder: string;
  const databases: string[] = [];
  let preserved: unknown,
    sessionToken: string,
    auth: StudioAuthService,
    sessionPersistence: ReturnType<typeof createPostgresStudioPersistence>;
  let membershipTierId = '',
    conversationId = '',
    refundId = '';
  const name =
    'answer_mystery_gate14b_phase1c_test_' + randomUUID().replaceAll('-', '').slice(0, 16);
  const userId = 'phase1c-user';
  const command = (
    who: StudioActor,
    value: Omit<OperationsCommand, 'requestId' | 'expectedRevision'> & {
      expectedRevision?: number;
      requestId?: string;
    },
  ) =>
    ops.execute(who, {
      requestId: randomUUID(),
      expectedRevision: 0,
      confirmed: true,
      text: '隔离测试有依据的操作',
      ...value,
    });
  const numberOf = (state: OperationsState, id = userId) =>
    state.users.find((u) => u.id === id)!.number;
  async function newDatabase(label: string) {
    const name =
      'answer_mystery_gate14b_phase1c_test_' +
      label +
      '_' +
      randomUUID().replaceAll('-', '').slice(0, 12);
    if (!/^answer_mystery_gate14b_phase1c_test_[a-z0-9_]+$/.test(name))
      throw Error('Scratch database name rejected');
    await root.unsafe('CREATE DATABASE "' + name + '"');
    databases.push(name);
    const u = new URL(rootUrl!);
    u.pathname = '/' + name;
    return u.toString();
  }
  async function oldData() {
    return {
      users: await db`select * from users order by id`,
      admins: await db`select * from studio_admin_users where id<>${lead.id} order by id`,
      sessions: await db`select * from studio_admin_sessions order by id`,
      audit: await db`select * from studio_audit_logs order by id`,
      orders: await db`select * from orders order by id`,
      payments: await db`select * from payment_attempts order by id`,
    };
  }
  beforeAll(async () => {
    if (process.env.GATE14B_PHASE1C_DISPOSABLE_TEST !== 'YES' || !rootUrl)
      throw Error('Explicit Phase1C disposable test admission required');
    const source = new URL(rootUrl);
    if (source.hostname !== '127.0.0.1' || source.pathname !== '/answer_mystery_gate14b_test')
      throw Error('Only the named loopback disposable root is admitted');
    root = postgres(rootUrl, { max: 1 });
    const version = await root`show server_version`;
    expect(String(version[0].server_version)).toMatch(/^16\./);
    await root.unsafe('CREATE DATABASE "' + name + '"');
    databases.push(name);
    source.pathname = '/' + name;
    url = source.toString();
    db = postgres(url, { max: 6 });
    temp = await mkdtemp(join(tmpdir(), 'gate14b-phase1c-'));
    oldFolder = join(temp, '0017');
    await mkdir(join(oldFolder, 'meta'), { recursive: true });
    const journal = JSON.parse(await readFile(join(folder, 'meta/_journal.json'), 'utf8'));
    const oldJournal = { ...journal, entries: journal.entries.slice(0, 18) };
    await writeFile(join(oldFolder, 'meta/_journal.json'), JSON.stringify(oldJournal));
    for (const entry of oldJournal.entries)
      await copyFile(join(folder, entry.tag + '.sql'), join(oldFolder, entry.tag + '.sql'));
    const migrationClient = postgres(url, { max: 1, onnotice: () => {} });
    try {
      await migrate(drizzle(migrationClient), { migrationsFolder: oldFolder });
    } finally {
      await migrationClient.end();
    }
    expect((await db`select * from drizzle.__drizzle_migrations`).length).toBe(18);
    for (const who of [owner, finance, a, b, analyst, editor, admin])
      await db`insert into studio_admin_users(id,display_name,role,status,created_at,updated_at) values(${who.id},${who.displayName},${who.role},'active',now(),now())`;
    await db`insert into users(id,status,created_at) values(${userId},'active',now()),('phase1c-other-user','active',now())`;
    await db`insert into auth_identities(id,user_id,provider,provider_subject,verified_at,created_at) values('phase1c-identity',${userId},'mock','phase1c-nonempty-private-subject',now(),now())`;
    await db`insert into local_mock_credentials(id,auth_identity_id,login_name_normalized,display_name,password_hash,password_salt,password_hash_algorithm,created_at) values('phase1c-credential','phase1c-identity','13800009021','隔离敏感用户',${'h'.repeat(96)},${'s'.repeat(48)},'scrypt-v1',now())`;
    const product = {
      id: 'phase1c-product',
      type: 'MEMBERSHIP',
      title: 'TEST ONLY 本地模拟订单',
      description: '仅 disposable 测试',
      priceCents: 7900,
      currency: 'CNY',
      status: 'ACTIVE',
      entitlements: [{ type: 'MEMBERSHIP', resourceId: 'legacy-test', durationDays: 30 }],
      availability: 'PAID',
      energyCost: null,
      membershipIncluded: false,
      localTestOnly: true,
      revision: 1,
    };
    await db`insert into products(id,type,title,description,price_cents,currency,status,entitlements,availability,energy_cost,membership_included,local_test_only,revision,created_at,updated_at) values(${product.id},'MEMBERSHIP',${product.title},${product.description},7900,'CNY','ACTIVE',${db.json(product.entitlements)},'PAID',null,false,true,1,now(),now())`;
    await db`insert into orders(id,buyer_id,product_id,request_id,fingerprint,product_snapshot,amount_cents,currency,status,created_at,expires_at) values('phase1c-order',${userId},${product.id},'phase1c-order-request','nonempty-test-fingerprint',${db.json(product)},7900,'CNY','CREATED',now(),now()+interval '1 day')`;
    await db`insert into payment_attempts(id,order_id,provider,provider_transaction_id,status,created_at) values('phase1c-payment','phase1c-order','mock','phase1c-transaction','PENDING',now())`;
    await db`update orders set status='PENDING_PAYMENT' where id='phase1c-order'`;
    await db`update orders set status='PAID',paid_at=now() where id='phase1c-order'`;
    await db`update payment_attempts set status='COMPLETED',completed_at=now() where id='phase1c-payment'`;
    sessionPersistence = createPostgresStudioPersistence({
      databaseUrl: url,
      maximumConnections: 2,
    });
    auth = new StudioAuthService({
      persistence: sessionPersistence,
      environment: 'test',
      mockAdminEnabled: true,
    });
    sessionToken = (await auth.createDevelopmentSession()).token;
    preserved = JSON.parse(JSON.stringify(await oldData()));
    ops = new PostgresStudioOperations({ databaseUrl: url, maximumConnections: 4 });
    ops2 = new PostgresStudioOperations({ databaseUrl: url, maximumConnections: 3 });
  }, 40000);
  afterAll(async () => {
    await Promise.all([
      ops?.close(),
      ops2?.close(),
      sessionPersistence?.close(),
      db?.end({ timeout: 5 }),
    ]);
    if (root) {
      for (const scratch of databases) {
        if (!scratch.startsWith('answer_mystery_gate14b_phase1c_test_'))
          throw Error('Scratch cleanup boundary rejected');
        await root.unsafe('DROP DATABASE "' + scratch + '"');
      }
      await root.end();
    }
    if (temp && resolve(temp).startsWith(resolve(tmpdir())))
      await rm(temp, { recursive: true, force: true });
  }, 30000);
  it('fails closed on pure0017 then applies the sole0018 through the actual migration runner, preserving old data and session', async () => {
    await expect(ops.health()).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const output = execFileSync(
      process.execPath,
      [resolve('packages/database/scripts/migrate.mjs')],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL: url,
          TEST_DATABASE_URL: url,
          ANSWER_MYSTERY_ENV: 'LOCAL_TEST',
        },
        encoding: 'utf8',
      },
    );
    expect(output).toContain('MIGRATIONS_APPLIED');
    expect(JSON.parse(JSON.stringify(await oldData()))).toEqual(preserved);
    const status = await readMigrationStatus(db);
    expect(status).toMatchObject({
      compatible: true,
      appliedMigrationCount: 19,
      pendingMigrations: [],
      hashMismatches: [],
    });
    expect((await auth.authenticate(sessionToken)).role).toBe('owner');
    expect(await ops.health()).toMatchObject({
      ready: true,
      schema: '0018_gate14b_studio_operations_v2',
      paymentChannelExecutionEnabled: false,
    });
    await db`insert into studio_admin_users(id,display_name,role,status,created_at,updated_at) values(${lead.id},${lead.displayName},'support_lead','active',now(),now())`;
    const journal = JSON.parse(await readFile(join(folder, 'meta/_journal.json'), 'utf8'));
    expect(journal.entries.filter((e: { idx: number }) => e.idx > 17)).toHaveLength(1);
  });
  it('reruns the runner without changing journal or historical data and reconnects a fresh application', async () => {
    const before = await db`select * from drizzle.__drizzle_migrations order by id`;
    execFileSync(process.execPath, [resolve('packages/database/scripts/migrate.mjs')], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: url,
        TEST_DATABASE_URL: url,
        ANSWER_MYSTERY_ENV: 'LOCAL_TEST',
      },
      encoding: 'utf8',
    });
    expect(await db`select * from drizzle.__drizzle_migrations order by id`).toEqual(before);
    expect(JSON.parse(JSON.stringify(await oldData()))).toEqual(preserved);
    const fresh = new PostgresStudioOperations({ databaseUrl: url });
    try {
      expect((await fresh.health()).ready).toBe(true);
      expect(await fresh.snapshot(owner)).toMatchObject({ actorRole: 'owner' });
    } finally {
      await fresh.close();
    }
  });
  it('backfills old users idempotently, allocates new canonical users concurrently and remains stable across binding changes', async () => {
    expect((await ops.backfillBusinessNumbers('phase1c-first')).length).toBe(2);
    expect(await ops.backfillBusinessNumbers('phase1c-rerun')).toEqual([]);
    const before = numberOf(await ops.snapshot(owner));
    const cloud = createPostgresCloudIdentityPersistence({
      databaseUrl: url,
      maximumConnections: 6,
    });
    try {
      await Promise.all(
        Array.from({ length: 16 }, (_, i) =>
          cloud.unitOfWork.run((tx) =>
            tx.users.create({
              id: 'phase1c-new-' + i,
              status: 'active',
              createdAt: new Date().toISOString(),
            }),
          ),
        ),
      );
    } finally {
      await cloud.close();
    }
    const rows = await db`select number from business_user_numbers`;
    expect(rows).toHaveLength(18);
    expect(new Set(rows.map((r) => r.number)).size).toBe(18);
    for (const r of rows) expect(r.number).toMatch(/^[1-9][0-9]{9}$/);
    await db`update auth_identities set disabled_at=now() where id='phase1c-identity'`;
    await db`insert into auth_identities(id,user_id,provider,provider_subject,verified_at,created_at) values('phase1c-rebound',${userId},'phone','13900009021',now(),now())`;
    expect(numberOf(await ops.snapshot(owner))).toBe(before);
    await expect(
      db`update business_user_numbers set number='9999999999' where user_id=${userId}`,
    ).rejects.toMatchObject({ code: '55000' });
  });
  it('exercises actual unique-conflict retries concurrently and rolls back bounded allocation exhaustion', async () => {
    for (const id of ['collision-a', 'collision-b', 'collision-exhausted'])
      await db`insert into users(id,status,created_at) values(${id},'active',now())`;
    let retries = 0;
    const results = await Promise.all(
      ['collision-a', 'collision-b'].map((id, index) =>
        db.begin(async (tx) => {
          await tx`select id from users where id=${id} for update`;
          let calls = 0;
          return allocateBusinessNumber(
            {
              read: async () => {
                const [r] = await tx`select number from business_user_numbers where user_id=${id}`;
                return r?.number;
              },
              tryInsert: async (n) => {
                retries++;
                const [r] =
                  await tx`insert into business_user_numbers(user_id,number,issued_at,source,request_id) values(${id},${n},now(),'BACKFILL',${id}) on conflict do nothing returning number`;
                return r?.number;
              },
            },
            () => (++calls === 1 ? '7777777777' : String(7888888888 + index)),
          );
        }),
      ),
    );
    expect(new Set(results).size).toBe(2);
    expect(retries).toBe(3);
    await expect(
      db.begin(async (tx) => {
        await tx`update users set status='disabled' where id='collision-exhausted'`;
        await allocateBusinessNumber(
          {
            read: async () => undefined,
            tryInsert: async (n) => {
              const [r] =
                await tx`insert into business_user_numbers(user_id,number,issued_at,source,request_id) values('collision-exhausted',${n},now(),'BACKFILL','bounded') on conflict do nothing returning number`;
              return r?.number;
            },
          },
          () => '7777777777',
        );
      }),
    ).rejects.toThrow('ALLOCATION_EXHAUSTED');
    expect((await db`select status from users where id='collision-exhausted'`)[0].status).toBe(
      'active',
    );
    expect(
      await db`select * from business_user_numbers where user_id='collision-exhausted'`,
    ).toHaveLength(0);
  });
  it('atomically persists structured tiers, canonical Product/Offer, idempotent audit, grant/renew/upgrade/downgrade/history', async () => {
    const request = {
      action: 'saveTier' as const,
      requestId: randomUUID(),
      expectedRevision: 0,
      confirmed: true,
      text: '规则初始化审核',
      tier,
    };
    const first = await ops.execute(owner, request);
    membershipTierId = first.tiers[0].id;
    expect((await ops.execute(owner, request)).tiers).toHaveLength(1);
    await expect(
      ops.execute(owner, { ...request, tier: { ...tier, name: '不同规则' } }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    const saved = first.tiers[0];
    expect(saved).toMatchObject({
      discountBps: 1000,
      pointsMultiplierBps: 15000,
      testAccessIds: ['isolated-test'],
      contentAccessIds: ['isolated-report'],
    });
    expect(
      (await db`select * from membership_plans where tier_id=${membershipTierId}`)[0].offer_id,
    ).toBeTruthy();
    await command(admin, {
      action: 'adjustMember',
      id: userId,
      target: membershipTierId,
      membershipKind: 'GRANT',
    });
    let state = await ops.snapshot(owner);
    let membership = state.memberships.find((m) => m.userId === userId)!;
    const expiry = membership.expiresAt;
    expect(
      (await db`select * from entitlements where owner_id=${userId} and revoked_at is null`).length,
    ).toBe(3);
    await command(owner, {
      action: 'adjustMember',
      id: userId,
      target: membershipTierId,
      membershipKind: 'RENEW',
      expectedRevision: membership.revision,
    });
    state = await ops.snapshot(owner);
    membership = state.memberships.find((m) => m.userId === userId)!;
    expect(membership.expiresAt > expiry).toBe(true);
    const upgraded = await command(owner, {
      action: 'saveTier',
      tier: { ...tier, name: '高级会员', sortOrder: 2 },
    });
    const high = upgraded.tiers.find((t) => t.sortOrder === 2)!;
    await command(owner, {
      action: 'adjustMember',
      id: userId,
      target: high.id,
      membershipKind: 'UPGRADE',
      expectedRevision: membership.revision,
    });
    membership = (await ops.snapshot(owner)).memberships.find((m) => m.userId === userId)!;
    await command(owner, {
      action: 'adjustMember',
      id: userId,
      target: membershipTierId,
      membershipKind: 'DOWNGRADE',
      expectedRevision: membership.revision,
    });
    const events =
      await db`select * from membership_events where user_id=${userId} order by created_at`;
    expect(events.map((e) => e.kind)).toEqual(['GRANT', 'RENEW', 'UPGRADE', 'DOWNGRADE']);
    expect(events[0]).toMatchObject({
      actor_id: admin.id,
      role_snapshot: 'admin',
      reason: '隔离测试有依据的操作',
      before_state: null,
    });
    expect(events[1].before_state).toBeTruthy();
    expect(events[1].after_state).toBeTruthy();
    expect(await db`select * from system_notifications where user_id=${userId}`).toHaveLength(4);
    await expect(
      command(finance, { action: 'adjustMember', id: userId, target: membershipTierId }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await expect(command(analyst, { action: 'saveTier', tier })).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    await expect(
      db`update membership_events set reason='tamper' where user_id=${userId}`,
    ).rejects.toMatchObject({ code: '55000' });
  });
  it('persists alternate sale periods and enforces membership revision concurrency, validity and source-order ownership', async () => {
    let state = await command(owner, {
      action: 'savePlan',
      plan: {
        id: '',
        tierId: membershipTierId,
        priceCents: 19800,
        days: 90,
        enabled: true,
        startsAt: new Date(Date.now() - 60000).toISOString(),
        expiresAt: null,
      },
    });
    const plan = state.plans.find((p) => p.days === 90)!;
    expect(plan).toBeTruthy();
    const [row] =
      await db`select p.product_id,o.price_cents,x.entitlements from membership_plans p join offers o on o.id=p.offer_id join products x on x.id=p.product_id where p.id=${plan.id}`;
    expect(row.price_cents).toBe(19800);
    expect(row.entitlements.every((e: { durationDays: number }) => e.durationDays === 90)).toBe(
      true,
    );
    await command(owner, {
      action: 'adjustMember',
      id: 'phase1c-other-user',
      target: membershipTierId,
      planId: plan.id,
      membershipKind: 'GRANT',
    });
    state = await ops.snapshot(owner);
    const member = state.memberships.find((m) => m.userId === 'phase1c-other-user')!;
    expect(new Date(member.expiresAt).getTime() - new Date(member.startsAt).getTime()).toBe(
      90 * 86400000,
    );
    const common = {
      action: 'adjustMember' as const,
      id: 'phase1c-other-user',
      target: membershipTierId,
      planId: plan.id,
      membershipKind: 'ADJUST' as const,
      expectedRevision: member.revision,
      confirmed: true,
      text: '并发调整必须只有一条成功',
    };
    const races = await Promise.allSettled([
      ops.execute(owner, { ...common, requestId: randomUUID() }),
      ops2.execute(owner, { ...common, requestId: randomUUID() }),
    ]);
    expect(races.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(races.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { code: 'EDIT_CONFLICT' },
    });
    const current = (await ops.snapshot(owner)).memberships.find(
      (m) => m.userId === 'phase1c-other-user',
    )!;
    await expect(
      command(owner, {
        ...common,
        expectedRevision: current.revision,
        sourceOrderId: 'phase1c-order',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const future = await command(owner, {
      action: 'savePlan',
      plan: {
        id: '',
        tierId: membershipTierId,
        priceCents: 100,
        days: 7,
        enabled: true,
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        expiresAt: null,
      },
    });
    const futurePlan = future.plans.find((p) => p.days === 7)!;
    await expect(
      command(owner, { ...common, planId: futurePlan.id, expectedRevision: current.revision }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(
      command(owner, {
        action: 'savePlan',
        plan: {
          id: plan.id,
          tierId: plan.tierId,
          priceCents: 100,
          days: plan.days,
          enabled: plan.enabled,
          startsAt: plan.startsAt,
          expiresAt: plan.expiresAt,
        },
        expectedRevision: 0,
      }),
    ).rejects.toMatchObject({ code: 'EDIT_CONFLICT' });
  });
  it('uses the existing AccessResolver to deny another tier benefits and permits only explicitly granted resources', async () => {
    const state = await command(owner, {
      action: 'saveTier',
      tier: {
        ...tier,
        name: '独立高等级权益',
        sortOrder: 10,
        testAccessIds: ['high-tier-restricted-test'],
        contentAccessIds: [],
      },
    });
    const high = state.tiers.find((t) => t.sortOrder === 10)!;
    const growth = createPostgresGrowthPersistence({ databaseUrl: url, maximumConnections: 2 });
    try {
      const access = new AccessResolver(growth.unitOfWork, 'test');
      expect(
        await access.resolve({ kind: 'user', id: userId }, 'TEST_ACCESS', 'isolated-test'),
      ).toMatchObject({ allowed: true, reason: 'ENTITLEMENT' });
      expect(
        await access.resolve(
          { kind: 'user', id: userId },
          'TEST_ACCESS',
          'high-tier-restricted-test',
        ),
      ).toMatchObject({ allowed: false, reason: 'ENTITLEMENT_REQUIRED' });
      const [product] =
        await db`select p.availability,p.membership_included from products p join membership_tiers t on t.product_id=p.id where t.id=${high.id}`;
      expect(product).toEqual({ availability: 'PAID', membership_included: false });
    } finally {
      await growth.close();
    }
  });
  it('allows only canonical users to create idempotent support problems without user-to-user recipients', async () => {
    const input = {
      requestId: randomUUID(),
      subject: '用户创建正式客服问题',
      text: 'USER_ONLY_CONTEXT',
    };
    const both = await Promise.all([
      ops.userCreateConversation(userId, input),
      ops2.userCreateConversation(userId, input),
    ]);
    const created = both[0].conversations.find((c) => c.subject === input.subject)!;
    expect(created.status).toBe('NEW');
    expect(
      await db`select * from support_conversations where subject=${input.subject}`,
    ).toHaveLength(1);
    await expect(
      ops.userCreateConversation(userId, { ...input, text: '不同请求内容' }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    await expect(
      ops.userCreateConversation('missing-canonical-user', { ...input, requestId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(JSON.stringify(await ops.userInbox('phase1c-other-user'))).not.toContain(input.text);
    expect((await ops.userInbox(userId)).userToUserImEnabled).toBe(false);
    expect(
      (await ops.snapshot(a)).conversations.find((c) => c.id === created.id)?.messages,
    ).toEqual([]);
  });
  it('rolls back business changes if their required audit append fails', async () => {
    await db.unsafe(
      `CREATE FUNCTION phase1c_test_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.reason='FORCE_TEST_AUDIT_FAILURE' THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END $$`,
    );
    await db.unsafe(
      'CREATE TRIGGER phase1c_test_audit_failure BEFORE INSERT ON studio_audit_logs FOR EACH ROW EXECUTE FUNCTION phase1c_test_audit_failure()',
    );
    const before = (await ops.snapshot(owner)).tiers.length;
    const requestId = randomUUID();
    await expect(
      command(owner, {
        action: 'saveTier',
        requestId,
        text: 'FORCE_TEST_AUDIT_FAILURE',
        tier: { ...tier, name: '必须整体回滚' },
      }),
    ).rejects.toThrow('test audit failure');
    expect((await ops.snapshot(owner)).tiers.length).toBe(before);
    expect(await db`select * from products where title='必须整体回滚'`).toHaveLength(0);
    expect(
      await db`select * from studio_operation_receipts where request_id=${requestId}`,
    ).toHaveLength(0);
  });
  it('allows only one concurrent primary claim, requires transfer acceptance, revokes old agent writes, rejects takeover/closed writes', async () => {
    const state = await command(lead, {
      action: 'createConversation',
      id: userId,
      text: '正式数据库转交测试',
    });
    conversationId = state.conversations[0].id;
    const results = await Promise.allSettled([
      ops.execute(a, {
        action: 'claim',
        id: conversationId,
        requestId: randomUUID(),
        expectedRevision: 1,
      }),
      ops2.execute(b, {
        action: 'claim',
        id: conversationId,
        requestId: randomUUID(),
        expectedRevision: 1,
      }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      await db`select * from support_assignments where conversation_id=${conversationId} and ended_at is null`,
    ).toHaveLength(1);
    let c = (await ops.snapshot(lead)).conversations[0];
    const current = c.assignedTo === a.id ? a : b;
    const target = current.id === a.id ? b : a;
    await expect(
      command(target, {
        action: 'reassign',
        id: c.id,
        target: target.id,
        expectedRevision: c.revision,
      }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await command(current, {
      action: 'reply',
      id: c.id,
      text: '平台可见回复',
      expectedRevision: c.revision,
    });
    c = (await ops.snapshot(lead)).conversations[0];
    await command(current, {
      action: 'note',
      id: c.id,
      text: 'INTERNAL_ONLY sensitive case note',
      expectedRevision: c.revision,
    });
    c = (await ops.snapshot(lead)).conversations[0];
    await command(current, {
      action: 'transfer',
      id: c.id,
      target: target.id,
      expectedRevision: c.revision,
    });
    c = (await ops.snapshot(lead)).conversations[0];
    expect(c.assignedTo).toBe(current.id);
    expect(c.status).toBe('TRANSFER_PENDING');
    const accepted = await Promise.allSettled([
      ops.execute(target, {
        action: 'accept',
        id: c.id,
        requestId: randomUUID(),
        expectedRevision: c.revision,
      }),
      ops2.execute(target, {
        action: 'accept',
        id: c.id,
        requestId: randomUUID(),
        expectedRevision: c.revision,
      }),
    ]);
    expect(accepted.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    c = (await ops.snapshot(lead)).conversations[0];
    expect(c.assignedTo).toBe(target.id);
    await expect(
      command(current, {
        action: 'reply',
        id: c.id,
        text: '旧负责人禁止写',
        expectedRevision: c.revision,
      }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await command(lead, {
      action: 'reassign',
      id: c.id,
      target: lead.id,
      expectedRevision: c.revision,
    });
    c = (await ops.snapshot(lead)).conversations[0];
    expect(c.assignedTo).toBe(lead.id);
    const inbox = await ops.userInbox(userId);
    expect(JSON.stringify(inbox)).toContain('平台可见回复');
    expect(JSON.stringify(inbox)).not.toContain('INTERNAL_ONLY');
    expect(responseKeys(inbox)).not.toContain('authorAdminId');
    await expect(
      ops.userMessage('phase1c-other-user', {
        conversationId: c.id,
        requestId: randomUUID(),
        text: '跨用户越权',
        expectedRevision: c.revision,
      }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await ops.userMessage(userId, {
      conversationId: c.id,
      requestId: randomUUID(),
      text: '用户通过规范认证回复',
      expectedRevision: c.revision,
    });
    c = (await ops.snapshot(lead)).conversations[0];
    expect(c.status).toBe('WAITING_SUPPORT');
    const max = Math.max(...c.messages.map((m) => m.sequence ?? 0));
    await ops.userReceipt(userId, c.id, max);
    await ops.userReceipt(userId, c.id, 0);
    expect(
      Number(
        (await db`select last_read_sequence from support_receipts where conversation_id=${c.id}`)[0]
          .last_read_sequence,
      ),
    ).toBe(max);
    await expect(ops.userReceipt('phase1c-other-user', c.id, max)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    await command(lead, { action: 'close', id: c.id, expectedRevision: c.revision });
    c = (await ops.snapshot(lead)).conversations[0];
    expect(c.status).toBe('CLOSED');
    await expect(
      command(lead, {
        action: 'reply',
        id: c.id,
        text: '结束后不能回复',
        expectedRevision: c.revision,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(
      ops.userMessage(userId, {
        conversationId: c.id,
        requestId: randomUUID(),
        text: '结束后不能回复',
        expectedRevision: c.revision,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
  it('persists formal refunds with Owner approval and Finance execution-pending, forbids fake provider success and over-refund', async () => {
    const state = await command(finance, {
      action: 'requestRefund',
      id: 'phase1c-order',
      amountCents: 7900,
    });
    refundId = state.refunds[0].id;
    await expect(
      command(finance, { action: 'advanceRefund', id: refundId, expectedRevision: 1 }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await command(owner, { action: 'advanceRefund', id: refundId, expectedRevision: 1 });
    await command(finance, { action: 'advanceRefund', id: refundId, expectedRevision: 2 });
    const refund = (await ops.snapshot(owner)).refunds[0];
    expect(refund).toMatchObject({
      status: 'EXECUTION_PENDING',
      requesterId: finance.id,
      approverId: owner.id,
      executorId: finance.id,
      paymentId: 'phase1c-payment',
      amountCents: 7900,
    });
    await expect(
      command(finance, { action: 'advanceRefund', id: refundId, expectedRevision: 3 }),
    ).rejects.toMatchObject({ code: 'PAYMENT_CHANNEL_DISABLED' });
    await expect(
      command(finance, { action: 'requestRefund', id: 'phase1c-order', amountCents: 1 }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    for (const who of [a, lead, analyst])
      await expect(
        command(who, { action: 'requestRefund', id: 'phase1c-order' }),
      ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(await db`select * from refund_provider_results`).toHaveLength(0);
    expect((await db`select status from orders where id='phase1c-order'`)[0].status).toBe('PAID');
    await command(finance, { action: 'cancelRefund', id: refundId, expectedRevision: 3 });
    expect((await ops.snapshot(owner)).refunds[0].status).toBe('CANCELLED');
  });
  it('accepts provider outcomes only through an injected verified adapter and preserves pending/failed/completed history in isolated tests', async () => {
    let state = await command(finance, {
      action: 'requestRefund',
      id: 'phase1c-order',
      amountCents: 7900,
    });
    let r = state.refunds.find((r) => r.status === 'REQUESTED')!;
    await command(owner, { action: 'advanceRefund', id: r.id, expectedRevision: 1 });
    await command(finance, { action: 'advanceRefund', id: r.id, expectedRevision: 2 });
    const input = {
      refundId: r.id,
      provider: 'mock',
      providerRefundId: 'TEST_ONLY_VERIFIED_RESULT',
      outcome: 'PENDING' as const,
      amountCents: 7900,
      requestId: randomUUID(),
      verification: 'TEST_VERIFIER_ONLY',
    };
    await expect(ops.recordRefundProviderResult(input)).rejects.toMatchObject({
      code: 'PAYMENT_CHANNEL_DISABLED',
    });
    const trusted = new PostgresStudioOperations({
      databaseUrl: url,
      verifyRefundResult: async (value) => value.verification === 'TEST_VERIFIER_ONLY',
    });
    try {
      await expect(
        trusted.recordRefundProviderResult({ ...input, verification: 'unverified' }),
      ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
      await expect(
        trusted.recordRefundProviderResult({ ...input, amountCents: 1 }),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      await trusted.recordRefundProviderResult(input);
      await trusted.recordRefundProviderResult(input);
      expect((await db`select status from refund_requests where id=${r.id}`)[0].status).toBe(
        'PROVIDER_PENDING',
      );
      expect(await db`select * from refund_provider_results where refund_id=${r.id}`).toHaveLength(
        1,
      );
      await trusted.recordRefundProviderResult({
        ...input,
        outcome: 'FAILED',
        requestId: randomUUID(),
      });
      expect((await db`select status from refund_requests where id=${r.id}`)[0].status).toBe(
        'FAILED',
      );
      state = await command(finance, {
        action: 'requestRefund',
        id: 'phase1c-order',
        amountCents: 7900,
      });
      r = state.refunds.find((r) => r.status === 'REQUESTED')!;
      await command(owner, { action: 'advanceRefund', id: r.id, expectedRevision: 1 });
      await command(finance, { action: 'advanceRefund', id: r.id, expectedRevision: 2 });
      const completed = {
        ...input,
        refundId: r.id,
        providerRefundId: 'TEST_ONLY_COMPLETED_RESULT',
        outcome: 'COMPLETED' as const,
        requestId: randomUUID(),
      };
      await trusted.recordRefundProviderResult(completed);
      await trusted.recordRefundProviderResult(completed);
      expect((await db`select status from orders where id='phase1c-order'`)[0].status).toBe(
        'REFUNDED',
      );
      expect(
        (await db`select completed_at,status from refund_requests where id=${r.id}`)[0],
      ).toMatchObject({ status: 'COMPLETED' });
      expect(JSON.stringify(await db`select * from refund_provider_results`)).not.toContain(
        'TEST_VERIFIER_ONLY',
      );
      await expect(
        db`delete from refund_provider_results where refund_id=${r.id}`,
      ).rejects.toMatchObject({ code: '55000' });
    } finally {
      await trusted.close();
    }
  });
  it('keeps reconciliation unavailable even if metadata is enabled, stores no secret and enforces metadata revision/RBAC', async () => {
    await command(owner, {
      action: 'setChannel',
      id: 'wechat_pay',
      channel: { status: 'ENABLED', configurationPresent: true, merchantLabel: '非敏感标签' },
    });
    const state = await command(finance, {
      action: 'reconcile',
      id: 'phase1c-order',
      text: '内部订单待取得真实渠道账单',
    });
    expect(state.reconciliations[0].conclusion).toContain(
      'NOT_AVAILABLE_UNTIL_PAYMENT_CHANNEL_ENABLED',
    );
    const item = (await db`select * from reconciliation_items`)[0];
    expect(item).toMatchObject({
      result: 'CHANNEL_UNAVAILABLE',
      channel_amount_cents: null,
      fee_cents: null,
      difference_cents: null,
      channel_transaction_reference: null,
    });
    expect(responseKeys(state.paymentChannels)).not.toContain('secret');
    await expect(
      command(finance, {
        action: 'setChannel',
        id: 'wechat_pay',
        channel: { status: 'DISABLED', configurationPresent: false, merchantLabel: '' },
        expectedRevision: 1,
      }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await expect(
      command(owner, {
        action: 'setChannel',
        id: 'wechat_pay',
        channel: { status: 'DISABLED', configurationPresent: false, merchantLabel: '' },
      }),
    ).rejects.toMatchObject({ code: 'EDIT_CONFLICT' });
  });
  it('independently checks Support whitelist/search RBAC with real non-empty private orders, credentials, membership and notes', async () => {
    const number = numberOf(await ops.snapshot(owner));
    for (const who of [a, b, lead]) {
      const state = await ops.snapshot(who);
      expect(state.orders).toEqual([]);
      expect(state.refunds).toEqual([]);
      expect(state.tiers).toEqual([]);
      expect(state.memberships).toEqual([]);
      expect(state.adjustments).toEqual([]);
      expect(state.audit).toEqual([]);
      expect(state.reconciliations).toEqual([]);
      if (who.role === 'support') expect(state.supportMetrics).toBeNull();
      else expect(state.supportMetrics).not.toBeNull();
      for (const key of forbiddenSupportKeys) expect(responseKeys(state)).not.toContain(key);
      for (const u of state.users) expect(u.loginName).toBeNull();
      expect(await ops.search(who, 'phase1c-order')).toEqual([]);
      expect(await ops.search(who, refundId)).toEqual([]);
      expect((await ops.search(who, number))[0]).toMatchObject({ category: '用户', number });
    }
    expect((await ops.search(owner, 'phase1c-payment'))[0]).toMatchObject({ category: '支付' });
    expect((await ops.search(owner, refundId))[0]).toMatchObject({ category: '退款' });
    expect(await ops.search(finance, number)).toEqual([]);
    expect((await ops.search(finance, 'phase1c-order'))[0]).toMatchObject({ category: '订单' });
    expect(await ops.search(editor, number)).toEqual([]);
    await db`update studio_admin_users set status='disabled' where id=${a.id}`;
    await expect(ops.snapshot(a)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await db`update studio_admin_users set status='active',role='analyst' where id=${a.id}`;
    await expect(ops.snapshot(a)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await db`update studio_admin_users set role='support' where id=${a.id}`;
  });
  it('loads selected older users, orders and conversations beyond the dashboard limit without expanding role scope', async () => {
    const number = numberOf(await ops.snapshot(owner));
    await db`insert into users(id,status,created_at) select 'phase1c-page-user-'||n,'active',now()+interval '1 hour' from generate_series(1,210)n`;
    await db`insert into orders(id,buyer_id,product_id,request_id,fingerprint,product_snapshot,amount_cents,currency,status,created_at,expires_at) select 'phase1c-page-order-'||n,'phase1c-other-user',product_id,'phase1c-page-request-'||n,'isolated-pagination-fixture',product_snapshot,amount_cents,currency,'CREATED',now()+interval '1 hour',now()+interval '2 hours' from orders cross join generate_series(1,210)n where id='phase1c-order'`;
    await db`insert into support_conversations(id,user_id,subject,status,revision,created_at,updated_at) select 'phase1c-page-case-'||n,'phase1c-other-user','隔离列表边界核验','NEW',1,now()+interval '1 hour',now()+interval '1 hour' from generate_series(1,210)n`;
    const recent = await ops.snapshot(owner);
    expect(recent.users).toHaveLength(200);
    expect(recent.orders).toHaveLength(200);
    expect(recent.conversations).toHaveLength(200);
    expect(recent.users.some((u) => u.id === userId)).toBe(false);
    expect(recent.orders.some((o) => o.id === 'phase1c-order')).toBe(false);
    expect(recent.conversations.some((c) => c.id === conversationId)).toBe(false);
    const [total] = await db`select count(*)::integer as count from support_conversations`;
    expect(Object.values(recent.supportMetrics!).reduce((sum, count) => sum + count, 0)).toBe(
      total.count,
    );
    expect(recent.supportMetrics!.NEW).toBeGreaterThanOrEqual(210);
    expect((await ops.search(owner, number))[0]).toMatchObject({ number });
    const user = await ops.snapshot(owner, { userId });
    expect(user.users[0]).toMatchObject({ id: userId, number });
    expect(user.orders[0].id).toBe('phase1c-order');
    expect(user.memberships.some((m) => m.userId === userId)).toBe(true);
    expect(user.adjustments.some((m) => m.userId === userId)).toBe(true);
    expect(user.audit.some((event) => event.entityId === userId)).toBe(true);
    const order = await ops.snapshot(finance, { orderId: 'phase1c-order' });
    expect(order.orders[0]).toMatchObject({ id: 'phase1c-order', userHref: null });
    expect(order.users).toEqual([]);
    expect(order.refunds.some((r) => r.id === refundId)).toBe(true);
    const support = await ops.snapshot(a, { conversationId });
    expect(support.conversations[0].id).toBe(conversationId);
    expect(support.orders).toEqual([]);
    expect(support.memberships).toEqual([]);
    expect(support.supportMetrics).toBeNull();
    for (const key of forbiddenSupportKeys) expect(responseKeys(support)).not.toContain(key);
    await db`insert into support_conversations(id,user_id,subject,status,revision,created_at,updated_at) values('phase1c-page-private-case',${userId},'另一坐席专属问题','ASSIGNED',1,now(),now())`;
    await db`insert into support_assignments(id,conversation_id,admin_id,assigned_by,started_at,reason) values('phase1c-page-private-assignment','phase1c-page-private-case',${b.id},${lead.id},now(),'隔离权限范围核验')`;
    expect(
      (await ops.snapshot(a, { conversationId: 'phase1c-page-private-case' })).conversations.some(
        (c) => c.id === 'phase1c-page-private-case',
      ),
    ).toBe(false);
    expect(
      (await ops.snapshot(b, { conversationId: 'phase1c-page-private-case' })).conversations[0].id,
    ).toBe('phase1c-page-private-case');
    await expect(ops.snapshot(a, { orderId: 'phase1c-order' })).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    await expect(ops.snapshot(finance, { userId })).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    await expect(ops.snapshot(editor, { conversationId })).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
  }, 60000);
  it('rolls back a midway0018 failure and a terminated migration connection, then recovers by rerunning the real runner', async () => {
    const failedUrl = await newDatabase('recovery');
    const connection = postgres(failedUrl, { max: 1, onnotice: () => {} });
    try {
      await migrate(drizzle(connection), { migrationsFolder: oldFolder });
      const journal = await readFile(join(folder, 'meta/_journal.json'), 'utf8');
      const final = await readFile(join(folder, '0018_gate14b_studio_operations_v2.sql'), 'utf8');
      async function alteredFolder(label: string, injected: string) {
        const dest = join(temp, label);
        await mkdir(join(dest, 'meta'), { recursive: true });
        await writeFile(join(dest, 'meta/_journal.json'), journal);
        const j = JSON.parse(journal);
        for (const entry of j.entries.slice(0, 18))
          await copyFile(join(folder, entry.tag + '.sql'), join(dest, entry.tag + '.sql'));
        const pieces = final.split('--> statement-breakpoint');
        pieces.splice(5, 0, injected);
        await writeFile(
          join(dest, '0018_gate14b_studio_operations_v2.sql'),
          pieces.join('--> statement-breakpoint'),
        );
        return dest;
      }
      const failure = await alteredFolder('failure', 'select 1/0;');
      await expect(migrate(drizzle(connection), { migrationsFolder: failure })).rejects.toThrow();
      expect(
        (await connection`select to_regclass('business_user_numbers') as table`)[0].table,
      ).toBeNull();
      expect((await connection`select * from drizzle.__drizzle_migrations`).length).toBe(18);
      const interruption = await alteredFolder('interruption', 'select pg_sleep(30);');
      const require = createRequire(import.meta.url);
      const childFile = join(temp, 'interruption-runner.mjs');
      await writeFile(
        childFile,
        'import postgres from ' +
          JSON.stringify(pathToFileURL(require.resolve('postgres')).href) +
          ';\nimport { drizzle } from ' +
          JSON.stringify(pathToFileURL(require.resolve('drizzle-orm/postgres-js')).href) +
          ';\nimport { migrate } from ' +
          JSON.stringify(pathToFileURL(require.resolve('drizzle-orm/postgres-js/migrator')).href) +
          ';\nprocess.on("uncaughtException",()=>process.exit(23));const sql=postgres(process.env.TEST_DATABASE_URL,{max:1,onnotice:()=>{}});try{await migrate(drizzle(sql),{migrationsFolder:process.env.PHASE1C_INTERRUPTION_FOLDER});}catch{process.exitCode=23;}finally{await sql.end({timeout:2});}',
      );
      const child = spawn(process.execPath, [childFile], {
        env: {
          ...process.env,
          TEST_DATABASE_URL: failedUrl,
          DATABASE_URL: failedUrl,
          PHASE1C_INTERRUPTION_FOLDER: interruption,
        },
        stdio: 'ignore',
      });
      const completion = new Promise<number | null>((resolve, reject) => {
        child.once('exit', resolve);
        child.once('error', reject);
      });
      let pid: number | undefined;
      for (let i = 0; i < 100; i++) {
        const rows =
          await root`select pid from pg_stat_activity where datname=${new URL(failedUrl).pathname.slice(1)} and query like '%pg_sleep(30)%' and state='active'`;
        if (rows[0]) {
          pid = Number(rows[0].pid);
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      if (!pid) {
        child.kill();
        await completion;
        throw Error('Injected migration did not reach the interruption point');
      }
      await root`select pg_terminate_backend(${pid})`;
      expect(await completion).toBe(23);
      expect(
        (await connection`select to_regclass('business_user_numbers') as table`)[0].table,
      ).toBeNull();
      expect((await connection`select * from drizzle.__drizzle_migrations`).length).toBe(18);
      execFileSync(process.execPath, [resolve('packages/database/scripts/migrate.mjs')], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL: failedUrl,
          TEST_DATABASE_URL: failedUrl,
          ANSWER_MYSTERY_ENV: 'LOCAL_TEST',
        },
        encoding: 'utf8',
      });
      expect((await readMigrationStatus(connection)).compatible).toBe(true);
      expect(
        createHash('sha256')
          .update(await readFile(join(folder, '0018_gate14b_studio_operations_v2.sql')))
          .digest('hex'),
      ).toBe(
        (
          await connection`select hash from drizzle.__drizzle_migrations order by id desc limit 1`
        )[0].hash,
      );
    } finally {
      await connection.end({ timeout: 5 });
    }
  }, 30000);
});

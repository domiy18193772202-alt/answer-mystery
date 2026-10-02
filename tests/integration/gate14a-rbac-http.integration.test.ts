import { beforeEach, describe, expect, it, vi } from 'vitest';
import { rbacHarness } from '../fixtures/gate14a-rbac-harness';
import { STUDIO_SESSION_COOKIE } from '../../apps/studio/app/_server/http';
import {
  GET as adminsGET,
  POST as adminsPOST,
} from '../../apps/studio/app/api/studio/admins/route';
import { POST as commandsPOST } from '../../apps/studio/app/api/studio/commands/route';
import { GET as stateGET } from '../../apps/studio/app/api/studio/state/route';
import { GET as auditGET } from '../../apps/studio/app/api/studio/audit/route';
import { GET as operationsGET } from '../../apps/studio/app/api/studio/operations/route';
import { GET as usersGET } from '../../apps/studio/app/api/studio/users/route';
import { GET as userDetailGET } from '../../apps/studio/app/api/studio/users/[ownerKind]/[ownerId]/route';
import { StudioUserDirectoryService } from '../../packages/application/src/studio-user-directory-service';
import { StudioAuthoringService } from '../../packages/application/src/studio-authoring-service';
import type {
  StudioPersistence,
  StudioRepositories,
} from '../../packages/domain/src/studio-authoring';
import {
  contentSnapshot,
  draftWorld,
  worldUpdateFields,
} from '../fixtures/gate14a-content-operations';
import type { GrowthUnitOfWork } from '../../packages/domain/src/growth';
import {
  sensitiveUserEntry,
  sensitiveUserProfile,
  forbiddenSupportKeys,
  responseKeys,
  supportSummaryKeys,
} from '../fixtures/gate14a-sensitive-user';
import { emptyStudioSnapshot } from '../../packages/domain/src/studio-authoring';

const holder = vi.hoisted(() => ({ runtime: {} as unknown }));
vi.mock('../../apps/studio/app/_server/runtime', () => ({
  getStudioRuntime: () => holder.runtime,
}));
const origin = 'http://localhost:3001';
function request(path: string, role?: string, body?: unknown, requestOrigin = origin) {
  return new Request(origin + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(role ? { cookie: `${STUDIO_SESSION_COOKIE}=${role}` } : {}),
      origin: requestOrigin,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
describe('Gate14A actual HTTP handlers with isolated repository integration', () => {
  let h: ReturnType<typeof rbacHarness>;
  const edit = vi.fn(async () => ({ saved: true }));
  it.each(['owner', 'admin', 'editor', 'finance', 'analyst', 'support'])(
    'enforces %s publish and offline HTTP authority',
    async (role) => {
      for (const body of [
        {
          action: 'publishTest',
          testId: 'test.fixture',
          expectedRevision: 1,
          idempotencyKey: 'batch3-fixture-key',
          notes: 'fixture publish',
          status: 'published',
        },
        {
          action: 'offlineTest',
          testId: 'test.fixture',
          expectedRevision: 1,
          reason: '发现题目内容错误，暂停新用户进入',
        },
      ]) {
        edit.mockClear();
        const response = await commandsPOST(request('/api/studio/commands', role, body));
        const allowed = role === 'owner' || role === 'admin';
        expect(response.status).toBe(allowed ? 200 : 403);
        expect(edit).toHaveBeenCalledTimes(allowed ? 1 : 0);
        if (allowed)
          expect(edit.mock.calls[0]).toEqual(
            expect.arrayContaining([expect.objectContaining(body)]),
          );
      }
    },
  );
  it('rejects blank offline reasons before calling publication mutation', async () => {
    const response = await commandsPOST(
      request('/api/studio/commands', 'owner', {
        action: 'offlineTest',
        testId: 'test.fixture',
        expectedRevision: 1,
        reason: '   ',
      }),
    );
    expect(response.status).toBe(400);
    expect(edit).not.toHaveBeenCalled();
  });
  it.each(['owner', 'admin', 'editor', 'analyst'])(
    'allows %s content-only audit without exposing governance entries',
    async (role) => {
      h.audit.push(
        {
          id: 'private',
          action: 'CREATE_ADMIN',
          entityType: 'Admin',
          entityId: 'private',
          actorId: 'owner',
          before: null,
          after: { secret: 'PRIVATE' },
          reason: 'private',
          createdAt: '2026-10-02T00:00:00Z',
        },
        {
          id: 'content',
          action: 'UPDATE_TEST',
          entityType: 'Test',
          entityId: 'test.fixture',
          actorId: 'editor',
          before: null,
          after: { name: 'draft' },
          reason: 'content',
          createdAt: '2026-10-02T00:00:01Z',
        },
      );
      const response = await auditGET(request('/api/studio/audit?scope=content', role));
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.rows.map((r: { id: string }) => r.id)).toEqual(['content']);
      expect(JSON.stringify(body)).not.toContain('PRIVATE');
    },
  );
  it.each(['editor', 'analyst', 'support'])('denies %s full audit', async (role) => {
    expect((await auditGET(request('/api/studio/audit', role))).status).toBe(403);
  });
  it('denies Support content audit', async () => {
    expect((await auditGET(request('/api/studio/audit?scope=content', 'support'))).status).toBe(
      403,
    );
  });
  it.each(['owner', 'admin'])('retains %s full audit', async (role) => {
    expect((await auditGET(request('/api/studio/audit', role))).status).toBe(200);
  });
  beforeEach(() => {
    h = rbacHarness();
    edit.mockClear();
    const worldAuthoring = new StudioAuthoringService({
      persistence: {
        ...h.persistence,
        unitOfWork: {
          run: async (work: (tx: StudioRepositories) => Promise<unknown>) =>
            work({
              ...h.persistence,
              readSnapshot: async () => contentSnapshot(),
              updateWorld: async (world) => world,
              touchTestsForWorld: async () => {},
            }),
        },
      } as StudioPersistence,
    });
    holder.runtime = {
      ...h,
      config: { appOrigin: origin, clientOrigin: 'http://localhost:3000' },
      authoring: {
        execute: (
          actor: Parameters<StudioAuthoringService['execute']>[0],
          command: Parameters<StudioAuthoringService['execute']>[1],
        ) => (command.action === 'updateWorld' ? worldAuthoring.execute(actor, command) : edit()),
        snapshot: async () => emptyStudioSnapshot(),
      },
      publication: { validate: async () => ({}), publish: edit, offline: edit },
      users: new StudioUserDirectoryService({
        run: async (operation) =>
          operation({
            studio: h.persistence,
            userDirectory: {
              list: async () => ({
                entries: [{ ...sensitiveUserEntry, futurePrivateField: 'PRIVATE' }],
                total: 1,
              }),
              find: async () => ({ ...sensitiveUserEntry, futurePrivateField: 'PRIVATE' }),
            },
            profiles: {
              listTimelineFacts: async () => [],
              list: async () => [],
              latest: async () => sensitiveUserProfile,
            },
            rewards: {
              list: async () => [
                {
                  id: 'reward:fixture',
                  kind: 'ENERGY',
                  amount: 777,
                  reason: '敏感奖励',
                  createdAt: sensitiveUserEntry.lastActiveAt,
                },
              ],
            },
            commerce: {
              orders: async () => [
                {
                  id: 'order:fixture',
                  productSnapshot: { title: '敏感订单' },
                  amountCents: 8800,
                  currency: 'CNY',
                  status: 'PAID',
                  createdAt: sensitiveUserEntry.lastActiveAt,
                },
              ],
              entitlements: async () => [
                {
                  id: 'entitlement:fixture',
                  type: 'MEMBERSHIP',
                  resourceId: 'membership:fixture',
                  startsAt: sensitiveUserEntry.firstSeenAt,
                  expiresAt: null,
                  revokedAt: null,
                  futurePrivateField: 'PRIVATE',
                },
              ],
            },
          } as unknown as Parameters<Parameters<GrowthUnitOfWork['run']>[0]>[0]),
      }),
      growth: {
        snapshot: async () => ({
          analytics: { todayEventCounts: {}, returningUsers: 0 },
          orders: [],
        }),
      },
    };
  });
  it.each(['admin', 'editor', 'finance', 'analyst', 'support'])(
    'rejects %s administrator API access with HTTP 403',
    async (role) => {
      expect((await adminsGET(request('/api/studio/admins', role))).status).toBe(403);
      expect(
        (
          await adminsPOST(
            request('/api/studio/admins', role, {
              action: 'disable',
              adminId: 'editor',
              reason: '未经授权的管理员操作',
            }),
          )
        ).status,
      ).toBe(403);
      expect(h.audit).toHaveLength(0);
    },
  );
  it('Owner creates, assigns and disables administrators with audited reason and state', async () => {
    expect((await adminsGET(request('/api/studio/admins', 'owner'))).status).toBe(200);
    const created = await adminsPOST(
      request('/api/studio/admins', 'owner', {
        action: 'create',
        displayName: '新编辑',
        role: 'editor',
        reason: '创建内容编辑岗位账号',
      }),
    );
    expect(created.status).toBe(200);
    const { admin } = (await created.json()) as { admin: { id: string } };
    expect(
      (
        await adminsPOST(
          request('/api/studio/admins', 'owner', {
            action: 'assignRole',
            adminId: admin.id,
            role: 'analyst',
            reason: '改为只读分析数据岗位',
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await adminsPOST(
          request('/api/studio/admins', 'owner', {
            action: 'disable',
            adminId: admin.id,
            reason: '结束临时管理员访问',
          }),
        )
      ).status,
    ).toBe(200);
    expect(h.audit.map((row) => row.action)).toEqual([
      'CREATE_ADMIN',
      'ASSIGN_ADMIN_ROLE',
      'DISABLE_ADMIN',
    ]);
    expect(
      h.audit.every(
        (row) =>
          row.actorId === 'owner' &&
          row.roleSnapshot === 'owner' &&
          row.requestId &&
          row.reason.length >= 5,
      ),
    ).toBe(true);
  });
  it('requires authentication, exact origin and rejects injected authority', async () => {
    expect((await adminsGET(request('/api/studio/admins'))).status).toBe(401);
    expect(
      (
        await adminsPOST(
          request(
            '/api/studio/admins',
            'owner',
            { action: 'create', displayName: '账号', role: 'editor', reason: '合法创建管理员原因' },
            'https://foreign.example',
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminsPOST(
          request('/api/studio/admins', 'owner', {
            action: 'create',
            displayName: '账号',
            role: 'editor',
            reason: '合法创建管理员原因',
            permissions: ['ALL'],
          }),
        )
      ).status,
    ).toBe(400);
  });
  it.each(['finance', 'analyst', 'support'])(
    'rejects direct %s content write API without calling the mutation',
    async (role) => {
      const response = await commandsPOST(
        request('/api/studio/commands', role, {
          action: 'createWorld',
          value: {
            slug: 'local-draft',
            name: '草稿',
            shortDescription: '',
            longDescription: '',
            status: 'draft',
            themeKey: 'local',
            coverAsset: null,
            heroAsset: null,
            sortOrder: 0,
          },
        }),
      );
      expect(response.status).toBe(403);
      expect(edit).not.toHaveBeenCalled();
    },
  );
  it.each(['owner', 'admin', 'editor'])(
    'allows %s content edit through the actual handler',
    async (role) => {
      const response = await commandsPOST(
        request('/api/studio/commands', role, {
          action: 'createWorld',
          value: {
            slug: 'local-draft',
            name: '草稿',
            shortDescription: '',
            longDescription: '',
            status: 'draft',
            themeKey: 'local',
            coverAsset: null,
            heroAsset: null,
            sortOrder: 0,
          },
        }),
      );
      expect(response.status).toBe(200);
      expect(edit).toHaveBeenCalledOnce();
    },
  );
  it.each(['finance', 'support'])(
    'permits %s bootstrap without draft model exposure',
    async (role) => {
      const response = await stateGET(request('/api/studio/state', role));
      expect(response.status).toBe(200);
      const value = (await response.json()) as { snapshot: unknown; audit: unknown[] };
      expect(value.snapshot).toEqual(emptyStudioSnapshot());
      expect(value.audit).toEqual([]);
    },
  );
  it.each(['owner', 'admin', 'finance', 'analyst'])(
    'allows %s business/order read',
    async (role) => {
      const response = await operationsGET(request('/api/studio/operations', role));
      expect(response.status).toBe(200);
      expect(await response.json()).toHaveProperty('orders');
    },
  );
  it.each(['editor', 'support'])('rejects %s direct business API access', async (role) => {
    expect((await operationsGET(request('/api/studio/operations', role))).status).toBe(403);
  });
  it('Support can access customer support while Finance cannot access users', async () => {
    expect((await usersGET(request('/api/studio/users', 'support'))).status).toBe(200);
    expect((await usersGET(request('/api/studio/users', 'finance'))).status).toBe(403);
  });
  it.each(['list', 'detail'])(
    'Support %s HTTP response uses a whitelist without sensitive keys',
    async (endpoint) => {
      const response =
        endpoint === 'list'
          ? await usersGET(request('/api/studio/users', 'support'))
          : await userDetailGET(request('/api/studio/users/user/user:scope-fixture', 'support'), {
              params: Promise.resolve({ ownerKind: 'user', ownerId: sensitiveUserEntry.ownerId }),
            });
      expect(response.status).toBe(200);
      const body = await response.json();
      const summary = endpoint === 'list' ? body.entries[0] : body.detail.summary;
      expect(Object.keys(summary).sort()).toEqual([...supportSummaryKeys].sort());
      expect(summary.ownerId).toBe(sensitiveUserEntry.ownerId);
      for (const key of forbiddenSupportKeys) expect(responseKeys(body)).not.toContain(key);
      expect(responseKeys(body)).not.toContain('futurePrivateField');
      if (endpoint === 'detail') {
        expect(body.detail.profile.available).toBe(false);
        expect(body.detail.orders).toEqual([]);
        expect(body.detail.rewards).toEqual([]);
        expect(body.detail.lifecycle.map((event: { type: string }) => event.type).sort()).toEqual([
          'FIRST_SEEN',
          'REGISTERED',
        ]);
        expect(body.detail.entitlements).toHaveLength(1);
      }
    },
  );
  it.each(['owner', 'admin'])('%s retains full user list and detail capabilities', async (role) => {
    const list = await usersGET(request('/api/studio/users', role));
    const detail = await userDetailGET(request('/api/studio/users/user/user:scope-fixture', role), {
      params: Promise.resolve({ ownerKind: 'user', ownerId: sensitiveUserEntry.ownerId }),
    });
    expect(list.status).toBe(200);
    expect(detail.status).toBe(200);
    const listBody = await list.json();
    const detailBody = await detail.json();
    expect(listBody.entries[0]).toMatchObject(sensitiveUserEntry);
    expect(detailBody.detail.summary).toMatchObject(sensitiveUserEntry);
    expect(detailBody.detail.profile.available).toBe(true);
    expect(detailBody.detail.profile.profileConfidence).toBe('ESTABLISHED');
    expect(detailBody.detail.orders[0].amountCents).toBe(8800);
    expect(detailBody.detail.rewards[0].amount).toBe(777);
    expect(detailBody.detail.entitlements).toHaveLength(1);
  });
  it.each(['editor', 'finance', 'analyst', 'support'])(
    'rejects %s direct publication API calls',
    async (role) => {
      expect(
        (
          await commandsPOST(
            request('/api/studio/commands', role, {
              action: 'publishTest',
              testId: 'test:local',
              expectedRevision: 1,
              idempotencyKey: 'permission-denied-local',
              notes: '本地权限测试发布原因',
              status: 'published',
            }),
          )
        ).status,
      ).toBe(403);
      expect(edit).not.toHaveBeenCalled();
    },
  );
  it.each(['owner', 'admin', 'editor', 'finance', 'analyst', 'support'])(
    '%s draft world update has the correct HTTP permission result',
    async (role) => {
      const { id, revision } = draftWorld;
      const value = worldUpdateFields(draftWorld);
      const response = await commandsPOST(
        request('/api/studio/commands', role, {
          action: 'updateWorld',
          id,
          expectedRevision: revision,
          value: { ...value, name: 'HTTP草稿修改fixture' },
        }),
      );
      const allowed = ['owner', 'admin', 'editor'].includes(role);
      expect(response.status).toBe(allowed ? 200 : 403);
      if (allowed) {
        expect(await response.json()).toMatchObject({
          result: { name: 'HTTP草稿修改fixture', revision: 2, status: 'draft' },
        });
        expect(h.audit.at(-1)?.action).toBe('UPDATE_WORLD');
      } else expect(h.audit).toHaveLength(0);
    },
  );
});

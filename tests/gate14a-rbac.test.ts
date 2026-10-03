import { describe, expect, it } from 'vitest';
import {
  ADMIN_RESOURCES,
  ADMIN_ACTIONS,
  ADMIN_ROLES,
  hasPermission,
  routePermission,
  commandPermission,
  type StudioRole,
} from '../packages/domain/src/studio-authoring';
import { authorizeStudio } from '../packages/application/src/studio-permission';
import {
  scopeStudioUserDetail,
  type StudioUserDetail,
} from '../packages/application/src/studio-user-directory-service';
import { rbacHarness } from './fixtures/gate14a-rbac-harness';
import {
  sensitiveUserEntry,
  forbiddenSupportKeys,
  responseKeys,
  supportSummaryKeys,
} from './fixtures/gate14a-sensitive-user';

describe('Gate14A unified RBAC', () => {
  it('Support responses omit profile inference and financial records', async () => {
    const h = rbacHarness();
    const detail = {
      summary: { ...sensitiveUserEntry, futurePrivateField: 'must not be copied' },
      profile: { available: true, profileConfidence: 'PRIVATE' },
      lifecycle: [
        { type: 'REGISTERED', id: 'registered', occurredAt: '2026-10-02' },
        { type: 'ORDER', value: 8800 },
      ],
      rewards: [{ amount: 10 }],
      orders: [{ amountCents: 8800 }],
      entitlements: [],
      privacy: { answersExposed: false, credentialsExposed: false, sessionSecretsExposed: false },
    } as unknown as StudioUserDetail;
    const support = scopeStudioUserDetail(await h.actor('support'), detail);
    expect(support.profile.available).toBe(false);
    expect(support.orders).toEqual([]);
    expect(support.rewards).toEqual([]);
    expect(support.lifecycle).toHaveLength(1);
    expect(Object.keys(support.summary).sort()).toEqual([...supportSummaryKeys].sort());
    for (const key of forbiddenSupportKeys) expect(responseKeys(support)).not.toContain(key);
    expect(responseKeys(support)).not.toContain('futurePrivateField');
    expect(scopeStudioUserDetail(await h.actor('owner'), detail)).toBe(detail);
    expect(scopeStudioUserDetail(await h.actor('admin'), detail)).toBe(detail);
  });
  it('Owner covers every registered resource/action', () => {
    for (const resource of ADMIN_RESOURCES)
      for (const action of ADMIN_ACTIONS)
        expect(hasPermission({ role: 'owner' }, resource, action)).toBe(true);
  });
  it.each([
    ['admin', 'TEST', 'UPDATE', true],
    ['admin', 'PUBLICATION', 'PUBLISH', true],
    ['admin', 'ADMIN', 'ASSIGN', false],
    ['editor', 'TEST', 'UPDATE', true],
    ['editor', 'MODEL', 'UPDATE', true],
    ['editor', 'ADMIN', 'UPDATE', false],
    ['editor', 'ORDER', 'UPDATE', false],
    ['editor', 'WITHDRAWAL', 'UPDATE', false],
    ['finance', 'ORDER', 'READ', true],
    ['finance', 'PRODUCT', 'UPDATE', true],
    ['finance', 'TEST', 'READ', false],
    ['finance', 'TEST', 'UPDATE', false],
    ['analyst', 'GROWTH', 'READ', true],
    ['support', 'PUBLICATION', 'PUBLISH', false],
    ['support', 'MODEL', 'UPDATE', false],
    ['support', 'TEST', 'READ', false],
  ] as const)('%s %s %s=%s', (role, resource, action, allowed) => {
    expect(hasPermission({ role }, resource, action)).toBe(allowed);
  });
  it('Analyst has no write grants and Support retains minimum USER access with scoped service operations', () => {
    expect(
      ADMIN_ROLES.analyst.permissions.every((permission) => permission.action === 'READ'),
    ).toBe(true);
    expect(ADMIN_ROLES.support.permissions).toEqual([
      { resource: 'USER', action: 'READ', scope: 'SUPPORT' },
      { resource: 'SUPPORT', action: 'READ', scope: 'SUPPORT' },
      { resource: 'SUPPORT', action: 'CREATE', scope: 'SUPPORT' },
      { resource: 'SUPPORT', action: 'UPDATE', scope: 'SUPPORT' },
    ]);
    expect(hasPermission({ role: 'support' }, 'USER', 'READ', 'ALL')).toBe(false);
    expect(hasPermission({ role: 'support' }, 'USER', 'READ', 'SUPPORT')).toBe(true);
    for (const resource of ['REFUND', 'ORDER', 'MEMBER', 'PAYMENT_CHANNEL', 'AUDIT_LOG'] as const)
      expect(hasPermission({ role: 'support' }, resource, 'READ')).toBe(false);
    expect(hasPermission({ role: 'support' }, 'SUPPORT_QUEUE', 'ASSIGN')).toBe(false);
    expect(hasPermission({ role: 'support_lead' }, 'SUPPORT_QUEUE', 'ASSIGN', 'SUPPORT')).toBe(
      true,
    );
    expect(hasPermission({ role: 'unknown' as StudioRole }, 'USER', 'READ')).toBe(false);
  });
  it('menus and deep links use the same permission map', () => {
    for (const path of ['/worlds', '/tests', '/questions', '/characters']) {
      const p = routePermission(path)!;
      expect(hasPermission({ role: 'editor' }, p.resource, p.action, p.scope)).toBe(true);
    }
    for (const path of ['/system/admins', '/system/roles', '/commerce']) {
      const p = routePermission(path)!;
      expect(hasPermission({ role: 'editor' }, p.resource, p.action, p.scope)).toBe(false);
    }
    expect(commandPermission('offlineTest')).toMatchObject({
      resource: 'PUBLICATION',
      action: 'OFFLINE',
    });
    expect(commandPermission('deleteQuestion')).toMatchObject({
      resource: 'QUESTION',
      action: 'DELETE',
    });
  });
  it('role changes take effect on the existing session; disabled identity fails authentication', async () => {
    const h = rbacHarness();
    const owner = await h.actor('owner');
    await h.governance.execute(owner, {
      action: 'assignRole',
      adminId: 'editor',
      role: 'analyst',
      reason: '调整为只读分析岗位',
    });
    expect((await h.actor('editor')).role).toBe('analyst');
    await expect(
      authorizeStudio(
        h.persistence,
        { ...(await h.actor('editor')), role: 'editor' },
        { resource: 'TEST', action: 'UPDATE', scope: 'ALL' },
      ),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await h.governance.execute(owner, {
      action: 'disable',
      adminId: 'editor',
      reason: '岗位变更停止后台访问',
    });
    await expect(h.actor('editor')).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
  });
  it('requires a reason, protects self and last Owner, and rolls back on audit failure', async () => {
    const h = rbacHarness();
    const owner = await h.actor('owner');
    await expect(
      h.governance.execute(owner, { action: 'disable', adminId: 'editor', reason: '' }),
    ).rejects.toThrow();
    await expect(
      h.governance.execute(owner, {
        action: 'disable',
        adminId: 'owner',
        reason: '停止当前管理员账号',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    h.setAuditFailure(true);
    await expect(
      h.governance.execute(owner, {
        action: 'disable',
        adminId: 'editor',
        reason: '停止编辑人员后台访问',
      }),
    ).rejects.toThrow('audit failure');
    expect(h.admins.get('editor')?.status).toBe('active');
    expect(h.audit).toHaveLength(0);
  });
  it('does not reactivate a disabled development administrator', async () => {
    const h = rbacHarness();
    h.admins.set('studio-development-owner', {
      ...h.admins.get('owner')!,
      id: 'studio-development-owner',
      status: 'disabled',
    });
    await expect(h.auth.createDevelopmentSession()).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
  });
});

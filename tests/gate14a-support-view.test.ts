import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { StudioApplication } from '../apps/studio/app/_components/studio-application';
import { OverviewView } from '../apps/studio/app/_components/studio-content-views';
import {
  UserDirectoryView,
  UserDetailView,
} from '../apps/studio/app/_components/studio-user-views';
import {
  emptyStudioSnapshot,
  legacyPermissions,
  type StudioRole,
} from '../packages/domain/src/studio-authoring';
import {
  scopeStudioUserDetail,
  supportUserSummaryDto,
  type StudioUserDetail,
} from '../packages/application/src/studio-user-directory-service';
import { sensitiveUserEntry } from './fixtures/gate14a-sensitive-user';

const state = vi.hoisted(() => ({
  role: 'support' as StudioRole,
  path: '/',
  response: null as unknown,
}));
// SSR does not run fetch effects. Seed only the fetched-data state to exercise the real views.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useState: (initial: unknown) =>
      actual.useState(initial === null ? state.response : initial === true ? false : initial),
  };
});
vi.mock('next/navigation', () => ({ usePathname: () => state.path }));
vi.mock('../apps/studio/app/_components/studio-live-context', () => ({
  StudioLiveProvider: ({ children }: { children: React.ReactNode }) => children,
  useStudioLive: () => ({
    loading: false,
    authenticated: true,
    data: {
      actor: {
        id: state.role,
        role: state.role,
        displayName: state.role,
        permissions: legacyPermissions(state.role),
      },
      snapshot: emptyStudioSnapshot(),
      dashboard: { registeredUsers: 1, guestUsers: 0 },
    },
    status: { state: 'idle', message: '' },
    command: vi.fn(),
    refresh: async () => {},
    clearStatus: () => {},
  }),
}));

const detail: StudioUserDetail = {
  summary: sensitiveUserEntry,
  profile: {
    available: true,
    exploredWorldCount: 6,
    completedTestFamilyCount: 12,
    profileConfidence: 'ESTABLISHED',
    recentIdentities: [],
    overallChange: null,
    checkpointCount: 1,
    generatedAt: sensitiveUserEntry.lastActiveAt,
  },
  lifecycle: [
    { type: 'REGISTERED', id: 'registered:fixture', occurredAt: sensitiveUserEntry.registeredAt! },
  ],
  rewards: [
    {
      id: 'reward:fixture',
      kind: 'ENERGY',
      amount: 777,
      reason: '奖励明细fixture',
      createdAt: sensitiveUserEntry.lastActiveAt,
    },
  ],
  orders: [
    {
      id: 'order:fixture',
      title: '订单明细fixture',
      amountCents: 8800,
      currency: 'CNY',
      status: 'PAID',
      createdAt: sensitiveUserEntry.lastActiveAt,
    },
  ],
  entitlements: [],
  privacy: { answersExposed: false, credentialsExposed: false, sessionSecretsExposed: false },
};
const render = (element: React.ReactElement) => renderToStaticMarkup(element);

describe('Gate14A Phase3 Support views', () => {
  it('Support directory hides restricted columns and preserves the user detail link', () => {
    state.role = 'support';
    state.response = { entries: [supportUserSummaryDto(sensitiveUserEntry)], total: 1 };
    const html = render(React.createElement(UserDirectoryView));
    expect(html).toContain('当前角色不可查看');
    expect(html).toContain('客服范围测试用户');
    expect(html).toContain('href="/users/user/user%3Ascope-fixture"');
    for (const label of ['探索', '最近结果', '画像', '经营关系'])
      expect(html).not.toContain(`<th>${label}</th>`);
    for (const label of ['暂无已完成订单', '还没有形成阶段画像', '敏感测评身份'])
      expect(html).not.toContain(label);
  });
  it('Support empty directory describes missing users separately from restricted data', () => {
    state.role = 'support';
    state.response = { entries: [], total: 0 };
    const html = render(React.createElement(UserDirectoryView));
    expect(html).toContain('暂时还没有用户记录');
    expect(html).toContain('当前角色不可查看');
    expect(html).not.toContain('暂无订单');
  });
  it('Support detail hides restricted modules and anchors, but allows empty entitlements', () => {
    state.role = 'support';
    state.response = scopeStudioUserDetail(
      { role: 'support' } as Parameters<typeof scopeStudioUserDetail>[0],
      detail,
    );
    const html = render(
      React.createElement(UserDetailView, {
        ownerKind: 'user',
        ownerId: sensitiveUserEntry.ownerId,
      }),
    );
    for (const id of ['overview', 'history', 'profile', 'orders']) {
      expect(html).not.toContain(`id="${id}"`);
      expect(html).not.toContain(`href="#${id}"`);
    }
    for (const label of [
      '暂无订单',
      '暂无能量变动',
      '样本不足',
      '没有归档记录',
      '还没有完成任何秘境',
    ])
      expect(html).not.toContain(label);
    expect(html).toContain('当前角色不可查看');
    expect(html).toContain('暂无单独权益');
    expect(html).toContain('href="/users"');
    expect(html).toContain('href="#account"');
    expect(html).toContain('href="#timeline"');
  });
  it.each(['owner', 'admin'] as const)(
    '%s retains directory columns and complete detail modules',
    (role) => {
      state.role = role;
      state.response = { entries: [sensitiveUserEntry], total: 1 };
      const directory = render(React.createElement(UserDirectoryView));
      for (const label of ['探索', '最近结果', '画像', '经营关系'])
        expect(directory).toContain(`<th>${label}</th>`);
      state.response = detail;
      const html = render(
        React.createElement(UserDetailView, {
          ownerKind: 'user',
          ownerId: sensitiveUserEntry.ownerId,
        }),
      );
      for (const id of ['overview', 'history', 'profile', 'orders'])
        expect(html).toContain(`id="${id}"`);
      expect(html).toContain('订单明细fixture');
      expect(html).toContain('奖励明细fixture');
      expect(html).not.toContain('当前角色不可查看');
    },
  );
  it('Support overview has only permitted shortcuts and no import buttons', () => {
    state.role = 'support';
    state.response = null;
    const html = render(React.createElement(OverviewView));
    expect(html).toContain('用户支持工作台');
    expect(html).toContain('href="/users"');
    for (const path of ['/content', '/system', '/data', '/commerce'])
      expect(html).not.toContain(`href="${path}"`);
    expect(html).not.toContain('导入');
    expect(html).not.toContain('<button');
  });
  it.each(['owner', 'admin'] as const)(
    '%s keeps import actions and genuine empty-data messages',
    (role) => {
      state.role = role;
      state.response = null;
      expect(render(React.createElement(OverviewView))).toContain('导入正式三国内容');
      state.response = {
        ...detail,
        orders: [],
        rewards: [],
        profile: { ...detail.profile, available: false },
      };
      const html = render(
        React.createElement(UserDetailView, {
          ownerKind: 'user',
          ownerId: sensitiveUserEntry.ownerId,
        }),
      );
      expect(html).toContain('暂无订单');
      expect(html).toContain('暂无能量变动');
      expect(html).toContain('样本不足');
      expect(html).not.toContain('当前角色不可查看');
    },
  );
  it.each([
    '/content',
    '/tests/test-fixture',
    '/commerce',
    '/data',
    '/profiles',
    '/growth',
    '/system',
    '/system/admins',
    '/system/roles',
    '/audit',
    '/validation',
  ])('Support direct deep link %s renders permission denial', (path) => {
    state.role = 'support';
    state.path = path;
    state.response = null;
    const html = render(React.createElement(StudioApplication));
    expect(html).toContain('无权限访问');
    expect(html).toContain('当前岗位没有访问此工作台的权限');
    expect(html).toContain('href="/users"');
    expect(html).not.toContain('导入正式三国内容');
    expect(html).not.toContain('发布新版本');
  });
});

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { StudioApplication } from '../apps/studio/app/_components/studio-application';
import { ContentWorkbench } from '../apps/studio/app/_components/studio-local-preview-views';
import { draftTest, draftWorld } from './fixtures/gate14a-content-operations';
import {
  BusinessAreaView,
  OperationsCockpit,
} from '../apps/studio/app/_components/studio-business-views';
import {
  emptyStudioSnapshot,
  legacyPermissions,
  type StudioRole,
  routePermission,
  hasPermission,
} from '../packages/domain/src/studio-authoring';
import {
  studioNavigation,
  navigationGroup,
} from '../apps/studio/app/_components/studio-navigation';
const state = vi.hoisted(() => ({
  role: 'owner' as StudioRole,
  path: '/',
  nullMetrics: false,
  contentSnapshot: undefined as ReturnType<typeof emptyStudioSnapshot> | undefined,
  environment: 'test',
}));
vi.mock('../apps/studio/app/_components/test-editor-live', () => ({
  TestEditorView: ({ routeSlug }: { routeSlug: string }) =>
    React.createElement('p', { 'data-editor-slug': routeSlug }, routeSlug),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => state.path,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../apps/studio/app/_components/studio-live-context', () => ({
  StudioLiveProvider: ({ children }: { children: React.ReactNode }) => children,
  useStudioLive: () => ({
    authenticated: true,
    loading: false,
    loginMode: 'local',
    status: { state: 'idle', message: '' },
    operations: state.contentSnapshot
      ? { capabilities: { contentSubmit: false }, submissions: [] }
      : undefined,
    refresh: async () => {},
    logout: async () => {},
    clearStatus: () => {},
    data: {
      actor: {
        id: state.role,
        role: state.role,
        displayName: '隔离测试管理员',
        permissions: legacyPermissions(state.role),
      },
      snapshot: state.contentSnapshot ?? emptyStudioSnapshot(),
      validations: {},
      audit: [],
      templateFindings: [],
      environment: state.environment,
      dashboard: {
        todayStarted: state.nullMetrics ? null : 17,
        todayCompleted: state.nullMetrics ? null : 9,
        todaySaved: null,
        registeredUsers: 42,
        draftTests: 3,
        validationBlockers: 2,
        validationWarnings: 1,
        publishedTests: 6,
        orderCount: 4,
      },
    },
  }),
}));
function render(element: React.ReactElement) {
  return renderToStaticMarkup(element);
}
describe('Gate14B Chinese business workflows and six-role navigation', () => {
  it('keeps legacy editors and business tools inside their active business group', () => {
    for (const [path, group] of [
      ['/tests/demo/editor', '/content'],
      ['/worlds/demo', '/content'],
      ['/characters/demo', '/content'],
      ['/preview', '/content'],
      ['/commerce', '/orders'],
      ['/growth', '/marketing'],
      ['/analytics', '/data'],
      ['/audit', '/system'],
    ]) {
      expect(navigationGroup(path)).toBe(group);
    }
  });
  it.each(['owner', 'admin', 'editor', 'finance', 'support', 'analyst'] as const)(
    'renders %s navigation only within its canonical policy',
    (role) => {
      state.role = role;
      state.path = '/';
      const html = render(React.createElement(StudioApplication));
      for (const item of studioNavigation) {
        const p = routePermission(item.href);
        const allowed = !p || hasPermission({ role }, p.resource, p.action, p.scope);
        expect(html.includes(`href="${item.href}"`)).toBe(allowed);
      }
    },
  );
  it('Owner has all twelve business entry points without granting new bypass rights', () => {
    state.role = 'owner';
    state.path = '/';
    const html = render(React.createElement(StudioApplication));
    for (const item of studioNavigation) expect(html).toContain(item.label);
    expect(html).not.toContain('SECURITY_BYPASS');
  });
  it('shows exact available counts and distinguishes missing metrics from zero', () => {
    state.role = 'owner';
    state.nullMetrics = true;
    const html = render(React.createElement(OperationsCockpit));
    expect(html).toContain('未接入 / 无权限');
    expect(html).toContain('<strong>42</strong>');
    expect(html).toContain('客户产品运行监测：尚未接入');
    state.nullMetrics = false;
  });
  it.each(['/payments', '/payments/refunds', '/payments/reconciliation', '/payments/exceptions'])(
    'makes %s an honest, non-paying operations entry',
    (pathname) => {
      const html = render(React.createElement(BusinessAreaView, { pathname }));
      expect(html).toContain('未开通');
      expect(html).toContain('尚未接入');
      expect(html).not.toMatch(/<button[^>]*>.*(?:付款|模拟成功)/);
      expect(html).toContain('href="/orders"');
    },
  );
  it('membership has grade, rights, duration and renewal structure with no invented active tiers', () => {
    const html = render(React.createElement(BusinessAreaView, { pathname: '/members' }));
    for (const label of [
      '会员等级与权益结构',
      '有效期',
      '升级与续期',
      '尚未配置等级',
      '会员产品与使用权益',
    ])
      expect(html).toContain(label);
    expect(html).not.toContain('黄金会员');
  });
  it.each(['editor', 'finance', 'support', 'analyst'] as const)(
    '%s cannot deep-link into administrator mutations',
    (role) => {
      state.role = role;
      state.path = '/system/admins';
      const html = render(React.createElement(StudioApplication));
      expect(html).toContain('无权限访问');
      expect(html).not.toContain('创建管理员');
    },
  );
});

describe('Content workbench draft selection without phase-specific preference', () => {
  it.each(['test', 'production'])('opens the first editable draft in %s', (environment) => {
    const frozenWorld = { ...draftWorld, id: 'world:three-kingdoms', slug: 'three-kingdoms' };
    state.environment = environment;
    state.contentSnapshot = {
      ...emptyStudioSnapshot(),
      worlds: [frozenWorld, draftWorld],
      tests: [
        { ...draftTest, id: 'test:frozen', worldId: frozenWorld.id, slug: 'frozen-draft' },
        draftTest,
        { ...draftTest, id: 'test:prior-demo', slug: 'gate14b-phase1b-demo' },
      ],
    };
    try {
      const html = render(React.createElement(ContentWorkbench));
      expect(html).toContain(`data-editor-slug="${draftTest.slug}"`);
      expect(html).not.toContain('data-editor-slug="gate14b-phase1b-demo"');
      expect(html).not.toContain('data-editor-slug="frozen-draft"');
    } finally {
      state.contentSnapshot = undefined;
      state.environment = 'test';
    }
  });
  it('keeps the empty state when only frozen drafts are available', () => {
    state.contentSnapshot = {
      ...emptyStudioSnapshot(),
      worlds: [{ ...draftWorld, id: 'world:three-kingdoms', slug: 'three-kingdoms' }],
      tests: [{ ...draftTest, worldId: 'world:three-kingdoms' }],
    };
    try {
      const html = render(React.createElement(ContentWorkbench));
      expect(html).toContain('没有可编辑的非冻结草稿');
      expect(html).not.toContain('data-editor-slug');
    } finally {
      state.contentSnapshot = undefined;
    }
  });
});

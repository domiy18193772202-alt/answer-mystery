import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  ContentCenterView,
  ContentWorkflowView,
} from '../apps/studio/app/_components/studio-product-views';
import {
  WorldsView,
  AssetsView,
  TestsView,
  DimensionsView,
  OverviewView,
} from '../apps/studio/app/_components/studio-content-views';
import { ContentPackView } from '../apps/studio/app/_components/studio-portfolio-views';
import { TestEditorView } from '../apps/studio/app/_components/test-editor-live';
import { CharactersView } from '../apps/studio/app/_components/character-live-views';
import { StudioApplication } from '../apps/studio/app/_components/studio-application';
import { legacyPermissions, type StudioRole } from '../packages/domain/src/studio-authoring';
import {
  draftWorld,
  draftTest,
  contentSnapshot,
  blockerReport,
} from './fixtures/gate14a-content-operations';

const state = vi.hoisted(() => ({
  role: 'editor' as StudioRole,
  path: '/',
  search: '',
  query: '',
}));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useState: (initial: unknown) =>
      actual.useState(
        initial && typeof initial === 'object' && 'problem' in initial
          ? { ...initial, query: state.query }
          : initial,
      ),
  };
});
vi.mock('next/navigation', () => ({
  usePathname: () => state.path,
  useSearchParams: () => new URLSearchParams(state.search),
}));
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
      snapshot: contentSnapshot(),
      validations: { [draftTest.id]: blockerReport },
      dashboard: {},
      templateFindings: [],
    },
    status: { state: 'idle', message: '' },
    command: vi.fn(),
    refresh: async () => {},
    clearStatus: () => {},
  }),
}));
const render = (element: React.ReactElement) => renderToStaticMarkup(element);

describe('Gate14A Batch2 rendered content workflow', () => {
  it('Analyst has no legacy test, dimension or content-import mutation controls', () => {
    state.role = 'analyst';
    state.search = '';
    const tests = render(React.createElement(TestsView));
    expect(tests).toContain(draftTest.name);
    expect(tests).not.toContain('新建测试');
    expect(tests).not.toContain('创建测试');
    expect(render(React.createElement(DimensionsView))).not.toContain('添加局部维度');
    const pack = render(React.createElement(ContentPackView));
    expect(pack).toContain('预检查');
    expect(pack).toContain('导出当前草稿');
    expect(pack).not.toContain('导入为草稿');
  });
  it.each(['owner', 'admin', 'editor'] as const)(
    '%s retains test, dimension and content-pack writing controls',
    (role) => {
      state.role = role;
      state.search = '';
      expect(render(React.createElement(TestsView))).toContain('新建测试');
      expect(render(React.createElement(DimensionsView))).toContain('添加局部维度');
      expect(render(React.createElement(ContentPackView))).toContain('导入为草稿');
    },
  );
  it.each(['editor', 'analyst', 'finance'] as const)(
    '%s overview does not link to unavailable governance or user pages',
    (role) => {
      state.role = role;
      const html = render(React.createElement(OverviewView));
      expect(html).not.toContain('href="/system"');
      expect(html).not.toContain('href="/users"');
      if (role === 'editor') expect(html).not.toContain('href="/data"');
      if (role === 'finance') {
        expect(html).toContain('href="/commerce"');
        expect(html).not.toContain('href="/content');
      }
    },
  );
  it('renders all four filters and a genuine filtered-empty state', () => {
    state.role = 'editor';
    state.search = '';
    state.query = '';
    const html = render(React.createElement(ContentCenterView));
    for (const label of ['名称搜索', '全部世界', '全部状态', '存在阻断项', '存在阻断或质量提示'])
      expect(html).toContain(label);
    expect(html).toContain(draftTest.name);
    state.query = 'not-found';
    expect(render(React.createElement(ContentCenterView))).toContain('没有匹配的内容');
    state.query = '';
  });
  it.each(['owner', 'admin', 'editor'] as const)(
    '%s can open draft world fields and retain content editing',
    (role) => {
      state.role = role;
      state.search = `world=${encodeURIComponent(draftWorld.id)}`;
      const html = render(React.createElement(WorldsView));
      expect(html).toContain('保存世界基础信息');
      for (const label of ['世界名称', '简介', '主题', '封面素材引用', '主视觉素材引用'])
        expect(html).toContain(label);
      expect(render(React.createElement(ContentCenterView))).toContain('继续编辑');
    },
  );
  it('Analyst can read worlds and content but sees no create/save controls', () => {
    state.role = 'analyst';
    state.search = `world=${encodeURIComponent(draftWorld.id)}`;
    const world = render(React.createElement(WorldsView));
    expect(world).toContain('当前角色只能查看世界信息');
    for (const label of ['保存世界基础信息', '新建世界', '创建世界'])
      expect(world).not.toContain(label);
    const center = render(React.createElement(ContentCenterView));
    expect(center).toContain('查看内容');
    expect(center).not.toContain('导入已有内容');
  });
  it('Editor finding links target the matching question and do not grant publication', () => {
    state.role = 'editor';
    state.search = '';
    const html = render(
      React.createElement(ContentWorkflowView, { routeSlug: draftTest.slug, routeStep: 'publish' }),
    );
    expect(html).toContain('href="/tests/batch2-test?question=q.fixture.1"');
    expect(html).toContain('定位内容');
    expect(html).not.toContain('href="/validation"');
  });
  it.each(['editor', 'analyst'] as const)(
    '%s test editor does not offer inaccessible publication validation',
    (role) => {
      state.role = role;
      state.search = '';
      const html = render(React.createElement(TestEditorView, { routeSlug: draftTest.slug }));
      expect(html).not.toContain('href="/validation"');
      if (role === 'editor') {
        expect(html).toContain('href="/content/batch2-test/publish"');
        expect(html).toContain('发布准备');
      } else {
        expect(html).toContain('当前角色只能查看内容');
        expect(html).not.toContain('保存题目');
      }
    },
  );
  it.each(['owner', 'admin'] as const)('%s retains the publish-review entry', (role) => {
    state.role = role;
    expect(
      render(
        React.createElement(ContentWorkflowView, {
          routeSlug: draftTest.slug,
          routeStep: 'publish',
        }),
      ),
    ).toContain('href="/validation"');
    expect(render(React.createElement(TestEditorView, { routeSlug: draftTest.slug }))).toContain(
      'href="/validation"',
    );
  });
  it('question deep link opens the correct editor inspector', () => {
    state.role = 'editor';
    state.search = 'question=q.fixture.1';
    const html = render(React.createElement(TestEditorView, { routeSlug: draftTest.slug }));
    expect(html).toContain('题目与权重');
    expect(html).toContain('定位题目fixture');
    expect(html).toContain('保存题目');
  });
  it('commercial configuration deep link opens its existing inspector', () => {
    state.role = 'editor';
    state.search = 'section=commercial';
    expect(render(React.createElement(TestEditorView, { routeSlug: draftTest.slug }))).toContain(
      '保存展示配置',
    );
  });
  it('character result finding opens the correct result-template tab and test context', () => {
    state.role = 'editor';
    state.search = `test=${draftTest.id}&tab=result`;
    const html = render(React.createElement(CharactersView, { selectedId: 'character.fixture.1' }));
    expect(html).toContain('定位角色fixture');
    expect(html).toContain('保存结果模板');
  });
  it('asset deep link identifies the correct asset card', () => {
    state.role = 'editor';
    state.search = 'asset=asset.fixture.1';
    const html = render(React.createElement(AssetsView));
    expect(html).toContain('id="asset-asset.fixture.1"');
    expect(html).toContain('当前定位素材：asset-fixture');
  });
  it('Analyst follows question/character/asset links in read-only mode', () => {
    state.role = 'analyst';
    state.search = 'question=q.fixture.1';
    const question = render(React.createElement(TestEditorView, { routeSlug: draftTest.slug }));
    expect(question).toContain('当前定位题目');
    expect(question).not.toContain('保存题目');
    expect(question).not.toContain('添加题目');
    state.search = `test=${draftTest.id}`;
    const character = render(
      React.createElement(CharactersView, { selectedId: 'character.fixture.1' }),
    );
    expect(character).toContain('定位角色fixture');
    expect(character).not.toContain('新建角色');
    expect(character).not.toContain('保存');
    state.search = 'asset=asset.fixture.1';
    const asset = render(React.createElement(AssetsView));
    expect(asset).toContain('当前定位素材');
    expect(asset).not.toContain('登记素材');
  });
  it('unknown test and character deep links never fall back to an unrelated object', () => {
    state.role = 'editor';
    state.search = '';
    expect(render(React.createElement(TestEditorView, { routeSlug: 'missing' }))).toContain(
      '没有可编辑测试',
    );
    expect(render(React.createElement(CharactersView, { selectedId: 'missing' }))).toContain(
      '找不到指定角色',
    );
  });
  it.each([
    '/content',
    '/worlds?world=fixture',
    '/tests/batch2-test',
    '/characters/character.fixture.1',
    '/assets',
  ])('Support direct entry %s is denied', (path) => {
    state.role = 'support';
    state.path = path.split('?')[0];
    state.search = path.split('?')[1] ?? '';
    expect(render(React.createElement(StudioApplication))).toContain('无权限访问');
  });
});

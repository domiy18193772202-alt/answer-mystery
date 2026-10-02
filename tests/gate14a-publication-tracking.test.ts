import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PublicationsView,
  AuditView,
} from '../apps/studio/app/_components/studio-publication-tracking-views';
import { ValidationView } from '../apps/studio/app/_components/studio-engine-system-views';
import {
  auditObjectLink,
  auditStage,
  publicationPosition,
  filterPublications,
} from '../apps/studio/app/_components/studio-change-tracking';
import { isContentAudit } from '../packages/application/src/studio-content-audit';
import {
  legacyPermissions,
  type StudioRole,
  type PublicationRecord,
  type AuditLogRecord,
} from '../packages/domain/src/studio-authoring';
import {
  contentSnapshot,
  draftWorld,
  draftTest,
  blockerReport,
} from './fixtures/gate14a-content-operations';

const state = vi.hoisted(() => ({ role: 'owner' as StudioRole, search: '' }));
const publication: PublicationRecord = {
  id: 'publication.fixture',
  testId: draftTest.id,
  versionNumber: 1,
  testVersionId: 'version.fixture',
  modelVersionId: 'model.fixture',
  resultTemplateVersionId: 'result.fixture',
  status: 'published',
  notes: 'historical note',
  idempotencyKey: 'fixture',
  requestFingerprint: 'fixture',
  publishedAt: draftWorld.createdAt,
  publishedBy: 'owner',
};
const audit: AuditLogRecord = {
  id: 'audit.fixture',
  actorId: 'editor',
  action: 'UPDATE_TEST',
  entityType: 'Test',
  entityId: draftTest.id,
  before: { revision: 1 },
  after: { revision: 2 },
  reason: '修改草稿名称',
  createdAt: draftWorld.createdAt,
};
function snapshot() {
  return {
    ...contentSnapshot(),
    publications: [publication],
    currentPublications: [
      { testId: draftTest.id, publicationId: publication.id, updatedAt: publication.publishedAt },
    ],
    testVersions: [
      {
        id: publication.testVersionId,
        testId: draftTest.id,
        versionNumber: 1,
        sourceDraftRevision: 1,
        createdAt: publication.publishedAt,
        snapshot: { schemaVersion: 1 as const, world: draftWorld, test: draftTest, questions: [] },
      },
    ],
  };
}
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(state.search) }));
vi.mock('../apps/studio/app/_components/studio-live-context', () => ({
  useStudioLive: () => ({
    data: {
      actor: { role: state.role, permissions: legacyPermissions(state.role) },
      snapshot: snapshot(),
      audit: [audit],
      validations: { [draftTest.id]: { ...blockerReport, valid: true, blockers: [] } },
    },
    command: vi.fn(),
    status: { state: 'idle' },
  }),
}));
const render = (component: React.ComponentType) =>
  renderToStaticMarkup(React.createElement(component));
beforeEach(() => {
  state.role = 'owner';
  state.search = '';
});

describe('Gate14A Batch3 publication and change tracking', () => {
  it('combines name, test, status and current-pointer filters without mutating records', () => {
    const source = snapshot();
    const filters = {
      testId: draftTest.id,
      query: ' HISTORICAL ',
      position: '当前线上版本',
      status: 'published',
    };
    expect(filterPublications(source, filters)).toEqual([publication]);
    for (const change of [
      { testId: 'missing' },
      { query: 'missing' },
      { position: '历史发布版本' },
      { status: 'internal' },
    ])
      expect(filterPublications(source, { ...filters, ...change })).toEqual([]);
    expect(source.publications).toEqual([publication]);
    expect(
      filterPublications({ ...source, tests: [] }, { ...filters, query: draftTest.name }),
    ).toEqual([publication]);
  });
  it.each(['owner', 'admin', 'editor', 'analyst'] as const)(
    '%s sees publication context, filters and read-only versions',
    (role) => {
      state.role = role;
      state.search = `publication=${publication.id}`;
      const html = render(PublicationsView);
      for (const text of [
        draftTest.name,
        draftWorld.name,
        '当前线上版本',
        '当前草稿 R1',
        '来源草稿 R1',
        '名称 / 对象搜索',
        '测试筛选',
        '历史版本快照',
        '内容变更记录',
      ])
        expect(html).toContain(text);
      expect(html.includes('发布检查')).toBe(role === 'owner' || role === 'admin');
    },
  );
  it('filters by test and handles unknown history without selecting another publication', () => {
    state.search = 'test=unknown&publication=unknown';
    const html = render(PublicationsView);
    expect(html).toContain('没有匹配的发布记录');
    expect(html).toContain('发布记录不存在');
    expect(html).not.toContain('historical note');
  });
  it('uses current pointer independently of historical publication status', () => {
    expect(publicationPosition(snapshot(), publication)).toBe('当前线上版本');
    expect(publicationPosition({ ...snapshot(), currentPublications: [] }, publication)).toBe(
      '历史发布版本',
    );
    expect(publicationPosition(snapshot(), { ...publication, status: 'internal' })).toBe(
      '当前内部版本',
    );
  });
  it('links test, world, character, question and option to their actual object', () => {
    for (const [entityType, entityId, target] of [
      ['Test', draftTest.id, `/tests/${draftTest.slug}`],
      ['World', draftWorld.id, '/worlds?world='],
      ['Character', 'character.fixture.1', '/characters/'],
      ['Question', 'q.fixture.1', '?question=q.fixture.1'],
      ['Option', 'o.fixture.1', '?question=q.fixture.1'],
    ])
      expect(
        auditObjectLink(snapshot(), { ...audit, entityType: entityType!, entityId: entityId! }),
      ).toContain(target);
    expect(
      auditObjectLink(snapshot(), { ...audit, entityType: 'Question', entityId: 'missing' }),
    ).toBeUndefined();
  });
  it('classifies draft, publish and offline actions separately', () => {
    expect(auditStage({ ...audit, action: 'CREATE_ADMIN', entityType: 'Admin' })).toBe('其他操作');
    expect(auditObjectLink(snapshot(), { ...audit, entityType: 'Admin' })).toBeUndefined();
    expect(auditObjectLink(snapshot(), { ...audit, entityType: 'Question' })).toBeUndefined();
    expect(auditStage(audit)).toBe('草稿修改');
    expect(auditStage({ ...audit, action: 'PUBLISH_TEST' })).toBe('发布版本');
    expect(auditStage({ ...audit, action: 'OFFLINE_TEST' })).toBe('下线操作');
  });
  it('content audit requires both action and object whitelist', () => {
    expect(isContentAudit(audit)).toBe(true);
    expect(isContentAudit({ ...audit, action: 'CREATE_ADMIN' })).toBe(false);
    expect(isContentAudit({ ...audit, entityType: 'Admin' })).toBe(false);
    expect(isContentAudit({ ...audit, action: 'SAVE_PRODUCT' })).toBe(false);
  });
  it.each(['owner', 'admin'] as const)(
    '%s keeps audit and publication operations with required reason',
    (role) => {
      state.role = role;
      const html = render(ValidationView);
      expect(html).toContain('发布新版本');
      expect(html).toContain('下线当前版本');
      expect(html).toContain('下线原因（必填）');
      expect(html).toContain('maxLength="512"');
      expect(html).toMatch(/disabled=""[^>]*>确认下线|disabled=""[\s\S]*?确认下线/);
      const history = render(AuditView);
      expect(history).toContain('草稿修改');
      expect(history).toContain('查看关联对象');
      expect(history).toContain('查看发布版本 / 当前线上版本');
    },
  );
  it.each(['editor', 'analyst'] as const)(
    '%s has no publish/offline buttons or full audit',
    (role) => {
      state.role = role;
      const html = render(ValidationView);
      for (const label of ['发布新版本', '下线当前版本', '确认发布', '确认下线'])
        expect(html).not.toContain(label);
      expect(render(AuditView)).toContain('当前角色不可查看操作记录');
    },
  );
  it('Support cannot read publication or audit data', () => {
    state.role = 'support';
    expect(render(PublicationsView)).toContain('当前角色不可查看发布记录');
    expect(render(AuditView)).toContain('当前角色不可查看操作记录');
  });
});

'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { hasPermission, type AuditLogRecord } from '@answer-mystery/domain/studio-authoring';
import { useStudioLive } from './studio-live-context';
import {
  auditObjectLink,
  auditStage,
  publicationPosition,
  filterPublications,
} from './studio-change-tracking';
import { EmptyState, PageHeader } from './studio-ui';
import {
  ADMIN_ROLE_LABELS,
  TEST_STATUS_LABELS,
  entityLabel,
  auditActionLabel,
} from './product-language';

export function PublicationsView() {
  const search = useSearchParams();
  return <PublicationRecords key={search.toString()} />;
}

function PublicationRecords() {
  const { data } = useStudioLive();
  const search = useSearchParams();
  const [testId, setTestId] = useState(search.get('test') ?? 'ALL');
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  if (!data) return null;
  if (!hasPermission(data.actor, 'PUBLICATION', 'READ')) return <p>当前角色不可查看发布记录。</p>;
  const snapshot = data.snapshot;
  const rows = filterPublications(snapshot, { testId, status, position, query });
  const selected = snapshot.publications.find((p) => p.id === search.get('publication'));
  const version = selected && snapshot.testVersions.find((v) => v.id === selected.testVersionId);
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="发布 / 版本记录"
        title="发布记录"
        description="核对草稿、每次发布的版本和当前上线版本；历史发布记录不代表仍在线。"
      />
      <div className="list-toolbar">
        <label>
          名称 / 对象搜索
          <input value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label>
          测试筛选
          <select value={testId} onChange={(e) => setTestId(e.target.value)}>
            <option value="ALL">全部测试</option>
            {snapshot.tests.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          版本关联
          <select value={position} onChange={(e) => setPosition(e.target.value)}>
            <option value="ALL">全部版本</option>
            <option>当前线上版本</option>
            <option>当前内部版本</option>
            <option>历史发布版本</option>
          </select>
        </label>
        <label>
          发布状态
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="ALL">全部状态</option>
            <option value="published">已上线</option>
            <option value="internal">内部查看</option>
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="没有匹配的发布记录" description="调整筛选条件，或查看其他测试。" />
      ) : (
        <div className="history-table-wrap">
          <table className="history-table">
            <caption>内容发布记录</caption>
            <thead>
              <tr>
                <th>测试 / 世界</th>
                <th>版本关联</th>
                <th>发布时间 / 人员</th>
                <th>状态 / 说明</th>
                <th>查看</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const test = snapshot.tests.find((t) => t.id === p.testId);
                const world = snapshot.worlds.find((w) => w.id === test?.worldId);
                const source = snapshot.testVersions.find((v) => v.id === p.testVersionId);
                return (
                  <tr key={p.id}>
                    <td>
                      {test ? (
                        <Link href={`/tests/${encodeURIComponent(test.slug)}`}>{test.name}</Link>
                      ) : (
                        p.testId
                      )}
                      <br />
                      {world && (
                        <Link href={`/worlds?world=${encodeURIComponent(world.id)}`}>
                          {world.name}
                        </Link>
                      )}
                    </td>
                    <td>
                      V{p.versionNumber} · {publicationPosition(snapshot, p)}
                      <br />
                      发布来源草稿 R{source?.sourceDraftRevision ?? '未知'} · 当前草稿 R
                      {test?.revision ?? '未知'}
                    </td>
                    <td>
                      {new Date(p.publishedAt).toLocaleString('zh-CN')} / {p.publishedBy}
                    </td>
                    <td>
                      {TEST_STATUS_LABELS[p.status]} / {p.notes || '—'}
                    </td>
                    <td>
                      <Link href={`/publications?publication=${encodeURIComponent(p.id)}`}>
                        查看版本快照
                      </Link>
                      <br />
                      <Link
                        href={`/publications?test=${encodeURIComponent(p.testId)}#content-changes`}
                      >
                        查看内容变更
                      </Link>
                      {hasPermission(data.actor, 'PUBLICATION', 'PUBLISH') && test && (
                        <>
                          <br />
                          <Link href="/validation">发布检查</Link>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {search.has('publication') && !selected && <p role="alert">发布记录不存在。</p>}
      {selected && (
        <section className="studio-panel">
          <h2>历史版本快照 V{selected.versionNumber}</h2>
          <p>
            {publicationPosition(snapshot, selected)} · 测试 {selected.testId}
          </p>
          {version ? (
            <>
              <p>来源草稿 R{version.sourceDraftRevision}</p>
              <details open>
                <summary>测试内容快照</summary>
                <pre>{JSON.stringify(version.snapshot, null, 2)}</pre>
              </details>
            </>
          ) : (
            <p>此发布记录的测试快照不可用。</p>
          )}
          <details>
            <summary>人物匹配 / 结果文案快照</summary>
            <pre>
              {JSON.stringify(
                {
                  model:
                    snapshot.modelVersions.find((v) => v.id === selected.modelVersionId)
                      ?.snapshot ?? null,
                  resultTemplate:
                    snapshot.resultTemplateVersions.find(
                      (v) => v.id === selected.resultTemplateVersionId,
                    )?.snapshot ?? null,
                },
                null,
                2,
              )}
            </pre>
          </details>
        </section>
      )}
      <section id="content-changes">
        <ChangeHistory key={testId} contentOnly testId={testId} />
      </section>
    </div>
  );
}

export function AuditView() {
  const { data } = useStudioLive();
  const search = useSearchParams();
  if (!data) return null;
  if (!hasPermission(data.actor, 'AUDIT_LOG', 'READ')) return <p>当前角色不可查看操作记录。</p>;
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="系统 / 操作记录"
        title="操作记录"
        description="按对象查看变更；草稿修改、发布版本和下线操作分别标注。"
      />
      <ChangeHistory key={search.toString()} />
    </div>
  );
}

export function ChangeHistory({
  contentOnly = false,
  testId = 'ALL',
}: {
  contentOnly?: boolean;
  testId?: string;
}) {
  const { data } = useStudioLive();
  const search = useSearchParams();
  const [rows, setRows] = useState<readonly AuditLogRecord[]>(
    contentOnly ? [] : (data?.audit ?? []),
  );
  const [cursor, setCursor] = useState<string | null>(
    contentOnly ? null : (data?.audit.at(-1)?.createdAt ?? null),
  );
  const [started, setStarted] = useState(!contentOnly);
  const [done, setDone] = useState(!contentOnly && (data?.audit.length ?? 0) < 50);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [entityId, setEntityId] = useState(search.get('object') ?? '');
  const [entityType, setEntityType] = useState('ALL');
  const [action, setAction] = useState('ALL');
  if (!data) return null;
  const allowed = hasPermission(data.actor, contentOnly ? 'TEST' : 'AUDIT_LOG', 'READ');
  if (!allowed) return <p>当前角色不可查看变更记录。</p>;
  const load = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ scope: contentOnly ? 'content' : 'all', limit: '50' });
      if (cursor) query.set('before', cursor);
      const response = await fetch(`/api/studio/audit?${query}`, { cache: 'no-store' });
      const payload = (await response.json()) as {
        rows?: AuditLogRecord[];
        nextCursor?: string | null;
      };
      if (!response.ok || !payload.rows) throw new Error('无法加载变更记录，请重试。');
      setRows((current) => [...current, ...payload.rows!]);
      setCursor(payload.nextCursor ?? null);
      setDone(!payload.nextCursor);
      setStarted(true);
    } catch {
      setError('无法加载变更记录，请重试。');
    } finally {
      setLoading(false);
    }
  };
  const snapshot = data.snapshot;
  const visible = rows.filter((e) => {
    if (entityId.trim() && e.entityId !== entityId.trim()) return false;
    if (entityType !== 'ALL' && e.entityType !== entityType) return false;
    if (action !== 'ALL' && e.action !== action) return false;
    if (testId === 'ALL') return true;
    const test = snapshot.tests.find((t) => t.id === testId);
    const questions = snapshot.questions.filter((q) => q.testId === testId);
    return (
      (e.entityType === 'Test' && e.entityId === testId) ||
      (e.entityType === 'World' && e.entityId === test?.worldId) ||
      (e.entityType === 'Question' && questions.some((q) => q.id === e.entityId)) ||
      (e.entityType === 'Option' &&
        snapshot.options.some(
          (o) => o.id === e.entityId && questions.some((q) => q.id === o.questionId),
        )) ||
      (e.entityType === 'Character' &&
        snapshot.testCharacters.some((c) => c.testId === testId && c.characterId === e.entityId))
    );
  });
  return (
    <>
      <h2>{contentOnly ? '内容变更记录' : '对象变更记录'}</h2>
      <div className="list-toolbar">
        <label>
          对象类型
          <select value={entityType} onChange={(e) => setEntityType(e.target.value)}>
            <option value="ALL">全部对象类型</option>
            {[...new Set(rows.map((e) => e.entityType))].map((type) => (
              <option key={type} value={type}>
                {entityLabel(type)}
              </option>
            ))}
          </select>
        </label>
        <label>
          记录编号（精确匹配）
          <input value={entityId} onChange={(e) => setEntityId(e.target.value)} />
        </label>
        <label>
          动作筛选
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="ALL">全部动作</option>
            {[...new Set(rows.map((e) => e.action))].map((a) => (
              <option key={a} value={a}>
                {auditActionLabel(a)}
              </option>
            ))}
          </select>
        </label>
        <span>已载入 {rows.length} 条；筛选仅作用于已载入记录。</span>
      </div>
      {error && <p role="alert">{error}</p>}
      {started && visible.length === 0 && <p>已载入记录中没有匹配变更。</p>}
      <div className="audit-timeline">
        {visible.map((e) => {
          const href = auditObjectLink(snapshot, e);
          return (
            <article key={e.id}>
              <div>
                <span>
                  {auditStage(e)} · {auditActionLabel(e.action)}
                </span>
                <time>{new Date(e.createdAt).toLocaleString('zh-CN')}</time>
              </div>
              <h3>
                {entityLabel(e.entityType)} · {e.entityId}
              </h3>
              {href && <Link href={href}>查看关联对象</Link>}
              {e.entityType === 'Test' && (
                <>
                  <br />
                  <Link href={`/publications?test=${encodeURIComponent(e.entityId)}`}>
                    查看发布版本 / 当前线上版本
                  </Link>
                </>
              )}
              <p>{e.reason}</p>
              <details>
                <summary>查看变更前后</summary>
                <pre>{JSON.stringify({ before: e.before, after: e.after }, null, 2)}</pre>
              </details>
              <small>
                操作人员 {e.actorAdminId ?? e.actorId} · 岗位{' '}
                {e.roleSnapshot ? ADMIN_ROLE_LABELS[e.roleSnapshot] : '历史未记录'} · 请求{' '}
                {e.requestId ?? '历史未记录'}
              </small>
            </article>
          );
        })}
      </div>
      {!done && (
        <button
          className="studio-button"
          disabled={loading}
          onClick={() => void load()}
          type="button"
        >
          {loading ? '正在加载…' : started ? '加载更早记录' : '加载内容变更'}
        </button>
      )}
      {done && <p>已到记录末尾。</p>}
    </>
  );
}

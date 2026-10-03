'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import type { StudioUserDetailDto } from '@answer-mystery/application';
import { hasPermission, isEditableStudioWorld } from '@answer-mystery/domain/studio-authoring';
import { REVIEW_ACCOUNTS } from '../review-accounts';
import type { OperationsTier, OperationsCommand } from '@answer-mystery/domain/studio-authoring';
import { useStudioLive } from './studio-live-context';
import { EmptyState, PageHeader, StatusChip } from './studio-ui';
import { formatMoney, formatStudioDate } from './product-language';
import { TestEditorView } from './test-editor-live';
import { ValidationView, PublicationsView } from './studio-engine-system-views';
import { confirmUnsavedNavigation, useUnsavedWarning } from './studio-unsaved-warning';
export { useUnsavedWarning } from './studio-unsaved-warning';

export function OperationsEnvironmentBadge() {
  const { data } = useStudioLive();
  return (
    <p className="local-preview-badge" role="note">
      {data?.environment === 'production' ? '业务记录' : '正式隔离数据库 · 本地评审环境'} ·
      支付渠道未接入
    </p>
  );
}
export function LocalReviewRoleSwitcher() {
  const { data, operations, reviewLogin } = useStudioLive();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!operations || !data?.localReviewLoginEnabled) return null;
  return (
    <label className="preview-role">
      本地岗位体验
      <select
        aria-label="切换预览岗位"
        disabled={busy}
        value={
          REVIEW_ACCOUNTS.some((a) => a.key === operations.actorKey) ? operations.actorKey : 'owner'
        }
        onChange={(event) => {
          if (!confirmUnsavedNavigation()) return;
          setBusy(true);
          setError('');
          void reviewLogin(event.target.value as (typeof REVIEW_ACCOUNTS)[number]['key']).catch(
            () => {
              setError('岗位切换失败，请重试。');
              setBusy(false);
            },
          );
        }}
      >
        {REVIEW_ACCOUNTS.map((a) => (
          <option key={a.key} value={a.key}>
            {a.label}
          </option>
        ))}
      </select>
      {error ? <span role="alert">{error}</span> : null}
    </label>
  );
}
export function GlobalSearch() {
  return (
    <form className="studio-global-search" action="/search" role="search">
      <input
        aria-label="全局搜索"
        name="q"
        placeholder="用户号 / 手机号 / 昵称 / 订单号"
        required
        maxLength={80}
      />
      <button className="studio-button studio-button--primary" type="submit">
        查找
      </button>
    </form>
  );
}
export function SearchResultsView() {
  const params = useSearchParams();
  const q = params.get('q') ?? '';
  const [results, setResults] = useState<
    { category: string; label: string; number: string; href: string; previewOnly: boolean }[] | null
  >(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    void fetch('/api/studio/search?q=' + encodeURIComponent(q), {
      signal: abort.signal,
      cache: 'no-store',
    })
      .then(async (r) => {
        const v = await r.json();
        if (!r.ok) throw Error(v.message);
        setResults(v.results);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : '搜索失败');
      });
    return () => abort.abort();
  }, [q]);
  return (
    <div className="studio-page search-workspace">
      <PageHeader eyebrow="统一查找 / 授权范围" title="沿对象继续处理" description={'搜索：' + q} />
      <GlobalSearch />
      {error ? (
        <p role="alert">{error}</p>
      ) : !results ? (
        <p role="status">正在查找…</p>
      ) : results.length === 0 ? (
        <EmptyState
          title="没有匹配的授权对象"
          description="试试完整用户号、手机号、昵称或订单号。客服只搜索自己的服务范围。"
        />
      ) : (
        Array.from(new Set(results.map((r) => r.category))).map((category) => (
          <section className="studio-panel" key={category}>
            <h2>{category}</h2>
            {results
              .filter((r) => r.category === category)
              .map((r) => (
                <Link className="search-result-row" key={r.category + r.number} href={r.href}>
                  <strong>{r.label}</strong>
                  <span>{r.number}</span>
                  <small>{r.previewOnly ? '正式隔离业务记录' : '隔离审阅记录'} →</small>
                </Link>
              ))}
          </section>
        ))
      )}
    </div>
  );
}
const blankTier: OperationsTier = {
  id: '',
  name: '',
  enabled: true,
  sortOrder: 0,
  revision: 0,
  priceCents: 0,
  days: 30,
  rights: '',
  discountBps: 0,
  pointsMultiplierBps: 10000,
  testAccessIds: [],
  contentAccessIds: [],
};
export function MembershipWorkspace() {
  const { operations, operationsCommand, status } = useStudioLive();
  const [tier, setTier] = useState<OperationsTier>(blankTier);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  useUnsavedWarning(dirty);
  if (!operations) return <p role="status">正在加载会员规则…</p>;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      await operationsCommand({ action: 'saveTier', tier, text: reason, confirmed });
      setDirty(false);
      setEditing(false);
      setTier(blankTier);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    }
  };
  return (
    <div className="studio-page membership-workspace">
      <PageHeader
        eyebrow="营销中心 / 会员规则"
        title="先定义权益，再决定售卖"
        description="等级、结构化权益和默认售卖方案保存到正式隔离数据库；变更保留原因、版本和审计。"
        actions={
          operations.capabilities.membershipWrite ? (
            <button
              className="studio-button studio-button--primary"
              onClick={() => {
                setTier(blankTier);
                setReason('');
                setConfirmed(false);
                setEditing(true);
              }}
              type="button"
            >
              新建会员等级
            </button>
          ) : undefined
        }
      />
      <OperationsEnvironmentBadge />
      <nav className="preview-tabs">
        <Link href="/members" aria-current="page">
          会员等级与权益
        </Link>
        <Link href="/members/products">售卖方案</Link>
        <Link href="/marketing/rewards">分享奖励 / 积分规则</Link>
        <Link href="/marketing/offers">活动入口</Link>
      </nav>
      <div className="membership-layout">
        <section>
          <h2>会员等级与默认方案</h2>
          {!operations.tiers.length ? (
            <EmptyState
              title="尚未配置等级"
              description="使用新建流程体验名称、价格、有效期和权益；不会回写已有会员历史。"
            />
          ) : (
            operations.tiers.map((t) => (
              <article className="studio-panel tier-preview" key={t.id}>
                <h3>{t.name}</h3>
                <strong>
                  {formatMoney(t.priceCents)} / {t.days} 天
                </strong>
                <p>{t.rights}</p>
                <StatusChip tone={t.enabled ? 'success' : 'warning'}>
                  {t.enabled ? '启用' : '停用'}
                </StatusChip>
                {operations.capabilities.membershipWrite ? (
                  <button
                    type="button"
                    className="studio-button"
                    onClick={() => {
                      setTier({ ...t });
                      setReason('');
                      setConfirmed(false);
                      setEditing(true);
                    }}
                  >
                    编辑 {t.name}
                  </button>
                ) : null}
              </article>
            ))
          )}
        </section>
        <aside className="studio-panel">
          <h2>{editing ? '编辑会员等级' : '规则与用户权益分开'}</h2>
          {editing ? (
            <form onSubmit={(event) => void save(event)}>
              <label>
                等级名称
                <input
                  aria-label="等级名称"
                  required
                  maxLength={40}
                  value={tier.name}
                  onChange={(e) => {
                    setTier({ ...tier, name: e.target.value });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                价格（元）
                <input
                  aria-label="等级价格"
                  type="number"
                  min={0}
                  max={100000}
                  step="0.01"
                  value={tier.priceCents / 100}
                  onChange={(e) => {
                    setTier({ ...tier, priceCents: Math.round(Number(e.target.value) * 100) });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                有效期（天）
                <input
                  aria-label="等级有效期"
                  type="number"
                  min={1}
                  max={3650}
                  value={tier.days}
                  onChange={(e) => {
                    setTier({ ...tier, days: Number(e.target.value) });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                权益说明
                <textarea
                  aria-label="等级权益"
                  required
                  maxLength={120}
                  value={tier.rights}
                  onChange={(e) => {
                    setTier({ ...tier, rights: e.target.value });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                启用等级
                <input
                  aria-label="启用会员等级"
                  type="checkbox"
                  checked={tier.enabled}
                  onChange={(e) => {
                    setTier({ ...tier, enabled: e.target.checked });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                等级排序
                <input
                  aria-label="等级排序"
                  type="number"
                  min={0}
                  max={10000}
                  value={tier.sortOrder}
                  onChange={(e) => {
                    setTier({ ...tier, sortOrder: Number(e.target.value) });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                折扣比例（百分比）
                <input
                  aria-label="会员折扣比例"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={tier.discountBps / 100}
                  onChange={(e) => {
                    setTier({ ...tier, discountBps: Math.round(Number(e.target.value) * 100) });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                积分倍率
                <input
                  aria-label="会员积分倍率"
                  type="number"
                  min={1}
                  max={10}
                  step="0.01"
                  value={tier.pointsMultiplierBps / 10000}
                  onChange={(e) => {
                    setTier({
                      ...tier,
                      pointsMultiplierBps: Math.round(Number(e.target.value) * 10000),
                    });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                测评权益 ID（逗号分隔）
                <input
                  aria-label="会员测评权益"
                  value={tier.testAccessIds.join(',')}
                  onChange={(e) => {
                    setTier({
                      ...tier,
                      testAccessIds: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                内容权益 ID（逗号分隔）
                <input
                  aria-label="会员内容权益"
                  value={tier.contentAccessIds.join(',')}
                  onChange={(e) => {
                    setTier({
                      ...tier,
                      contentAccessIds: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    });
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                操作原因
                <input
                  aria-label="会员规则操作原因"
                  required
                  minLength={2}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <label>
                <input
                  aria-label="确认会员规则变更"
                  type="checkbox"
                  required
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                确认更新此等级、权益和默认售卖方案
              </label>
              {error ? <p role="alert">{error}</p> : null}
              <button
                className="studio-button studio-button--primary"
                disabled={status.state === 'saving'}
                type="submit"
              >
                {status.state === 'saving' ? '保存中…' : '保存会员规则'}
              </button>
            </form>
          ) : (
            <>
              <p>
                等级规则不会自动覆盖用户已有权益。人工调整从 User 360 进入，并核对原因与目标等级。
              </p>
              <Link href="/users">查找用户 →</Link>
              <Link href="/members/products">查看已有会员商品 →</Link>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
const localDateTime = (value: string) => {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
export function SalePlanWorkspace() {
  const { operations, operationsCommand, status } = useStudioLive();
  const emptyPlan = (): NonNullable<OperationsCommand['plan']> => ({
    id: '',
    tierId: '',
    priceCents: 0,
    days: 30,
    enabled: true,
    startsAt: new Date().toISOString(),
    expiresAt: null,
  });
  const [plan, setPlan] = useState(emptyPlan);
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  useUnsavedWarning(editing && !!reason);
  if (!operations) return <p role="status">正在加载售卖方案…</p>;
  return (
    <div className="studio-page membership-workspace">
      <PageHeader
        eyebrow="营销中心 / 会员售卖方案"
        title="配置价格、周期和售卖窗口"
        description="每个方案复用正式 Product 与 Offer；已有订单快照和会员历史保留原有事实。"
        actions={
          operations.capabilities.membershipWrite ? (
            <button
              type="button"
              className="studio-button"
              onClick={() => {
                setPlan(emptyPlan());
                setReason('');
                setConfirmed(false);
                setEditing(true);
              }}
            >
              新建售卖方案
            </button>
          ) : undefined
        }
      />
      <OperationsEnvironmentBadge />
      <Link href="/members">返回会员等级与权益</Link>
      <div className="membership-layout">
        <section>
          {operations.plans.map((p) => (
            <article key={p.id} className="studio-panel">
              <h2>{operations.tiers.find((t) => t.id === p.tierId)?.name ?? p.tierId}</h2>
              <p>
                {formatMoney(p.priceCents)} / {p.days} 天 · {p.enabled ? '启用' : '停用'}
              </p>
              <p>
                {formatStudioDate(p.startsAt)} 至{' '}
                {p.expiresAt ? formatStudioDate(p.expiresAt) : '长期有效'}
              </p>
              {operations.capabilities.membershipWrite ? (
                <button
                  type="button"
                  className="studio-button"
                  onClick={() => {
                    setPlan({
                      id: p.id,
                      tierId: p.tierId,
                      priceCents: p.priceCents,
                      days: p.days,
                      enabled: p.enabled,
                      startsAt: p.startsAt,
                      expiresAt: p.expiresAt,
                    });
                    setReason('');
                    setConfirmed(false);
                    setEditing(true);
                  }}
                >
                  编辑售卖方案
                </button>
              ) : null}
            </article>
          ))}
          {!operations.plans.length ? (
            <EmptyState title="尚无售卖方案" description="先创建会员等级，再配置方案。" />
          ) : null}
        </section>
        {editing ? (
          <form
            className="studio-panel"
            onSubmit={(e) => {
              e.preventDefault();
              setError('');
              void operationsCommand({ action: 'savePlan', plan, text: reason, confirmed })
                .then(() => {
                  setEditing(false);
                  setReason('');
                })
                .catch((e) => setError(e instanceof Error ? e.message : '保存失败'));
            }}
          >
            <h2>{plan.id ? '编辑售卖方案' : '新建售卖方案'}</h2>
            <label>
              所属等级
              <select
                aria-label="方案所属等级"
                required
                disabled={!!plan.id}
                value={plan.tierId}
                onChange={(e) => setPlan({ ...plan, tierId: e.target.value })}
              >
                <option value="">请选择</option>
                {operations.tiers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              价格（元）
              <input
                aria-label="方案价格"
                type="number"
                required
                min={0}
                max={100000}
                step="0.01"
                value={plan.priceCents / 100}
                onChange={(e) =>
                  setPlan({ ...plan, priceCents: Math.round(Number(e.target.value) * 100) })
                }
              />
            </label>
            <label>
              周期（天）
              <input
                aria-label="方案周期"
                type="number"
                required
                min={1}
                max={3650}
                value={plan.days}
                onChange={(e) => setPlan({ ...plan, days: Number(e.target.value) })}
              />
            </label>
            <label>
              售卖生效时间
              <input
                aria-label="方案生效时间"
                type="datetime-local"
                required
                value={localDateTime(plan.startsAt)}
                onChange={(e) => {
                  if (e.target.value)
                    setPlan({ ...plan, startsAt: new Date(e.target.value).toISOString() });
                }}
              />
            </label>
            <label>
              售卖失效时间（可留空）
              <input
                aria-label="方案失效时间"
                type="datetime-local"
                value={plan.expiresAt ? localDateTime(plan.expiresAt) : ''}
                onChange={(e) =>
                  setPlan({
                    ...plan,
                    expiresAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                  })
                }
              />
            </label>
            <label>
              <input
                aria-label="启用售卖方案"
                type="checkbox"
                checked={plan.enabled}
                onChange={(e) => setPlan({ ...plan, enabled: e.target.checked })}
              />
              启用方案
            </label>
            <label>
              操作原因
              <input
                aria-label="售卖方案操作原因"
                required
                minLength={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <label>
              <input
                aria-label="确认售卖方案变更"
                type="checkbox"
                required
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              确认售卖方案变更
            </label>
            {error ? <p role="alert">{error}</p> : null}
            <button
              type="submit"
              className="studio-button studio-button--primary"
              disabled={status.state === 'saving'}
            >
              保存售卖方案
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
const userTabs = [
  ['overview', '概览'],
  ['results', '测评与结果'],
  ['member', '会员'],
  ['points', '积分'],
  ['orders', '订单'],
  ['payments', '支付'],
  ['support', '客服'],
  ['messages', '消息'],
  ['audit', '操作记录'],
] as const;
export function User360Workspace({ ownerKind, ownerId }: { ownerKind: string; ownerId: string }) {
  const { data, operations, operationsCommand, refreshOperations, status } = useStudioLive();
  const params = useSearchParams();
  const active = userTabs.some((t) => t[0] === params.get('tab')) ? params.get('tab')! : 'overview';
  const [detail, setDetail] = useState<StudioUserDetailDto | null>(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [tierId, setTierId] = useState('');
  const [planId, setPlanId] = useState('');
  const [membershipKind, setMembershipKind] =
    useState<NonNullable<OperationsCommand['membershipKind']>>('ADJUST');
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [sourceOrderId, setSourceOrderId] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const membershipRevision = operations?.memberships.find((m) => m.userId === ownerId)?.revision;
  useEffect(() => {
    const abort = new AbortController();
    if (ownerKind === 'user')
      void refreshOperations().catch((e) => setError(e instanceof Error ? e.message : '加载失败'));
    void fetch('/api/studio/users/' + ownerKind + '/' + encodeURIComponent(ownerId), {
      signal: abort.signal,
      cache: 'no-store',
    })
      .then(async (r) => {
        const v = await r.json();
        if (!r.ok) throw Error(v.message);
        setDetail(v.detail);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : '加载失败');
      });
    return () => abort.abort();
  }, [ownerKind, ownerId, membershipRevision, refreshOperations]);
  if (error)
    return (
      <div className="studio-page">
        <p role="alert">{error}</p>
        <button type="button" onClick={() => window.location.reload()}>
          重新加载
        </button>
      </div>
    );
  if (!detail || !operations || !data) return <p role="status">正在整理用户工作台…</p>;
  const u = operations.users.find((u) => u.id === ownerId && u.kind === ownerKind);
  const full = hasPermission(data.actor, 'USER', 'READ', 'ALL');
  const base = '/users/' + ownerKind + '/' + encodeURIComponent(ownerId);
  const conversations = operations.conversations.filter((c) => c.userId === ownerId);
  const membership = operations.memberships.find((m) => m.userId === ownerId);
  const member = operations.tiers.find((t) => t.id === membership?.tierId);
  const tabs = full
    ? userTabs
    : userTabs.filter((t) => ['overview', 'support', 'messages', 'audit'].includes(t[0]));
  return (
    <div className="studio-page user360-workspace">
      <header className="user360-object" aria-label="当前用户上下文">
        <div>
          <p>当前用户 · 用户中心 / User 360</p>
          <h1>{detail.summary.displayName ?? '本地用户'}</h1>
          <strong>用户号 {u?.number ?? '未映射'}</strong>
          <button
            className="studio-button"
            type="button"
            disabled={!u}
            onClick={() =>
              void navigator.clipboard
                .writeText(u?.number ?? '')
                .then(() => setCopied(true))
                .catch(() => setError('复制失败，请选中用户号复制。'))
            }
          >
            {copied ? '已复制用户号' : '复制用户号'}
          </button>
        </div>
        <div>
          <span>状态：{detail.summary.accountStatus}</span>
          {full ? (
            <>
              <span>会员：{member ? member.name + ' · ' + membership?.status : '暂无会员'}</span>
              <span>积分：{detail.summary.energyBalance ?? '未接入'} 能量</span>
            </>
          ) : (
            <span>必要用户摘要 · 按服务范围查看</span>
          )}
        </div>
        <Link href="/users">返回用户查找</Link>
      </header>
      <OperationsEnvironmentBadge />
      <nav className="preview-tabs" aria-label="User 360 Tab">
        {tabs.map(([id, label]) => (
          <Link
            aria-current={active === id ? 'page' : undefined}
            key={id}
            href={base + '?tab=' + id}
          >
            {label}
          </Link>
        ))}
      </nav>
      <section className="studio-panel user360-tab" role="tabpanel">
        <h2>{tabs.find((t) => t[0] === active)?.[1] ?? '当前岗位无权查看这个分区'}</h2>
        {active === 'overview' ? (
          <>
            <p>
              昵称：{detail.summary.displayName} · 最近活跃{' '}
              {formatStudioDate(detail.summary.lastActiveAt)}
            </p>
            {full ? (
              <>
                <div className="user360-facts">
                  <span>已完成测评 {detail.summary.completedTestCount ?? 0}</span>
                  <span>已有订单 {detail.orders.length}</span>
                  <span>
                    会员权益 {detail.entitlements.filter((e) => e.type === 'MEMBERSHIP').length}
                  </span>
                </div>
                <Link className="studio-button" href={base + '?tab=orders'}>
                  查看关联订单
                </Link>
                <Link className="studio-button" href={base + '?tab=member'}>
                  调整会员
                </Link>
                <Link className="studio-button" href={base + '?tab=support'}>
                  客服历史
                </Link>
              </>
            ) : (
              <p>当前坐席只显示必要账号信息与获准会话，画像、余额、财务和测评均不返回。</p>
            )}
          </>
        ) : null}
        {active === 'results' && full ? (
          <>
            <p>本地已有测评记录；不展示逐题答案。</p>
            {detail.lifecycle
              .filter((e) => e.type === 'TEST_COMPLETED' || e.type === 'RETAKE')
              .map((e) => (
                <p key={e.id}>
                  {'worldName' in e ? e.worldName : ''} ·{' '}
                  {'identityName' in e ? e.identityName : ''} · {formatStudioDate(e.occurredAt)}
                </p>
              ))}
            {!detail.profile.available ? (
              <p>暂无足够样本。</p>
            ) : (
              <p>
                阶段记录 {detail.profile.checkpointCount} 条 · 世界覆盖{' '}
                {detail.profile.exploredWorldCount}
              </p>
            )}
          </>
        ) : null}
        {active === 'member' && full ? (
          <>
            <p>
              已有会员权益：{detail.entitlements.filter((e) => e.type === 'MEMBERSHIP').length}{' '}
              条。会员等级：{member?.name ?? '暂无会员'}
            </p>
            {operations.capabilities.membershipWrite ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setConfirm(true);
                }}
              >
                <label>
                  目标会员等级
                  <select
                    aria-label="目标会员等级"
                    required
                    value={tierId}
                    onChange={(e) => {
                      setTierId(e.target.value);
                      setPlanId('');
                    }}
                  >
                    <option value="">请选择</option>
                    {operations.tiers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  变更类型
                  <select
                    aria-label="会员变更类型"
                    value={membershipKind}
                    onChange={(e) =>
                      setMembershipKind(
                        e.target.value as NonNullable<OperationsCommand['membershipKind']>,
                      )
                    }
                  >
                    <option value="ADJUST">人工调整</option>
                    <option value="GRANT">首次授予</option>
                    <option value="RENEW">续期</option>
                    <option value="UPGRADE">升级</option>
                    <option value="DOWNGRADE">降级</option>
                  </select>
                </label>
                <label>
                  售卖方案
                  <select
                    aria-label="会员调整方案"
                    value={planId}
                    onChange={(e) => setPlanId(e.target.value)}
                  >
                    <option value="">默认有效方案</option>
                    {operations.plans
                      .filter((p) => p.tierId === tierId && p.enabled)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {formatMoney(p.priceCents)} / {p.days} 天
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  生效时间（留空采用当前时间）
                  <input
                    aria-label="会员生效时间"
                    type="datetime-local"
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                  />
                </label>
                <label>
                  失效时间（留空按方案计算）
                  <input
                    aria-label="会员失效时间"
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                  />
                </label>
                <label>
                  来源订单（可留空，须为此用户同方案已支付订单）
                  <input
                    aria-label="会员来源订单"
                    value={sourceOrderId}
                    onChange={(e) => setSourceOrderId(e.target.value)}
                  />
                </label>
                <label>
                  调整原因
                  <textarea
                    aria-label="会员调整原因"
                    required
                    minLength={2}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <button type="submit" className="studio-button studio-button--primary">
                  核对会员调整
                </button>
              </form>
            ) : null}
            <h3>会员变更历史</h3>
            <ol className="preview-timeline">
              {operations.adjustments
                .filter((a) => a.userId === ownerId)
                .map((a, i) => (
                  <li key={a.at + i}>
                    {formatStudioDate(a.at)} · {a.kind} · {a.operator} · {a.reason}
                    <details>
                      <summary>变更前后</summary>
                      <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                        {JSON.stringify({ before: a.before, after: a.after }, null, 2)}
                      </pre>
                    </details>
                  </li>
                ))}
            </ol>
            {!operations.adjustments.some((a) => a.userId === ownerId) ? (
              <p>暂无会员变更记录。</p>
            ) : null}
          </>
        ) : null}
        {active === 'points' && full ? (
          <>
            <p>当前真实能量：{detail.summary.energyBalance ?? '未接入'}</p>
            {detail.rewards.map((r) => (
              <p key={r.id}>
                {r.reason} · {r.amount}
              </p>
            ))}
            <Link href="/marketing/rewards">积分与奖励规则 →</Link>
          </>
        ) : null}
        {(active === 'orders' || active === 'payments') && full ? (
          <>
            <p>沿订单 → 支付 → 退款处理，返回时保留当前用户与 Tab。</p>
            {operations.orders
              .filter((o) => o.userHref?.split('?')[0] === base)
              .map((o) => (
                <Link
                  className="search-result-row"
                  key={o.id}
                  href={
                    '/orders/' +
                    encodeURIComponent(o.id) +
                    '?from=' +
                    encodeURIComponent(base + '?tab=' + active)
                  }
                >
                  <strong>{o.title}</strong>
                  <span>
                    {o.id} · {formatMoney(o.amountCents)}
                  </span>
                  <span>{o.status} →</span>
                </Link>
              ))}
            {!detail.orders.length ? <p>暂无订单记录。</p> : null}
          </>
        ) : null}
        {active === 'support' || active === 'messages' ? (
          <>
            <p>客服消息为正式隔离业务记录；未启用用户互聊。内部备注不会混入给用户的回复。</p>
            {conversations.map((c) => (
              <article key={c.id}>
                <Link
                  href={
                    '/support?conversation=' +
                    encodeURIComponent(c.id) +
                    '&from=' +
                    encodeURIComponent(base + '?tab=' + active)
                  }
                >
                  {c.id} · {c.subject} · {c.status}
                </Link>
                {c.messages
                  .filter((m) => active === 'support' || m.kind !== 'note')
                  .map((m) => (
                    <p className={m.kind === 'note' ? 'internal-note' : ''} key={m.id}>
                      {m.kind === 'note' ? '内部备注（不发用户）：' : ''}
                      {m.text}
                    </p>
                  ))}
              </article>
            ))}
            {!conversations.length ? <p>当前授权范围内暂无客服会话。</p> : null}
          </>
        ) : null}
        {active === 'audit' ? (
          <ol className="preview-timeline">
            {operations.audit
              .filter(
                (a) => a.entityId === ownerId || conversations.some((c) => c.id === a.entityId),
              )
              .map((a) => (
                <li key={a.requestId + a.entityId}>
                  {formatStudioDate(a.at)} · {a.action} · {a.operator} · {a.reason}
                </li>
              ))}
            {detail.lifecycle.map((e) => (
              <li key={e.id}>
                {formatStudioDate(e.occurredAt)} · {e.type}
              </li>
            ))}
            {conversations.flatMap((c) =>
              c.history.map((h, i) => (
                <li key={c.id + i}>
                  正式隔离业务记录 · {h.at} · {h.action}
                </li>
              )),
            )}
          </ol>
        ) : null}
      </section>
      {confirm ? (
        <div className="preview-confirm" role="dialog" aria-modal="true" aria-label="核对会员调整">
          <h2>核对会员调整</h2>
          <p>
            用户号 {u?.number} · 目标：{operations.tiers.find((t) => t.id === tierId)?.name}
          </p>
          <p>原因：{reason}</p>
          <p>确认后会更新会员状态和相应权益，并保留变更前后记录及操作原因。</p>
          <button
            className="studio-button studio-button--primary"
            disabled={status.state === 'saving'}
            onClick={() =>
              void operationsCommand({
                action: 'adjustMember',
                id: ownerId,
                target: tierId,
                membershipKind,
                ...(planId ? { planId } : {}),
                ...(startsAt ? { startsAt: new Date(startsAt).toISOString() } : {}),
                ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
                ...(sourceOrderId.trim() ? { sourceOrderId: sourceOrderId.trim() } : {}),
                text: reason,
                confirmed: true,
              })
                .then(() => setConfirm(false))
                .catch(() => undefined)
            }
            type="button"
          >
            确认调整会员
          </button>
          <button
            className="studio-button studio-button--tertiary"
            type="button"
            onClick={() => setConfirm(false)}
          >
            取消
          </button>
        </div>
      ) : null}
    </div>
  );
}
export function ContentWorkbench() {
  const { data, operations, operationsCommand, status } = useStudioLive();
  const [selected, setSelected] = useState('');
  if (!data || !operations) return <p role="status">正在加载内容工作台…</p>;
  const tests = data.snapshot.tests.filter((t) => {
    const world = data.snapshot.worlds.find((w) => w.id === t.worldId);
    return !!world && isEditableStudioWorld(world);
  });
  const test = tests.find((t) => t.slug === selected) ?? tests[0];
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="内容运营 / 非冻结草稿"
        title="内容工作台"
        description="从左侧选择内容，在右侧编辑、保存与检查。F3 冻结内容不可编辑。"
      />
      <div className="content-preview-layout">
        <aside className="studio-panel">
          <h2>内容树</h2>
          {tests.map((t) => (
            <button
              key={t.id}
              className="studio-button"
              aria-pressed={t.id === test?.id}
              type="button"
              onClick={() => {
                if (confirmUnsavedNavigation()) setSelected(t.slug);
              }}
            >
              {t.name}
            </button>
          ))}
          <Link href="/worlds">查看所有世界</Link>
          <Link href="/publications">待发布与版本</Link>
        </aside>
        <section>
          {test ? (
            <>
              <TestEditorView key={test.id} routeSlug={test.slug} />
              <div className="studio-panel">
                <h2>提交发布核对</h2>
                <p>
                  当前修订 r{test.revision} · 阻断项{' '}
                  {data.validations[test.id]?.blockers.length ?? '未校验'}
                  。提交只进入本地交接队列，发布前检查继续使用已有规则。
                </p>
                <Link href={'/validation?testId=' + encodeURIComponent(test.id)}>查看发布检查</Link>
                {operations.capabilities.contentSubmit ? (
                  <button
                    className="studio-button"
                    type="button"
                    disabled={
                      status.state === 'saving' ||
                      operations.submissions.some(
                        (s) => s.testId === test.id && s.revision === test.revision,
                      )
                    }
                    onClick={() =>
                      void operationsCommand({
                        action: 'submitContent',
                        id: test.id,
                        text: '内容已保存并检查，提交发布前核对',
                        confirmed: window.confirm('确认提交当前草稿修订到发布核对队列？'),
                      }).catch(() => undefined)
                    }
                  >
                    提交当前修订发布核对
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <EmptyState
              title="没有可编辑的非冻结草稿"
              description="准备隔离内容样例后再体验编辑；不会使用 F3 冻结稿作为编辑对象。"
            />
          )}
        </section>
      </div>
    </div>
  );
}
export function PublicationReview({ validation = false }: { validation?: boolean }) {
  const { operations } = useStudioLive();
  const params = useSearchParams();
  const id = params.get('testId') ?? operations?.submissions[0]?.testId;
  return (
    <div className="studio-page">
      <OperationsEnvironmentBadge />
      {!validation ? (
        <section className="studio-panel">
          <h1>待发布核对</h1>
          {operations?.submissions.length ? (
            operations.submissions.map((s) => (
              <Link
                className="search-result-row"
                key={s.testId + s.revision}
                href={'/validation?testId=' + encodeURIComponent(s.testId)}
              >
                <strong>
                  {s.name} · r{s.revision}
                </strong>
                <span>{s.submittedBy} → 发布前检查</span>
              </Link>
            ))
          ) : (
            <p>暂无提交；由 Editor 在内容工作台提交当前修订。</p>
          )}
          <PublicationsView />
        </section>
      ) : (
        <ValidationView key={id} selectedTestId={id} localPreview />
      )}
    </div>
  );
}

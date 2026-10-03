'use client';

import Link from 'next/link';
import { hasPermission } from '@answer-mystery/domain/studio-authoring';
import { useStudioLive } from './studio-live-context';
import { useEffect, useState, type FormEvent } from 'react';
import type {
  StudioUserDetailDto as StudioUserDetail,
  StudioUserSummaryDto,
} from '@answer-mystery/application';
import { EmptyState, PageHeader, StatusChip } from './studio-ui';
import {
  LIFECYCLE_EVENT_LABELS,
  ENTITLEMENT_TYPE_LABELS,
  LIFECYCLE_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PROFILE_CHANGE_LABELS,
  PROFILE_CONFIDENCE_LABELS,
  formatMoney,
  formatStudioDate,
} from './product-language';

interface DirectoryResponse {
  readonly ok: true;
  readonly entries: readonly StudioUserSummaryDto[];
  readonly total: number;
}

interface DetailResponse {
  readonly ok: true;
  readonly detail: StudioUserDetail;
}

async function studioJson<T>(response: Response | Promise<Response>): Promise<T> {
  const resolved = await response;
  const value = (await resolved.json()) as T & { message?: string };
  if (!resolved.ok) throw new Error(value.message ?? '用户数据暂时无法读取。');
  return value;
}

function profileConfidence(value: string | null | undefined): string {
  if (!value) return '还没有形成阶段画像';
  return PROFILE_CONFIDENCE_LABELS[value] ?? '画像正在丰富';
}

function userName(entry: StudioUserSummaryDto): string {
  if (entry.displayName) return entry.displayName;
  return entry.lifecycleStatus === 'GUEST' ? '未注册游客' : '答案秘境用户';
}

function recordTypeLabel(value: string): string {
  return value === 'anonymous' ? '游客记录' : '账号记录';
}

function accountStatusLabel(value: string): string {
  const labels: Readonly<Record<string, string>> = {
    active: '正常',
    ACTIVE: '正常',
    disabled: '已停用',
    DISABLED: '已停用',
    locked: '已锁定',
    LOCKED: '已锁定',
  };
  return labels[value] ?? '需人工查看';
}

export function UserDirectoryView() {
  const { data: studio, operations } = useStudioLive();
  const fullAccess = !!studio && hasPermission(studio.actor, 'USER', 'READ', 'ALL');
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [status, setStatus] = useState<'ALL' | 'GUEST' | 'REGISTERED'>('ALL');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ status, limit: '50', offset: '0' });
    if (submittedQuery) params.set('query', submittedQuery);
    void studioJson<DirectoryResponse>(
      fetch(`/api/studio/users?${params.toString()}`, {
        cache: 'no-store',
        signal: controller.signal,
      }),
    )
      .then(setData)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        setError(reason instanceof Error ? reason.message : '用户数据暂时无法读取。');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [status, submittedQuery, reload]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setSubmittedQuery(query.trim());
    if (submittedQuery === query.trim()) setReload((value) => value + 1);
  };

  return (
    <div className="studio-page user-directory-page">
      <PageHeader
        eyebrow="用户经营"
        title="用户"
        description={
          fullAccess
            ? '在同一工作台查看账户、测评结果、会员权益、积分与订单。这里不会展示逐题回答、密码或登录信息。'
            : '查看授权范围内的基础账号信息，支持按昵称、登录名和注册状态查找。'
        }
      />
      {!fullAccess ? (
        <p className="privacy-boundary" role="note">
          当前角色不可查看测评、画像、余额、奖励和订单信息；未展示不代表没有记录。
        </p>
      ) : null}
      <form className="user-directory-filters" onSubmit={submit} role="search">
        <label>
          <span>搜索用户</span>
          <input
            maxLength={80}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="昵称或登录名"
            type="search"
            value={query}
          />
        </label>
        <label>
          <span>用户状态</span>
          <select
            onChange={(event) => {
              setLoading(true);
              setError('');
              setStatus(event.target.value as typeof status);
            }}
            value={status}
          >
            <option value="ALL">全部用户</option>
            <option value="REGISTERED">已注册</option>
            <option value="GUEST">游客</option>
          </select>
        </label>
        <button className="studio-button studio-button--primary" type="submit">
          查找
        </button>
      </form>
      {error ? (
        <p className="user-center-error" role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setLoading(true);
              setError('');
              setReload((value) => value + 1);
            }}
            type="button"
          >
            重试
          </button>
        </p>
      ) : null}
      {loading ? (
        <p className="user-center-status" role="status">
          正在读取用户记录…
        </p>
      ) : null}
      {!loading && data?.entries.length === 0 ? (
        <EmptyState
          title={
            submittedQuery
              ? '没有找到匹配的用户'
              : status === 'REGISTERED'
                ? '暂时还没有注册用户'
                : '暂时还没有用户记录'
          }
          description={
            submittedQuery
              ? '可以换一个昵称或登录名再试。'
              : status === 'REGISTERED'
                ? '当前筛选范围内没有注册账户，可以调整状态或搜索条件。'
                : '当前筛选条件下没有用户记录，可以调整筛选或搜索条件。'
          }
        />
      ) : null}
      {data?.entries.length ? (
        <>
          <p className="user-directory-result" role="status">
            共 {data.total} 条记录，当前显示 {data.entries.length} 条。
          </p>
          <div className="user-directory-table-wrap">
            <table className="user-directory-table">
              <caption>答案秘境用户列表</caption>
              <thead>
                <tr>
                  <th>用户</th>
                  <th>状态</th>
                  <th>首次出现</th>
                  <th>最近活跃</th>
                  {fullAccess ? (
                    <>
                      <th>探索</th>
                      <th>最近结果</th>
                      <th>画像</th>
                      <th>经营关系</th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {data.entries.map((entry) => (
                  <tr key={`${entry.ownerKind}:${entry.ownerId}`}>
                    <th scope="row">
                      <Link href={`/users/${entry.ownerKind}/${encodeURIComponent(entry.ownerId)}`}>
                        {userName(entry)}
                        <span className="link-detail-hint">查看用户 →</span>
                      </Link>
                      <small>
                        {operations?.users.find((u) => u.id === entry.ownerId)?.number
                          ? '用户号 ' +
                            operations.users.find((u) => u.id === entry.ownerId)?.number +
                            ' · '
                          : ''}
                        {entry.loginName
                          ? `登录名：${entry.loginName}`
                          : entry.lifecycleStatus === 'REGISTERED'
                            ? '登录名未设置'
                            : '尚未创建账号'}
                      </small>
                    </th>
                    <td>
                      <StatusChip
                        tone={entry.lifecycleStatus === 'REGISTERED' ? 'success' : 'neutral'}
                      >
                        {LIFECYCLE_STATUS_LABELS[entry.lifecycleStatus]}
                      </StatusChip>
                      {fullAccess && entry.claimedGuestCount ? (
                        <small>{entry.claimedGuestCount} 条游客记录已归档</small>
                      ) : null}
                    </td>
                    <td>
                      {formatStudioDate(entry.firstSeenAt)}
                      {entry.registeredAt ? (
                        <small>注册于 {formatStudioDate(entry.registeredAt)}</small>
                      ) : null}
                    </td>
                    <td>{formatStudioDate(entry.lastActiveAt)}</td>
                    {fullAccess ? (
                      <>
                        <td>
                          {entry.completedWorldCount} 个秘境
                          <small>{entry.completedTestCount} 次完成</small>
                        </td>
                        <td>
                          {entry.recentWorldName ?? '尚无完成记录'}
                          <small>{entry.recentIdentityName ?? entry.recentTestName ?? '—'}</small>
                        </td>
                        <td>{profileConfidence(entry.profileConfidence)}</td>
                        <td>
                          {entry.energyBalance} 能量
                          <small>
                            {entry.paidOrderCount
                              ? `${entry.paidOrderCount} 笔已完成订单`
                              : '暂无已完成订单'}{' '}
                            · {entry.invitedCount} 位有效邀请
                          </small>
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function UserDetailView({
  ownerKind,
  ownerId,
}: {
  readonly ownerKind: string;
  readonly ownerId: string;
}) {
  const { data: studio } = useStudioLive();
  const fullAccess = !!studio && hasPermission(studio.actor, 'USER', 'READ', 'ALL');
  const [data, setData] = useState<StudioUserDetail | null>(null);
  const [observedAt, setObservedAt] = useState(0);
  const invalidOwnerKind = ownerKind !== 'anonymous' && ownerKind !== 'user';
  const [error, setError] = useState(invalidOwnerKind ? '用户类型不正确。' : '');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (ownerKind !== 'anonymous' && ownerKind !== 'user') return;
    const controller = new AbortController();
    void studioJson<DetailResponse>(
      fetch(`/api/studio/users/${ownerKind}/${encodeURIComponent(ownerId)}`, {
        cache: 'no-store',
        signal: controller.signal,
      }),
    )
      .then((value) => {
        setData(value.detail);
        setObservedAt(Date.now());
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        setError(reason instanceof Error ? reason.message : '用户详情暂时无法读取。');
      });
    return () => controller.abort();
  }, [ownerId, ownerKind, retry]);

  if (error) {
    return (
      <div className="studio-page">
        <EmptyState
          title="用户详情暂时无法读取"
          description={error}
          action={
            <button
              className="studio-button"
              onClick={() => {
                setError('');
                setRetry((value) => value + 1);
              }}
              type="button"
            >
              重试
            </button>
          }
        />
      </div>
    );
  }
  if (!data)
    return (
      <div className="studio-page">
        <p role="status">正在整理用户生命周期…</p>
      </div>
    );
  const { summary, profile } = data;

  return (
    <div className="studio-page user-detail-page">
      <PageHeader
        eyebrow={`${LIFECYCLE_STATUS_LABELS[summary.lifecycleStatus]} / 用户生命周期`}
        title={userName(summary)}
        description={
          summary.lifecycleStatus === 'REGISTERED'
            ? `账号 ${summary.loginName ?? '已建立'} · 最近活跃 ${formatStudioDate(summary.lastActiveAt)}`
            : `首次出现于 ${formatStudioDate(summary.firstSeenAt)} · 尚未创建账号`
        }
        actions={
          <Link className="studio-button" href="/users">
            返回用户列表
          </Link>
        }
      />
      {!fullAccess ? (
        <p className="privacy-boundary" role="note">
          当前角色不可查看测评、画像、余额、奖励和订单信息；未展示不代表没有记录。
        </p>
      ) : null}
      <nav className="user-detail-sections" aria-label="用户详情分区">
        {fullAccess ? (
          <>
            <a href="#overview">概览</a>
            <a href="#history">测评与结果</a>
            <a href="#profile">人格档案</a>
            <a href="#benefits">积分与权益</a>
            <a href="#orders">订单</a>
            <a href="#payments">支付</a>
          </>
        ) : (
          <a href="#benefits">使用权益</a>
        )}
        <a href="#account">账户信息</a>
        <a href="#membership">会员状态</a>
        <a href="#support-notes">客服备注</a>
        <a href="#timeline">操作与事件记录</a>
      </nav>
      {fullAccess ? (
        <>
          <section className="user-detail-overview" id="overview">
            <article>
              <span>完成探索</span>
              <strong>{summary.completedTestCount}</strong>
              <p>{summary.completedWorldCount} 个不同秘境</p>
            </article>
            <article>
              <span>画像丰富程度</span>
              <strong>{profileConfidence(profile.profileConfidence)}</strong>
              <p>{profile.checkpointCount} 条阶段记录</p>
            </article>
            <article>
              <span>秘境能量</span>
              <strong>{summary.energyBalance}</strong>
              <p>{data.rewards.length} 条真实变动</p>
            </article>
            <article>
              <span>订单</span>
              <strong>{summary.orderCount}</strong>
              <p>{summary.paidOrderCount} 笔已完成</p>
            </article>
          </section>

          <section className="user-detail-panel" id="history">
            <div className="user-detail-panel__heading">
              <div>
                <span className="section-kicker">探索历史</span>
                <h2>完成过什么</h2>
              </div>
              <strong>{summary.completedTestCount} 次</strong>
            </div>
            {data.lifecycle.some(
              (event) => event.type === 'TEST_COMPLETED' || event.type === 'RETAKE',
            ) ? (
              <div className="user-history-grid">
                {data.lifecycle.flatMap((event) =>
                  event.type === 'TEST_COMPLETED' || event.type === 'RETAKE'
                    ? [
                        <article key={event.id}>
                          <StatusChip tone={event.type === 'RETAKE' ? 'warning' : 'success'}>
                            {event.type === 'RETAKE' ? '再次测试' : '完成探索'}
                          </StatusChip>
                          <h3>{event.worldName}</h3>
                          <p>当时得到：{event.identityName}</p>
                          <time>{formatStudioDate(event.occurredAt)}</time>
                        </article>,
                      ]
                    : [],
                )}
              </div>
            ) : (
              <p className="human-empty">这位用户还没有完成任何秘境。</p>
            )}
          </section>

          <section className="user-detail-panel" id="profile">
            <div className="user-detail-panel__heading">
              <div>
                <span className="section-kicker">人格档案</span>
                <h2>此刻看到的阶段倾向</h2>
              </div>
              <StatusChip tone={profile.available ? 'success' : 'neutral'}>
                {profile.available ? '已有画像' : '样本不足'}
              </StatusChip>
            </div>
            {profile.available ? (
              <div className="user-profile-summary">
                <div>
                  <span>探索范围</span>
                  <strong>
                    {profile.exploredWorldCount} 个世界 · {profile.completedTestFamilyCount}{' '}
                    个测试系列
                  </strong>
                </div>
                <div>
                  <span>画像丰富程度</span>
                  <strong>{profileConfidence(profile.profileConfidence)}</strong>
                </div>
                <div>
                  <span>最近变化</span>
                  <strong>
                    {profile.overallChange
                      ? (PROFILE_CHANGE_LABELS[profile.overallChange] ?? '变化正在积累')
                      : '还没有足够的前后记录'}
                  </strong>
                </div>
                <div>
                  <span>最近角色</span>
                  <strong>
                    {profile.recentIdentities.length
                      ? profile.recentIdentities
                          .map((entry) => `${entry.worldName} · ${entry.displayName}`)
                          .join(' / ')
                      : '尚无'}
                  </strong>
                </div>
                <p>这是一段时间内的阶段性观察，不是诊断、医学结论或永久人格判断。</p>
              </div>
            ) : (
              <p className="human-empty">完成更多不同秘境后，系统才会逐步形成阶段画像。</p>
            )}
          </section>
        </>
      ) : null}
      <section className="user-detail-panel" id="benefits">
        <div className="user-detail-panel__heading">
          <div>
            <span className="section-kicker">{fullAccess ? '权益与奖励' : '使用权益'}</span>
            <h2>{fullAccess ? '能量与使用权益' : '当前可查看的使用权益'}</h2>
          </div>
        </div>
        <div className="user-benefit-columns">
          {fullAccess ? (
            <div>
              <h3>能量记录</h3>
              {data.rewards.length ? (
                <ol>
                  {data.rewards.map((reward) => (
                    <li key={reward.id}>
                      <span>{reward.reason}</span>
                      <strong>
                        {reward.amount > 0 ? '+' : ''}
                        {reward.amount}
                      </strong>
                      <time>{formatStudioDate(reward.createdAt)}</time>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>暂无能量变动。</p>
              )}
            </div>
          ) : null}
          <div>
            <h3>使用权益</h3>
            {data.entitlements.length ? (
              <ol>
                {data.entitlements.map((entry) => (
                  <li key={entry.id}>
                    <span>
                      {ENTITLEMENT_TYPE_LABELS[
                        entry.type as keyof typeof ENTITLEMENT_TYPE_LABELS
                      ] ?? '使用权益'}
                    </span>
                    <strong>
                      {entry.revokedAt ||
                      (entry.expiresAt && Date.parse(entry.expiresAt) <= observedAt)
                        ? '已结束'
                        : '可使用'}
                    </strong>
                    <time>
                      {entry.expiresAt ? `有效至 ${formatStudioDate(entry.expiresAt)}` : '长期有效'}
                    </time>
                  </li>
                ))}
              </ol>
            ) : (
              <p>暂无单独权益。</p>
            )}
          </div>
        </div>
      </section>

      {fullAccess ? (
        <section className="user-detail-panel" id="orders">
          <div className="user-detail-panel__heading">
            <div>
              <span className="section-kicker">订单</span>
              <h2>购买记录</h2>
            </div>
          </div>
          {data.orders.length ? (
            <div className="user-orders-list">
              {data.orders.map((order) => (
                <article key={order.id}>
                  <div>
                    <strong>{order.title}</strong>
                    <span>{formatMoney(order.amountCents, order.currency)}</span>
                  </div>
                  <StatusChip tone={order.status === 'PAID' ? 'success' : 'neutral'}>
                    {ORDER_STATUS_LABELS[order.status as keyof typeof ORDER_STATUS_LABELS] ??
                      order.status}
                  </StatusChip>
                  <time>{formatStudioDate(order.createdAt)}</time>
                </article>
              ))}
            </div>
          ) : (
            <p className="human-empty">暂无订单。</p>
          )}
        </section>
      ) : null}
      <section className="user-detail-panel" id="membership">
        <h2>会员状态</h2>
        <p>会员等级：尚未接入。当前状态依据已发放的会员使用权益判断。</p>
        {data.entitlements.filter((entry) => entry.type === 'MEMBERSHIP').length ? (
          <ul>
            {data.entitlements
              .filter((entry) => entry.type === 'MEMBERSHIP')
              .map((entry) => (
                <li key={entry.id}>
                  会员使用权益 ·{' '}
                  {entry.revokedAt || (entry.expiresAt && Date.parse(entry.expiresAt) <= observedAt)
                    ? '已结束'
                    : '有效'}{' '}
                  · {entry.expiresAt ? `有效至 ${formatStudioDate(entry.expiresAt)}` : '长期有效'}
                </li>
              ))}
          </ul>
        ) : (
          <p className="human-empty">当前可查看记录中暂无会员权益。</p>
        )}
      </section>
      {fullAccess ? (
        <section className="user-detail-panel" id="payments">
          <h2>支付记录</h2>
          <p className="human-empty">
            正式渠道支付明细尚未接入。上方订单状态不能代替渠道付款或结算凭证。
          </p>
        </section>
      ) : null}
      <section className="user-detail-panel" id="support-notes">
        <h2>客服备注</h2>
        <p className="human-empty">客服备注存储与工单尚未接入。当前无法新增、修改或代用户操作。</p>
      </section>
      <section className="user-detail-panel" id="account">
        <div className="user-detail-panel__heading">
          <div>
            <span className="section-kicker">账户信息</span>
            <h2>账号与归档关系</h2>
          </div>
        </div>
        <dl className="user-account-facts">
          <div>
            <dt>状态</dt>
            <dd>{LIFECYCLE_STATUS_LABELS[summary.lifecycleStatus]}</dd>
          </div>
          <div>
            <dt>昵称</dt>
            <dd>{summary.displayName ?? '未设置'}</dd>
          </div>
          <div>
            <dt>登录名</dt>
            <dd>{summary.loginName ?? '未创建账号'}</dd>
          </div>
          <div>
            <dt>账户状态</dt>
            <dd>{accountStatusLabel(summary.accountStatus)}</dd>
          </div>
          {fullAccess ? (
            <div>
              <dt>游客记录归档</dt>
              <dd>
                {summary.claimedGuestCount
                  ? `${summary.claimedGuestCount} 条已安全归档`
                  : '没有归档记录'}
              </dd>
            </div>
          ) : null}
          <div>
            <dt>注册时间</dt>
            <dd>{formatStudioDate(summary.registeredAt)}</dd>
          </div>
        </dl>
        <details className="user-technical-details">
          <summary>记录信息（仅排查问题时查看）</summary>
          <dl>
            <div>
              <dt>记录类型</dt>
              <dd>{recordTypeLabel(summary.ownerKind)}</dd>
            </div>
            <div>
              <dt>记录编号</dt>
              <dd>{summary.ownerId}</dd>
            </div>
            <div>
              <dt>账户状态</dt>
              <dd>{accountStatusLabel(summary.accountStatus)}</dd>
            </div>
          </dl>
        </details>
        <p className="privacy-boundary">
          隐私边界：此页面没有读取逐题回答、密码、密码哈希、会话令牌、令牌哈希或安全密钥。
        </p>
      </section>

      <section className="user-detail-panel" id="timeline">
        <div className="user-detail-panel__heading">
          <div>
            <span className="section-kicker">操作与事件记录</span>
            <h2>真实发生过的事件</h2>
          </div>
          <strong>{data.lifecycle.length} 条</strong>
        </div>
        <p>已接入账户与使用事件；客服人工操作记录尚未接入。</p>
        <ol className="user-lifecycle-timeline">
          {data.lifecycle.map((event) => (
            <li key={event.id}>
              <time>{formatStudioDate(event.occurredAt)}</time>
              <div>
                <strong>{LIFECYCLE_EVENT_LABELS[event.type]}</strong>
                <p>{lifecycleDescription(event)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function lifecycleDescription(event: StudioUserDetail['lifecycle'][number]): string {
  if (event.type === 'FIRST_SEEN') return '第一次留下账户活动记录。';
  if (event.type === 'REGISTERED') return '创建了可再次登录的账号。';
  if (event.type === 'TEST_COMPLETED' || event.type === 'RETAKE')
    return `${event.worldName} · 得到“${event.identityName}”结果。`;
  if (event.type === 'PROFILE_CHECKPOINT')
    return `阶段画像随真实探索记录更新，变化状态：${PROFILE_CHANGE_LABELS[event.overallChange] ?? '正在积累'}。`;
  if (event.type === 'CLAIM_CONTINUITY')
    return `${event.claimedAttemptCount} 次游客探索安全归档到这个账号。`;
  if ('label' in event) {
    if (event.type === 'REWARD')
      return `${event.label}：${event.value > 0 ? '+' : ''}${event.value} 能量。`;
    return `${event.label}：${formatMoney(event.value)}，${ORDER_STATUS_LABELS[event.status as keyof typeof ORDER_STATUS_LABELS] ?? event.status}。`;
  }
  return '这条真实生命周期记录已保留。';
}

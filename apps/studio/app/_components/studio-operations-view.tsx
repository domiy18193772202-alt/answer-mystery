'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { GrowthOperationsService } from '@answer-mystery/application';
import type { OperationsCommand } from '@answer-mystery/schemas';
import { useStudioLive } from './studio-live-context';
import { PageHeader } from './studio-ui';
import { OperationEditor } from './studio-operation-editor';

export type OperationsSnapshot = Awaited<ReturnType<GrowthOperationsService['snapshot']>> & {
  environment: string;
};
type Section = 'growth' | 'commerce' | 'analytics' | 'profiles';
const TITLES: Record<Section, string> = {
  growth: '增长与奖励',
  commerce: '商品与权益',
  analytics: '转化与回访',
  profiles: '阶段画像聚合',
};
const EVENT_LABELS: Record<string, string> = {
  landing_view: '进入产品',
  world_view: '查看世界',
  test_started: '开始测试',
  test_completed: '完成测试',
  result_viewed: '查看结果',
  save_archive_cta_viewed: '看见保存入口',
  identity_claimed: '保存到账号',
  returning_user: '再次回访',
  return: '今日跨日回访（完成上述链路）',
  share_created: '生成分享',
  share_opened: '打开分享',
  share_test_started: '开始探索',
  share_test_completed: '完成探索',
  referral_qualified: '有效邀请',
  share_claimed: '保存到账号',
};
const CONFIDENCE_LABELS: Record<string, string> = {
  LOW_OBSERVATION: '初次形成',
  GROWING: '正在丰富',
  MULTI_WORLD: '已有多个世界观察',
  ESTABLISHED: '画像逐渐稳定',
};

async function operationsRequest(
  body?: OperationsCommand,
): Promise<OperationsSnapshot | { revision: number }> {
  const response = await fetch(
    '/api/studio/operations',
    body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  );
  const payload = await response.json();
  if (!response.ok)
    throw new Error(payload.error?.message ?? payload.message ?? '运营数据请求失败，请重试。');
  return payload;
}
function Stats({ entries }: { entries: readonly (readonly [string, string | number])[] }) {
  return (
    <dl className="operations-stats">
      {entries.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="operations-panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
function percent(value: number | null) {
  return value === null ? '样本不足' : `${(value * 100).toFixed(1)}%`;
}

export function OperationsView({ section }: { section: Section }) {
  const { data: studio } = useStudioLive();
  const [data, setData] = useState<OperationsSnapshot | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<{
    action: OperationsCommand['action'];
    id: string | null;
  } | null>(null);
  const canWrite = !!studio && ['owner', 'admin', 'finance'].includes(studio.actor.role);
  const refresh = useCallback(async () => {
    try {
      setData((await operationsRequest()) as OperationsSnapshot);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取失败。');
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  const save = async (command: OperationsCommand) => {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await operationsRequest(command);
      await refresh();
      setEditor(null);
      setNotice('已保存到 PostgreSQL，并写入审计日志。');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败。');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="studio-page operations-page">
      <PageHeader
        eyebrow="OPERATIONS / FIRST PARTY"
        title={TITLES[section]}
        description="使用真实数据库记录。统计不包含完整答题内容、用户画像向量或登录凭据。"
        actions={
          <button className="studio-button" onClick={() => void refresh()} type="button">
            刷新数据
          </button>
        }
      />
      {error ? (
        <p className="operations-error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="operations-notice" role="status">
          {notice}
        </p>
      ) : null}
      {!data ? (
        <p>{error ? '尚未加载运营数据。' : '正在读取运营数据…'}</p>
      ) : (
        <>
          <p className="operations-environment">
            环境：{data.environment} ·{' '}
            {data.environment === 'production'
              ? '未配置正式支付 Provider 时不会开放支付。'
              : '本地 / 测试数据，Mock Payment 不会扣款。'}{' '}
            · {canWrite ? '当前角色可配置，提交需确认并填写原因。' : '当前角色仅可查看聚合数据。'}
          </p>
          {section === 'growth' ? (
            <>
              <Stats
                entries={[
                  ['生成分享', data.growth.shares],
                  ['分享打开', data.growth.opens],
                  ['有效邀请', data.growth.qualified],
                  ['已发放能量', data.growth.earned],
                  ['已使用能量', data.growth.spent],
                  ['未使用能量', data.growth.outstanding],
                ]}
              />
              <Panel title="奖励规则">
                <p>
                  只有直接邀请生效。新用户完成测试并保存到账号后，才满足邀请资格。能量不可提现，不产生现金应付款。
                </p>
                {canWrite ? (
                  <button
                    className="studio-button"
                    onClick={() => setEditor({ action: 'saveRewardRule', id: null })}
                    type="button"
                  >
                    新增奖励规则
                  </button>
                ) : null}
                <div className="operations-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>规则</th>
                        <th>事件</th>
                        <th>能量 / 邀请上限</th>
                        <th>状态 / 修订</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rewardRules.map((rule) => (
                        <tr key={rule.id}>
                          <td>
                            {rule.title}
                            <small>{rule.id}</small>
                          </td>
                          <td>{rule.event}</td>
                          <td>
                            {rule.amount} / {rule.perInviterLimit}
                          </td>
                          <td>
                            {rule.active ? '启用' : '停用'} / {rule.revision}
                          </td>
                          <td>
                            {canWrite ? (
                              <button
                                className="studio-button"
                                onClick={() => setEditor({ action: 'saveRewardRule', id: rule.id })}
                                type="button"
                              >
                                编辑 {rule.title}
                              </button>
                            ) : (
                              '只读'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!data.rewardRules.length ? <p>暂无奖励规则。系统不会按固定值发放奖励。</p> : null}
              </Panel>
            </>
          ) : null}
          {section === 'commerce' ? (
            <>
              <Stats
                entries={[
                  ['产品', data.products.length],
                  ['订单', data.orders.length],
                  ['有效权益', data.entitlements.active],
                  ['有效会员权益', data.entitlements.memberships],
                ]}
              />
              <Panel title="产品目录">
                {canWrite ? (
                  <button
                    className="studio-button"
                    onClick={() => setEditor({ action: 'saveProduct', id: null })}
                    type="button"
                  >
                    新增产品
                  </button>
                ) : null}
                <div className="operations-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>产品</th>
                        <th>金额（CNY 分）</th>
                        <th>开放方式</th>
                        <th>权益</th>
                        <th>状态 / 修订</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.products.map((product) => (
                        <tr key={product.id}>
                          <td>
                            {product.title}
                            <small>
                              {product.localTestOnly ? '仅本地演练' : '正式配置'} · {product.type}
                            </small>
                          </td>
                          <td>
                            {product.priceCents}
                            <small>
                              {product.energyCost === null
                                ? '不可用能量兑换'
                                : `${product.energyCost} 能量可兑换`}
                            </small>
                          </td>
                          <td>
                            {product.availability}
                            {product.membershipIncluded ? ' · 会员包含' : ''}
                          </td>
                          <td>
                            {product.entitlements.map((entry) => (
                              <small key={`${entry.type}:${entry.resourceId}`}>
                                {entry.type} / {entry.resourceId} / {entry.durationDays ?? '无期限'}
                              </small>
                            ))}
                          </td>
                          <td>
                            {product.status} / {product.revision}
                          </td>
                          <td>
                            {canWrite ? (
                              <button
                                className="studio-button"
                                onClick={() => setEditor({ action: 'saveProduct', id: product.id })}
                                type="button"
                              >
                                编辑 {product.title}
                              </button>
                            ) : (
                              '只读'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <Panel title="Offer">
                {canWrite ? (
                  <button
                    className="studio-button"
                    disabled={!data.products.length}
                    onClick={() => setEditor({ action: 'saveOffer', id: null })}
                    type="button"
                  >
                    新增 Offer
                  </button>
                ) : null}
                <div className="operations-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>名称</th>
                        <th>产品</th>
                        <th>金额（分）</th>
                        <th>生效区间（UTC）</th>
                        <th>状态</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.offers.map((offer) => (
                        <tr key={offer.id}>
                          <td>{offer.title}</td>
                          <td>
                            {data.products.find((p) => p.id === offer.productId)?.title ??
                              offer.productId}
                          </td>
                          <td>{offer.priceCents}</td>
                          <td>
                            {offer.startsAt}
                            <small>{offer.expiresAt ?? '无到期日'}</small>
                          </td>
                          <td>{offer.active ? '启用' : '停用'}</td>
                          <td>
                            {canWrite ? (
                              <button
                                className="studio-button"
                                onClick={() => setEditor({ action: 'saveOffer', id: offer.id })}
                                type="button"
                              >
                                编辑 {offer.title}
                              </button>
                            ) : (
                              '只读'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <Panel title="订单摘要">
                <p>仅展示运营所需的订单编号、商品、金额与状态，不展示购买者私有档案。</p>
                <div className="operations-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>订单</th>
                        <th>商品</th>
                        <th>金额（CNY 分）</th>
                        <th>状态</th>
                        <th>创建时间</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.orders.map((order) => (
                        <tr key={order.id}>
                          <td>{order.id}</td>
                          <td>{order.title}</td>
                          <td>{order.amountCents}</td>
                          <td>{order.status}</td>
                          <td>{order.createdAt}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!data.orders.length ? <p>暂无订单。</p> : null}
              </Panel>
            </>
          ) : null}
          {section === 'analytics' ? (
            <>
              <Stats
                entries={[
                  ['今日首次访问账号', data.analytics.newUsers],
                  ['今日跨日回访账号', data.analytics.returningUsers],
                  ['人均完成测试', data.analytics.completedTestsPerUser],
                  ['人均探索世界', data.analytics.exploredWorldsPerUser],
                  ['档案保存转化', percent(data.analytics.claimConversion)],
                  ['分享有效转化', percent(data.analytics.shareConversion)],
                ]}
              />
              <p>
                按 UTC 日期统计已保存账号，并合并绑定前的访客历史。首次访问指今天首次留下活动记录；
                回访指今天及更早日期都曾活动。漏斗要求同一身份依次完成各步骤，分享漏斗还要求同一分享来源；
                分母为空时显示“样本不足”。
              </p>
              <div className="operations-columns">
                {(
                  [
                    ['探索与保存漏斗', data.analytics.funnel],
                    ['分享漏斗', data.analytics.shareFunnel],
                  ] as const
                ).map(([title, steps]) => (
                  <Panel key={title} title={title}>
                    <ol className="operations-funnel">
                      {steps.map((step) => (
                        <li key={step.name}>
                          <span>{EVENT_LABELS[step.name] ?? step.name}</span>
                          <strong>{step.count}</strong>
                          <meter
                            min={0}
                            max={Math.max(1, steps[0]?.count ?? 1)}
                            value={step.count}
                            aria-label={EVENT_LABELS[step.name] ?? step.name}
                          />
                        </li>
                      ))}
                    </ol>
                  </Panel>
                ))}
              </div>
              <Panel title="世界完成热度">
                <div className="operations-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>世界</th>
                        <th>完成测试次数</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.analytics.worldPopularity.map((row) => (
                        <tr key={row.worldId}>
                          <td>
                            {studio?.snapshot.worlds.find((world) => world.id === row.worldId)
                              ?.name ?? row.worldId}
                          </td>
                          <td>{row.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!data.analytics.worldPopularity.length ? <p>尚无真实完成记录。</p> : null}
              </Panel>
            </>
          ) : null}
          {section === 'profiles' ? (
            <>
              <Stats entries={[['历史画像快照', data.profiles.snapshotCount]]} />
              <Panel title="历史快照的丰富程度分布">
                <p>
                  这是不可变历史快照的数量分布，不是当前用户人数；不展示任何用户的原始答案、私有维度值或诊断性结论。
                </p>
                <div className="operations-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>画像丰富程度</th>
                        <th>历史快照数</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.profiles.confidenceDistribution.map((row) => (
                        <tr key={row.confidence}>
                          <td>{CONFIDENCE_LABELS[row.confidence] ?? row.confidence}</td>
                          <td>{row.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!data.profiles.snapshotCount ? (
                  <p>暂无画像快照。不会用演示画像填充统计。</p>
                ) : null}
              </Panel>
            </>
          ) : null}
          {editor && canWrite ? (
            <OperationEditor
              key={`${editor.action}:${editor.id}`}
              action={editor.action}
              selectedId={editor.id}
              data={data}
              busy={busy}
              error={error}
              onCancel={() => setEditor(null)}
              onSave={save}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

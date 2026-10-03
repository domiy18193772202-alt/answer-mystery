'use client';
import { hasPermission } from '@answer-mystery/domain/studio-authoring';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { GrowthOperationsService } from '@answer-mystery/application';
import type { OperationsCommand } from '@answer-mystery/schemas';
import { useStudioLive } from './studio-live-context';
import { PageHeader } from './studio-ui';
import { OperationEditor } from './studio-operation-editor';
import {
  AVAILABILITY_LABELS,
  ENTITLEMENT_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  PRODUCT_STATUS_LABELS,
  PRODUCT_TYPE_LABELS,
  REWARD_EVENT_LABELS,
  formatMoney,
  formatStudioDate,
} from './product-language';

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
const COVERAGE_LABELS: Record<string, string> = {
  '1_WORLD': '1 个世界',
  '2_3_WORLDS': '2–3 个世界',
  '4_5_WORLDS': '4–5 个世界',
  '6_WORLDS': '6 个及以上世界',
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

export function OperationsView({
  section,
  focus,
}: {
  section: Section;
  focus?: 'orders' | 'products' | 'offers';
}) {
  const { data: studio } = useStudioLive();
  const [data, setData] = useState<OperationsSnapshot | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<{
    action: OperationsCommand['action'];
    id: string | null;
  } | null>(null);
  const canWrite =
    !!studio && hasPermission(studio.actor, section === 'growth' ? 'GROWTH' : 'PRODUCT', 'UPDATE');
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
      setNotice('设置已保存，并记录到变更历史。');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败。');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="studio-page operations-page">
      <PageHeader
        eyebrow="当前运营数据"
        title={
          focus === 'orders'
            ? '订单工作台'
            : focus === 'offers'
              ? '活动方案'
              : focus === 'products'
                ? '会员产品与权益'
                : TITLES[section]
        }
        description="只展示完成日常运营所需的信息，不读取完整答题内容、个人倾向明细或登录信息。"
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
            当前环境：{data.environment === 'production' ? '生产环境' : '本地人工审阅'} ·{' '}
            {data.environment === 'production'
              ? '未配置正式支付服务时不会开放支付。'
              : '本地支付演练不会发生真实扣款。'}{' '}
            ·{' '}
            {canWrite
              ? '当前管理员可以调整设置，提交时需要确认并填写原因。'
              : '当前角色仅可查看汇总信息。'}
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
              <Panel title="本地测试能量">
                <p>
                  当前列表仅用于本地功能验证。直接邀请满足测试条件后会发放秘境能量；这些能量不可提现，也不代表正式分享收益。正式分享收益、提现和相关审核功能尚未开放。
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
                        <th>生效条件</th>
                        <th>能量 / 邀请上限</th>
                        <th>状态</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rewardRules.map((rule) => (
                        <tr key={rule.id}>
                          <td>{rule.title}</td>
                          <td>{REWARD_EVENT_LABELS[rule.event]}</td>
                          <td>
                            {rule.amount} / {rule.perInviterLimit}
                          </td>
                          <td>{rule.active ? '启用' : '停用'}</td>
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
              {!focus || focus === 'products' ? (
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
                          <th>售价</th>
                          <th>开放方式</th>
                          <th>权益</th>
                          <th>状态</th>
                          <th>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.products
                          .filter(
                            (product) =>
                              focus !== 'products' ||
                              product.type === 'MEMBERSHIP' ||
                              product.entitlements.some((entry) => entry.type === 'MEMBERSHIP'),
                          )
                          .map((product) => (
                            <tr key={product.id}>
                              <td>
                                {product.title}
                                <small>
                                  {product.localTestOnly ? '仅本地审阅' : '正式配置'} ·{' '}
                                  {PRODUCT_TYPE_LABELS[product.type]}
                                </small>
                              </td>
                              <td>
                                {formatMoney(product.priceCents, product.currency)}
                                <small>
                                  {product.energyCost === null
                                    ? '不可用能量兑换'
                                    : `${product.energyCost} 能量可兑换`}
                                </small>
                              </td>
                              <td>
                                {AVAILABILITY_LABELS[product.availability]}
                                {product.membershipIncluded ? ' · 会员包含' : ''}
                              </td>
                              <td>
                                {product.entitlements.map((entry) => (
                                  <small key={`${entry.type}:${entry.resourceId}`}>
                                    {ENTITLEMENT_TYPE_LABELS[entry.type]} ·{' '}
                                    {entry.durationDays ? `${entry.durationDays} 天` : '长期有效'}
                                  </small>
                                ))}
                              </td>
                              <td>{PRODUCT_STATUS_LABELS[product.status]}</td>
                              <td>
                                {canWrite ? (
                                  <button
                                    className="studio-button"
                                    onClick={() =>
                                      setEditor({ action: 'saveProduct', id: product.id })
                                    }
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
              ) : null}
              {!focus || focus === 'offers' ? (
                <Panel title="活动方案">
                  {canWrite ? (
                    <button
                      className="studio-button"
                      disabled={!data.products.length}
                      onClick={() => setEditor({ action: 'saveOffer', id: null })}
                      type="button"
                    >
                      新增活动方案
                    </button>
                  ) : null}
                  <div className="operations-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>名称</th>
                          <th>产品</th>
                          <th>活动价</th>
                          <th>有效时间</th>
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
                            <td>{formatMoney(offer.priceCents)}</td>
                            <td>
                              {formatStudioDate(offer.startsAt)}
                              <small>
                                {offer.expiresAt
                                  ? `至 ${formatStudioDate(offer.expiresAt)}`
                                  : '长期有效'}
                              </small>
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
              ) : null}
              {!focus || focus === 'orders' ? (
                <Panel title="订单摘要">
                  <p>仅展示运营所需的订单编号、商品、金额与状态，不展示购买者私有档案。</p>
                  <div className="operations-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>订单</th>
                          <th>商品</th>
                          <th>金额</th>
                          <th>状态</th>
                          <th>创建时间</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.orders.map((order) => (
                          <tr key={order.id}>
                            <td>{order.id}</td>
                            <td>{order.title}</td>
                            <td>{formatMoney(order.amountCents, order.currency)}</td>
                            <td>{ORDER_STATUS_LABELS[order.status]}</td>
                            <td>{formatStudioDate(order.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!data.orders.length ? <p>暂无订单。</p> : null}
                </Panel>
              ) : null}
            </>
          ) : null}
          {section === 'analytics' ? (
            <>
              <Stats
                entries={[
                  ['今日首次访问账号', data.analytics.newUsers],
                  ['今日跨日回访账号', data.analytics.returningUsers],
                  ['今日开始测试', data.analytics.todayEventCounts.test_started ?? 0],
                  ['今日完成测试', data.analytics.todayEventCounts.test_completed ?? 0],
                  ['今日保存档案', data.analytics.todayEventCounts.identity_claimed ?? 0],
                  ['人均完成测试', data.analytics.completedTestsPerUser],
                  ['档案保存转化', percent(data.analytics.claimConversion)],
                  ['分享有效转化', percent(data.analytics.shareConversion)],
                ]}
              />
              <p>
                数据按统一统计日汇总，并会把账号绑定前后的访客历史合并计算。首次访问表示今天第一次留下活动记录；
                回访表示今天及更早日期都曾活动。每一步都只统计按顺序完成的同一位用户；分享数据还需来自同一个分享入口。
                没有足够记录时显示“样本不足”。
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
                          <span>{EVENT_LABELS[step.name] ?? '其他业务事件'}</span>
                          <strong>{step.count}</strong>
                          <meter
                            min={0}
                            max={Math.max(1, steps[0]?.count ?? 1)}
                            value={step.count}
                            aria-label={EVENT_LABELS[step.name] ?? '其他业务事件'}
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
                              ?.name ?? '未命名秘境'}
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
              <Stats
                entries={[
                  ['历史阶段记录', data.profiles.snapshotCount],
                  ['存在复测的用户', data.profiles.diagnostics.usersWithRetakes],
                  ['复测增量次数', data.profiles.diagnostics.retakeCount],
                ]}
              />
              <div className="operations-columns">
                <Panel title="阶段档案版本">
                  <p>
                    阶段档案按已确认的规则生成；后台只用于查看记录和检查完整性，不会在这里调整计算规则。
                  </p>
                  <div className="operations-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>记录版本</th>
                          <th>历史记录数</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.profiles.versionDistribution.map((row) => (
                          <tr key={row.version}>
                            <td>{row.version}</td>
                            <td>{row.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
                <Panel title="各阶段记录的秘境覆盖">
                  <p>按每份阶段记录形成时实际覆盖的秘境数统计。</p>
                  <div className="operations-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>世界覆盖</th>
                          <th>阶段记录数</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.profiles.coverageDistribution.map((row) => (
                          <tr key={row.bucket}>
                            <td>{COVERAGE_LABELS[row.bucket] ?? row.bucket}</td>
                            <td>{row.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              </div>
              <Panel title="阶段画像丰富程度">
                <p>
                  这里统计历史阶段记录的丰富程度，不代表当前用户人数；不展示任何用户的原始答案、私人倾向值或诊断性结论。
                </p>
                <div className="operations-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>画像丰富程度</th>
                        <th>历史记录数</th>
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
                  <p>暂无阶段记录。不会用演示数据填充统计。</p>
                ) : null}
              </Panel>
              <div className="operations-columns">
                <Panel title="画像与来源完整性">
                  <Stats
                    entries={[
                      ['重复记录', data.profiles.diagnostics.duplicateFingerprints],
                      ['来源数量异常', data.profiles.diagnostics.missingSources],
                      ['无对应档案的来源', data.profiles.diagnostics.orphanSources],
                      ['归属关系异常', data.profiles.diagnostics.ownerInconsistencies],
                    ]}
                  />
                  <p>全部为 0 才表示画像来源关系通过当前诊断。</p>
                </Panel>
                <Panel title="复测与时间线检查">
                  <Stats
                    entries={[
                      ['当前结果选择异常', data.profiles.diagnostics.canonicalSelectionIssues],
                      ['阶段记录关联异常', data.profiles.diagnostics.checkpointLinkageIssues],
                    ]}
                  />
                  <p>
                    复测历史保留，但同一逻辑测试家族在当前静态画像中只选择最新有效结果。这里的诊断数字是内部产品完整性指标，不是心理概率。
                  </p>
                </Panel>
              </div>
              <Panel title="隐私边界">
                <p>
                  此页只展示阶段记录汇总与完整性检查；不读取原始答案、完整私人答题历史、联系方式、支付信息或医学化标签。
                </p>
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

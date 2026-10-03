'use client';
import Link from 'next/link';
import { hasPermission, routePermission } from '@answer-mystery/domain/studio-authoring';
import { useStudioLive } from './studio-live-context';
import { PageHeader, StatusChip, EmptyState } from './studio-ui';
import { OperationsView } from './studio-operations-view';
import { studioNavigation } from './studio-navigation';

export function OperationsCockpit() {
  const { data, operations, status, refresh } = useStudioLive();
  if (!data) return null;
  const { dashboard: d, actor } = data;
  const content = hasPermission(actor, 'TEST', 'READ');
  const commerce = hasPermission(actor, 'ORDER', 'READ');
  const metrics = [
    ['今日开始测评', d.todayStarted, '已接入测评开始事件'],
    ['今日完成测评', d.todayCompleted, '已接入测评完成事件'],
    ['今日保存档案', d.todaySaved, '已接入账户归档事件'],
    ['注册用户总数', d.registeredUsers, '当前账户记录总数'],
    ...(data.operationsV2Enabled
      ? [
          ['本地订单', d.orderCount, '隔离本地订单记录'] as const,
          ['正式渠道收入', null, '未接入'] as const,
          [
            '退款演练申请',
            operations?.refunds.length ?? null,
            '正式隔离业务记录；不代表真实退款',
          ] as const,
        ]
      : []),
  ] as const;
  const tasks = [
    ...(data.operationsV2Enabled && commerce
      ? [
          {
            title: '支付异常 / 待核对',
            count: operations?.orders.filter((o) => o.status !== 'PAID').length ?? null,
            note: '本地订单样例；正式渠道异常未接入。',
            href: '/payments/exceptions',
          },
          {
            title: '未配置支付',
            count: null,
            note: '查看未来商户、回调、验签和审批清单。',
            href: '/payments/settings',
          },
        ]
      : []),
    ...(data.operationsV2Enabled && content
      ? [
          {
            title: '待发布核对',
            count: operations?.submissions.length ?? null,
            note: '本地交接队列；进入发布前检查与确认。',
            href: '/publications',
          },
        ]
      : []),
    ...(content
      ? [
          {
            title: '待完善内容',
            count: d.draftTests,
            note: '草稿数量；尚未接入人工审核队列。',
            href: '/content',
          },
          {
            title: '发布前必须处理',
            count: d.validationBlockers,
            note: `另有 ${d.validationWarnings} 项建议检查。`,
            href: '/validation',
          },
          {
            title: '当前在线版本',
            count: d.publishedTests,
            note: '依据当前版本记录统计，可查看历史与下线操作。',
            href: '/publications',
          },
        ]
      : []),
    ...(commerce
      ? [
          {
            title: '订单记录',
            count: d.orderCount,
            note: '当前订单记录总数；支付异常尚未接入。',
            href: '/orders',
          },
        ]
      : []),
  ];
  return (
    <div className="studio-page operations-cockpit">
      <PageHeader
        eyebrow="首页 / 日常运营"
        title={
          data.operationsV2Enabled
            ? {
                owner: '今天先处理什么',
                admin: '运营任务工作台',
                editor: '内容编辑与检查',
                finance: '交易与财务核对',
                analyst: '只读数据观察',
                support: '客服会话与问题解决',
                support_lead: '客服队列与分配',
              }[actor.role]
            : '今天先处理什么'
        }
        description="先看待办，再进入业务工作台。指标来自当前记录；未授权或尚未接入的数据会明确标注。"
        actions={
          <button
            className="studio-button"
            disabled={status.state === 'saving'}
            onClick={() => void refresh().catch(() => undefined)}
            type="button"
          >
            刷新工作台
          </button>
        }
      />
      <section className="cockpit-status" aria-label="运营状态">
        <div>
          <StatusChip tone="success">工作台数据已读取</StatusChip>
          <span>{data.environment === 'production' ? '生产运营空间' : '隔离审阅环境'}</span>
        </div>
        <p>客户产品运行监测：尚未接入 · 支付渠道：未开通 · 人工内容审核：尚未接入</p>
      </section>
      <section className="metric-grid" aria-label="今日及账户统计">
        {metrics.map(([label, value, note]) => (
          <article className="metric-card" key={label}>
            <span>{label}</span>
            <strong>{value ?? '未接入 / 无权限'}</strong>
            <small>{note}</small>
          </article>
        ))}
      </section>
      <section className="business-task-grid" aria-label="需要处理的事项">
        {tasks.map((task) => (
          <Link
            className="studio-panel interactive-card business-task-card"
            href={task.href}
            key={task.title}
          >
            <span className="section-kicker">{task.title}</span>
            <h2>{task.count ?? '未接入'}</h2>
            <p>{task.note}</p>
            <span className="interactive-card__hint">进入处理 →</span>
          </Link>
        ))}
      </section>
      <section className="studio-panel business-shortcuts">
        <h2>常用业务入口</h2>
        <p>按当前岗位展示。每项业务的操作记录和状态都在对应工作台查看。</p>
        <div className="business-link-grid">
          {data.operationsV2Enabled && actor.role === 'owner'
            ? [
                ['查用户', '/search'],
                ['查订单', '/orders'],
                ['内容运营', '/content'],
                ['会员设置', '/members'],
                ['积分规则', '/marketing/rewards'],
                ['管理员管理', '/system/admins'],
              ].map(([label, href]) => (
                <Link key={href} href={href!}>
                  <strong>{label}</strong>
                  <span>进入对应工作流 →</span>
                </Link>
              ))
            : null}
          {studioNavigation
            .filter((item) => {
              if (item.href === '/') return false;
              const p = routePermission(item.href);
              return !p || hasPermission(actor, p.resource, p.action, p.scope);
            })
            .map((item) => (
              <Link key={item.href} href={item.href}>
                <strong>{item.label}</strong>
                <span>{item.description}</span>
              </Link>
            ))}
        </div>
      </section>
      <section className="studio-panel">
        <h2>当前尚未接入</h2>
        <p>
          {data.operationsV2Enabled
            ? '正式渠道、生产会员等级、生产客服消息与产品运行监测未接入。正式隔离业务记录供操作演练；已有业务记录来自隔离审阅环境。'
            : '退款待办、对账差异、会员等级、客服工单及产品运行异常监测尚未接入。现阶段不会展示模拟成功、虚构收入或自动生成的待办。'}
        </p>
      </section>
    </div>
  );
}

const paymentPages: Record<string, { title: string; description: string }> = {
  '/payments': {
    title: '支付运营',
    description: '查看渠道开通情况，并从这里进入支付订单、退款、对账和异常处理。',
  },
  '/payments/refunds': {
    title: '退款处理',
    description: '先核对订单与支付记录，再审核退款理由；正式渠道接入后才能执行退款。',
  },
  '/payments/reconciliation': {
    title: '支付对账',
    description: '核对订单、渠道账单与退款流水，差异需要负责人处理。',
  },
  '/payments/exceptions': {
    title: '支付异常',
    description: '正式接入后集中处理回调失败、状态差异与重复通知。',
  },
};
export function BusinessAreaView({ pathname }: { readonly pathname: string }) {
  const { data } = useStudioLive();
  const canViewUsers = !!data && hasPermission(data.actor, 'USER', 'READ', 'SUPPORT');
  if (pathname === '/orders') return <OperationsView section="commerce" focus="orders" />;
  if (pathname === '/members/products')
    return <OperationsView section="commerce" focus="products" />;
  if (pathname === '/marketing/rewards') return <OperationsView section="growth" />;
  if (pathname === '/marketing/offers') return <OperationsView section="commerce" focus="offers" />;
  const payment = paymentPages[pathname];
  if (payment)
    return (
      <div className="studio-page business-shell">
        <PageHeader
          eyebrow="支付 / 渠道运营"
          title={payment.title}
          description={payment.description}
        />
        <section className="studio-panel">
          <StatusChip tone="warning">未开通</StatusChip>
          <h2>正式支付渠道尚未开通</h2>
          <p>
            渠道配置未完成，支付订单同步、退款执行、渠道账单和异常监测均尚未接入。此处没有付款或模拟成功按钮。
          </p>
          <dl className="business-facts">
            <div>
              <dt>支付渠道</dt>
              <dd>尚未配置</dd>
            </div>
            <div>
              <dt>开通状态</dt>
              <dd>未开通</dd>
            </div>
            <div>
              <dt>配置完整性</dt>
              <dd>未配置正式渠道</dd>
            </div>
            <div>
              <dt>支付订单同步</dt>
              <dd>尚未接入</dd>
            </div>
          </dl>
        </section>
        <section className="business-link-grid" aria-label="支付工作流">
          <Link href="/orders">
            <strong>订单记录</strong>
            <span>查看已有订单摘要</span>
          </Link>
          {Object.entries(paymentPages).map(([href, page]) => (
            <Link href={href} key={href}>
              <strong>{page.title}</strong>
              <span>未开通 / 尚未接入</span>
            </Link>
          ))}
        </section>
        <EmptyState
          title="下一步：完成渠道开通与核验"
          description="负责人确认商户资质、渠道配置、回调核验、退款审核和对账流程后，另行评审正式接入。当前页面不读取或展示任何渠道密钥。"
        />
      </div>
    );
  if (pathname === '/members')
    return (
      <div className="studio-page business-shell">
        <PageHeader
          eyebrow="会员 / 等级与权益"
          title="会员运营"
          description="集中管理会员产品与用户权益。已有使用权益沿用当前记录；会员等级规则需负责人确认后接入。"
        />
        <section className="studio-panel">
          <StatusChip tone="warning">等级尚未接入</StatusChip>
          <h2>会员等级与权益结构</h2>
          <p>
            等级名称、有效期、包含的测评与使用次数、续期方式、升级条件和停用规则尚未配置。会员权益不会影响测评结果。
          </p>
          <div className="operations-table-wrap">
            <table>
              <caption>会员等级配置结构（待评审）</caption>
              <thead>
                <tr>
                  <th>等级</th>
                  <th>有效期</th>
                  <th>包含权益</th>
                  <th>升级与续期</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={5}>尚未配置等级。现有会员使用权益不自动归入任何新等级。</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section className="business-link-grid">
          <Link href="/members/products">
            <strong>会员产品与使用权益</strong>
            <span>沿用现有商品配置</span>
          </Link>
          {canViewUsers ? (
            <Link href="/users">
              <strong>查看用户会员状态</strong>
              <span>在用户工作台核对已发放权益；需要用户查看权限</span>
            </Link>
          ) : (
            <p>当前岗位没有查看单个用户会员状态的权限，请联系负责人。</p>
          )}
        </section>
        <section className="studio-panel">
          <h2>会员运营流程</h2>
          <ol>
            <li>负责人确认等级和权益。</li>
            <li>配置现有会员商品与有效期。</li>
            <li>在用户工作台核对权益状态。</li>
            <li>升级、续期和人工调整待评审接入，当前不能执行。</li>
          </ol>
        </section>
      </div>
    );
  if (pathname === '/support')
    return (
      <div className="studio-page business-shell">
        <PageHeader
          eyebrow="客服 / 用户服务"
          title="客服工作台"
          description="先找到用户，再在同一工作台核对账户、使用权益和事件记录。"
        />
        <section className="business-link-grid">
          <Link href="/users">
            <strong>查找用户</strong>
            <span>搜索昵称、登录名或账户编号</span>
          </Link>
        </section>
        <EmptyState
          title="客服备注与工单尚未接入"
          description="查看单个用户时可见对应分区。当前没有人工备注存储、工单分配或代用户操作能力；客服岗位继续遵守数据查看范围。"
        />
      </div>
    );
  if (pathname === '/finance')
    return (
      <div className="studio-page business-shell">
        <PageHeader
          eyebrow="财务 / 日常核对"
          title="财务工作台"
          description="订单金额沿用现有记录；结算、收入确认和渠道账单需正式接入后提供。"
        />
        <section className="business-link-grid">
          <Link href="/orders">
            <strong>订单与金额</strong>
            <span>核对商品、金额与订单状态</span>
          </Link>
          <Link href="/payments/refunds">
            <strong>退款入口</strong>
            <span>未开通</span>
          </Link>
          <Link href="/payments/reconciliation">
            <strong>对账入口</strong>
            <span>尚未接入</span>
          </Link>
        </section>
        <EmptyState
          title="财务结算尚未接入"
          description="订单摘要不等于已入账收入。当前不提供收入汇总、结算报表或真实退款执行。"
        />
      </div>
    );
  if (pathname === '/marketing')
    return (
      <div className="studio-page business-shell">
        <PageHeader
          eyebrow="营销 / 活动运营"
          title="营销工作台"
          description="把活动方案、邀请奖励与积分规则放在一起，调整前核对范围与有效期。"
        />
        <section className="business-link-grid">
          <Link href="/marketing/offers">
            <strong>活动方案</strong>
            <span>现有商品活动与有效期</span>
          </Link>
          <Link href="/marketing/rewards">
            <strong>积分与邀请奖励</strong>
            <span>秘境能量规则与真实变动汇总</span>
          </Link>
        </section>
        <EmptyState
          title="优惠券与人群营销尚未接入"
          description="当前没有优惠券、营销人群分组或消息发送功能。现有活动与奖励设置需要确认并填写操作原因。"
        />
      </div>
    );
  return (
    <EmptyState
      title="这个工作台尚不存在"
      description="请从业务导航选择有效入口。"
      action={<Link href="/">返回首页</Link>}
    />
  );
}

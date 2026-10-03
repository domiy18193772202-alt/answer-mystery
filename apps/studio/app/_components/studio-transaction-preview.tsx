'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useStudioLive } from './studio-live-context';
import { OperationsEnvironmentBadge, useUnsavedWarning } from './studio-local-preview-views';
import { PageHeader, StatusChip, EmptyState } from './studio-ui';
import { formatMoney, formatStudioDate } from './product-language';
import { REFUND_LABELS, type PaymentChannelStatus } from '@answer-mystery/domain/studio-authoring';
const pages = [
  ['/orders', '订单'],
  ['/payments', '支付'],
  ['/payments/refunds', '退款'],
  ['/payments/reconciliation', '对账'],
  ['/payments/exceptions', '交易异常'],
  ['/payments/settings', '支付设置'],
] as const;
export function TransactionWorkspace({ pathname }: { pathname: string }) {
  const { operations, operationsCommand, refreshOperations, status } = useStudioLive();
  const params = useSearchParams();
  const selectedId = pathname.startsWith('/orders/')
    ? decodeURIComponent(pathname.slice('/orders/'.length))
    : params.get('order');
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('');
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState<
    'requestRefund' | 'advanceRefund' | 'cancelRefund' | 'reconcile' | null
  >(null);
  useUnsavedWarning(!!reason.trim() && !confirm);
  useEffect(() => {
    void refreshOperations()
      .then(() => setLoadError(''))
      .catch(() => setLoadError('交易记录加载失败，请重新加载。'));
  }, [pathname, selectedId, refreshOperations]);
  if (!operations) return <p role="status">正在加载交易工作台…</p>;
  const order = operations.orders.find((o) => o.id === selectedId);
  const from = params.get('from');
  const back = from?.startsWith('/users/') ? from : null;
  const context = new URLSearchParams();
  if (order) context.set('order', order.id);
  if (back) context.set('from', back);
  const refund = operations.refunds.find((r) => r.orderId === order?.id);
  const completedRefund = refund?.status === 'COMPLETED' || refund?.status === 'CANCELLED';
  const canAdvance =
    refund?.status === 'REQUESTED'
      ? operations.capabilities.refundApprove
      : refund?.status === 'APPROVED'
        ? operations.capabilities.refundExecute
        : false;
  const suffix = context.size ? '?' + context.toString() : '';
  const title = pathname.startsWith('/orders/')
    ? '订单详情'
    : (pages.find((p) => p[0] === pathname)?.[1] ?? '交易工作台');
  return (
    <div className="studio-page transaction-workspace">
      <PageHeader
        eyebrow="交易中心 / 沿订单处理"
        title={title}
        description="订单、支付、退款流程和对账批次来自隔离数据库。渠道未接入时，退款保持待执行，对账保持待取得账单。"
        actions={
          back ? (
            <Link className="studio-button" href={back}>
              返回来源用户 / 原 Tab
            </Link>
          ) : (
            <Link href="/orders">返回订单列表</Link>
          )
        }
      />
      <OperationsEnvironmentBadge />
      {loadError ? <p role="alert">{loadError}</p> : null}
      <nav className="preview-tabs">
        {pages.map(([href, label]) => (
          <Link
            key={href}
            aria-current={href === pathname ? 'page' : undefined}
            href={href + suffix}
          >
            {label}
          </Link>
        ))}
      </nav>
      <p className="payment-warning">
        <strong>当前正式支付能力：未开通 / 未配置。</strong>{' '}
        本地演练不代表真实付款、退款到账或渠道确认。
      </p>
      {order ? (
        <header className="transaction-object">
          <h2>{order.title}</h2>
          <strong>订单号 {order.id}</strong>
          <span>用户号 {order.userNumber}</span>
          <span>
            {formatMoney(order.amountCents)} · {order.status}
          </span>
          {order.userHref ? <Link href={order.userHref + '?tab=orders'}>关联 User 360</Link> : null}
        </header>
      ) : null}
      {pathname === '/orders' || pathname === '/finance' ? (
        <>
          <label>
            筛选订单
            <input
              aria-label="筛选订单"
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
          <section className="order-list">
            {operations.orders
              .filter((o) => (o.id + ' ' + o.title + ' ' + o.userNumber).includes(filter))
              .map((o) => (
                <Link
                  className="order-row"
                  key={o.id}
                  href={
                    '/orders/' +
                    encodeURIComponent(o.id) +
                    (back ? '?from=' + encodeURIComponent(back) : '')
                  }
                >
                  <div>
                    <strong>{o.title}</strong>
                    <span>
                      {o.id} · 用户号 {o.userNumber}
                    </span>
                  </div>
                  <StatusChip>{o.status}</StatusChip>
                  <strong>{formatMoney(o.amountCents)}</strong>
                  <time>{formatStudioDate(o.createdAt)}</time>
                </Link>
              ))}
            {!operations.orders.length ? (
              <EmptyState
                title="暂无本地订单"
                description="准备本地订单样例后，可以沿订单查看支付与退款。"
              />
            ) : null}
          </section>
        </>
      ) : null}
      {pathname.startsWith('/orders/') && order ? (
        <section className="studio-panel">
          <h2>订单 → 支付 → 退款</h2>
          <ol className="preview-timeline">
            <li>订单创建：{formatStudioDate(order.createdAt)}</li>
            <li>本地订单状态：{order.status}；不能证明正式渠道收款。</li>
            <li>已有支付记录：{order.payments.length} 条</li>
            <li>退款：{refund ? REFUND_LABELS[refund.status] : '尚未申请'}</li>
          </ol>
          <Link className="studio-button" href={'/payments' + suffix}>
            查看支付与退款
          </Link>
        </section>
      ) : null}
      {pathname === '/payments' ? (
        <section className="studio-panel">
          <h2>支付记录与渠道依据</h2>
          {order ? (
            <>
              {order.payments.map((p) => (
                <p key={p.id}>
                  支付单 {p.id} · {p.provider === 'mock' ? '本地模拟通道' : p.provider} · {p.status}{' '}
                  · 隔离记录
                </p>
              ))}
              {!order.payments.length ? <p>这个订单没有渠道记录。</p> : null}
              <Link className="studio-button" href={'/payments/refunds' + suffix}>
                核对退款申请
              </Link>
            </>
          ) : (
            <>
              <p>先选中订单，再查看与它关联的支付记录。</p>
              {operations.orders.map((o) => (
                <Link
                  className="search-result-row"
                  key={o.id}
                  href={'/payments?order=' + encodeURIComponent(o.id)}
                >
                  {o.id} · 用户号 {o.userNumber} →
                </Link>
              ))}
            </>
          )}
        </section>
      ) : null}
      {pathname === '/payments/refunds' ? (
        <section className="studio-panel">
          <h2>退款申请、审批与执行状态</h2>
          <p id="real-refund-disabled-reason" className="disabled-reason">
            支付渠道尚未开通，暂不可执行真实退款
          </p>
          <button
            className="studio-button studio-button--danger"
            type="button"
            disabled
            aria-label="发起真实退款"
            aria-describedby="real-refund-disabled-reason"
            title="支付渠道尚未开通，暂不可执行真实退款"
          >
            发起真实退款
          </button>
          {order ? (
            <>
              <p>{refund ? REFUND_LABELS[refund.status] : '当前订单没有退款申请'}</p>
              {refund ? (
                <ol className="preview-timeline">
                  {refund.history.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ol>
              ) : null}
              {operations.capabilities.transactionWrite ? (
                <>
                  <label>
                    核对依据 / 退款原因
                    <textarea
                      aria-label="交易处理原因"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <button
                    className="studio-button studio-button--danger"
                    aria-describedby="refund-action-disabled-reason"
                    disabled={
                      reason.trim().length < 2 ||
                      status.state === 'saving' ||
                      (refund && !completedRefund ? !canAdvance : order.status !== 'PAID')
                    }
                    type="button"
                    onClick={() =>
                      setConfirm(refund && !completedRefund ? 'advanceRefund' : 'requestRefund')
                    }
                  >
                    {refund && !completedRefund
                      ? refund.status === 'REQUESTED'
                        ? '审批退款'
                        : refund.status === 'APPROVED'
                          ? '提交执行申请'
                          : '渠道未接入 · 保持待执行'
                      : '申请退款'}
                  </button>
                  <p id="refund-action-disabled-reason" className="disabled-reason">
                    {refund && !completedRefund
                      ? !canAdvance
                        ? '当前退款状态或岗位权限不允许继续推进；请查看申请与渠道状态。'
                        : '填写至少两个字的处理原因后，可继续退款处理。'
                      : order.status !== 'PAID'
                        ? '当前订单未确认付款，暂不可申请退款。'
                        : '填写至少两个字的退款原因后，可申请退款。'}
                  </p>
                  {refund &&
                  ['REQUESTED', 'APPROVED', 'EXECUTION_PENDING', 'FAILED'].includes(
                    refund.status,
                  ) ? (
                    <button
                      type="button"
                      className="studio-button studio-button--danger"
                      disabled={reason.trim().length < 2 || status.state === 'saving'}
                      onClick={() => setConfirm('cancelRefund')}
                    >
                      取消退款申请
                    </button>
                  ) : null}
                </>
              ) : (
                <p>当前岗位只读，不能创建或审批退款。</p>
              )}
            </>
          ) : (
            <>
              {operations.refunds.map((r) => (
                <Link
                  className="search-result-row"
                  href={'/payments/refunds?order=' + encodeURIComponent(r.orderId)}
                  key={r.id}
                >
                  {r.id} · {REFUND_LABELS[r.status]} →
                </Link>
              ))}
              <Link href="/orders">选择订单进入退款流程</Link>
            </>
          )}
        </section>
      ) : null}
      {pathname === '/payments/reconciliation' ? (
        <section className="studio-panel">
          <h2>以差异为工作对象</h2>
          <p>
            NOT_AVAILABLE_UNTIL_PAYMENT_CHANNEL_ENABLED：尚未取得渠道账单。可以保存内部核对批次与备注，不能确认对平。
          </p>
          {order ? (
            <>
              <label>
                差异核对结论
                <textarea
                  aria-label="交易处理原因"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button
                className="studio-button studio-button--primary"
                type="button"
                disabled={
                  !operations.capabilities.transactionWrite ||
                  !reason.trim() ||
                  status.state === 'saving'
                }
                onClick={() => setConfirm('reconcile')}
              >
                保存待渠道账单批次
              </button>
              {operations.reconciliations
                .filter((r) => r.orderId === order.id)
                .map((r, i) => (
                  <p key={i}>{r.conclusion} · 正式隔离业务记录</p>
                ))}
            </>
          ) : (
            operations.orders.map((o) => (
              <Link
                className="search-result-row"
                key={o.id}
                href={'/payments/reconciliation?order=' + encodeURIComponent(o.id)}
              >
                {o.id} · 选择差异核对对象 →
              </Link>
            ))
          )}
        </section>
      ) : null}
      {pathname === '/payments/exceptions' ? (
        <section className="studio-panel">
          <h2>待核对的本地样例</h2>
          <p>未接入正式渠道异常监控。下面从未确认付款的本地订单继续处理。</p>
          {operations.orders
            .filter((o) => o.status !== 'PAID')
            .map((o) => (
              <Link
                className="search-result-row"
                key={o.id}
                href={'/orders/' + encodeURIComponent(o.id)}
              >
                {o.id} · {o.status} → 核对依据
              </Link>
            ))}
        </section>
      ) : null}
      {pathname === '/payments/settings' ? (
        <section className="studio-panel">
          <h2>正式开通清单</h2>
          <ChannelOperationsForm />
          <dl>
            <dt>商户资质 / 商户号</dt>
            <dd>未配置</dd>
            <dt>证书与服务端密钥</dt>
            <dd>未配置；本页不接收真实密钥</dd>
            <dt>回调来源、验签与幂等</dt>
            <dd>待正式接入</dd>
            <dt>审批、退款执行、账单与核对</dt>
            <dd>正式流程已入库；渠道执行和账单接入等待后续授权</dd>
          </dl>
          <button className="studio-button" disabled type="button">
            正式支付接入尚未授权
          </button>
        </section>
      ) : null}
      {confirm && order ? (
        <div className="preview-confirm" role="dialog" aria-modal="true" aria-label="交易操作确认">
          <h2>核对业务操作</h2>
          <p>
            订单 {order.id} · 用户号 {order.userNumber} · {formatMoney(order.amountCents)}
          </p>
          <p>{reason}</p>
          <p>保存正式流程和审计记录。渠道未接入时，不执行支付或退款调用。</p>
          <button
            className={
              confirm === 'reconcile'
                ? 'studio-button studio-button--primary'
                : 'studio-button studio-button--danger'
            }
            type="button"
            disabled={status.state === 'saving'}
            onClick={() =>
              void operationsCommand({
                action: confirm,
                id:
                  confirm === 'advanceRefund' || confirm === 'cancelRefund' ? refund!.id : order.id,
                text: reason,
                confirmed: true,
              })
                .then(() => {
                  setConfirm(null);
                  setReason('');
                })
                .catch(() => undefined)
            }
          >
            确认保存业务记录
          </button>
          <button
            className="studio-button studio-button--tertiary"
            type="button"
            onClick={() => setConfirm(null)}
          >
            取消
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ChannelOperationsForm() {
  const { operations, operationsCommand, status } = useStudioLive();
  const [provider, setProvider] = useState('wechat_pay');
  const [channel, setChannel] = useState<{
    status: PaymentChannelStatus;
    configurationPresent: boolean;
    merchantLabel: string;
  }>({ status: 'NOT_CONFIGURED', configurationPresent: false, merchantLabel: '' });
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  if (!operations) return null;
  return (
    <div>
      <h3>渠道运营元数据</h3>
      {operations.paymentChannels.map((c) => (
        <p key={c.provider}>
          {c.provider} · {c.status} · {c.configurationPresent ? '已登记配置存在' : '未登记配置'} ·{' '}
          {c.merchantLabel || '无商户显示标签'}
        </p>
      ))}
      {!operations.paymentChannels.length ? (
        <p>尚未登记渠道配置。实际渠道执行适配器未接入。</p>
      ) : null}
      {operations.actorRole === 'owner' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            void operationsCommand({
              action: 'setChannel',
              id: provider,
              channel,
              text: reason,
              confirmed,
            })
              .then(() => {
                setReason('');
                setConfirmed(false);
              })
              .catch((e) => setError(e instanceof Error ? e.message : '保存失败'));
          }}
        >
          <label>
            渠道
            <select
              aria-label="运营渠道"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                const existing = operations.paymentChannels.find(
                  (c) => c.provider === e.target.value,
                );
                setChannel(
                  existing
                    ? {
                        status: existing.status,
                        configurationPresent: existing.configurationPresent,
                        merchantLabel: existing.merchantLabel,
                      }
                    : { status: 'NOT_CONFIGURED', configurationPresent: false, merchantLabel: '' },
                );
              }}
            >
              <option value="wechat_pay">微信支付</option>
              <option value="alipay">支付宝</option>
            </select>
          </label>
          <label>
            运营状态
            <select
              aria-label="渠道运营状态"
              value={channel.status}
              onChange={(e) =>
                setChannel({ ...channel, status: e.target.value as PaymentChannelStatus })
              }
            >
              <option value="NOT_CONFIGURED">未配置</option>
              <option value="CONFIG_INCOMPLETE">配置不完整</option>
              <option value="DISABLED">停用</option>
              <option value="ENABLED">运营登记启用</option>
              <option value="DEGRADED">降级</option>
            </select>
          </label>
          <label>
            <input
              aria-label="登记配置存在"
              type="checkbox"
              checked={channel.configurationPresent}
              onChange={(e) => setChannel({ ...channel, configurationPresent: e.target.checked })}
            />
            登记配置存在（仅保存布尔状态）
          </label>
          <label>
            商户显示标签
            <input
              aria-label="商户显示标签"
              maxLength={80}
              value={channel.merchantLabel}
              onChange={(e) => setChannel({ ...channel, merchantLabel: e.target.value })}
            />
          </label>
          <label>
            操作原因
            <input
              aria-label="渠道操作原因"
              required
              minLength={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <label>
            <input
              aria-label="确认渠道元数据变更"
              type="checkbox"
              required
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            确认变更运营元数据
          </label>
          <p>此登记不会开启支付、退款或渠道对账调用。密钥继续由安全配置管理。</p>
          {error ? <p role="alert">{error}</p> : null}
          <button
            type="submit"
            className="studio-button studio-button--primary"
            disabled={status.state === 'saving'}
          >
            保存渠道运营状态
          </button>
        </form>
      ) : null}
    </div>
  );
}

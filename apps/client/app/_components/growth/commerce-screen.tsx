'use client';
import { useRef, useState } from 'react';
import type { Order } from '@answer-mystery/domain/growth';
import {
  displayDate,
  displayMoney,
  growthErrorMessage,
  growthRequest,
  useGrowthQuery,
  type CommerceCatalog,
  type EntitlementResponse,
} from '../../_lib/growth-client';
import { Topbar } from '../navigation/client-chrome';
import { Eyebrow, PrimaryCTA, SecondaryCTA } from '../shared/client-ui';

const ORDER_LABEL: Record<Order['status'], string> = {
  CREATED: '待确认',
  PENDING_PAYMENT: '待付款确认',
  PAID: '已完成',
  CANCELLED: '已取消',
  EXPIRED: '已过期',
  REFUNDED: '已退回',
};
export function CommerceScreen({
  onNavigate,
  productId,
}: {
  onNavigate: (path: string) => void;
  productId?: string;
}) {
  const catalog = useGrowthQuery<CommerceCatalog>('/api/commerce/catalog');
  const account = useGrowthQuery<EntitlementResponse>('/api/me/entitlements');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const requests = useRef(new Map<string, string>());
  const requestFor = (key: string) => {
    if (!requests.current.has(key)) requests.current.set(key, crypto.randomUUID());
    return requests.current.get(key)!;
  };
  const checkout = async (id: string) => {
    setBusy(id);
    setMessage('');
    setFailed(false);
    try {
      const offer = catalog.data?.offers.find((entry) => entry.productId === id);
      const order = await growthRequest<Order>('/api/commerce/orders', {
        productId: id,
        ...(offer ? { offerId: offer.id } : {}),
        requestId: requestFor(`order:${id}`),
      });
      onNavigate(`/checkout/${order.id}`);
    } catch (error) {
      setFailed(true);
      setMessage(growthErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };
  const redeem = async (id: string) => {
    setBusy(id);
    setMessage('');
    setFailed(false);
    try {
      await growthRequest('/api/commerce/redeem', {
        productId: id,
        requestId: requestFor(`redeem:${id}`),
      });
      setMessage('兑换成功，权益已保存。本次请求重复提交不会再次扣除能量。');
      account.retry();
    } catch (error) {
      setFailed(true);
      setMessage(growthErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };
  const products =
    catalog.data?.products.filter((product) => !productId || product.id === productId) ?? [];
  return (
    <div className="page-frame growth-page">
      <Topbar light meta="BENEFITS / YOUR NEXT EXPERIENCE" onHome={() => onNavigate('/')} />
      <main id="main-content">
        <header className="growth-page-heading">
          <Eyebrow>我的权益 / 更多体验</Eyebrow>
          <h1>{productId ? '这一份体验' : '把发现，带向更深处。'}</h1>
          <p>当前开放的世界继续免费探索。这里呈现可选体验及你已经获得的权益。</p>
        </header>
        {catalog.data?.localPaymentOnly ? (
          <aside className="growth-local-notice">
            <strong>本地权益演练 · 不会扣款</strong>
            <p>以下价格只用于测试流程，不是正式定价。未接入真实支付，也没有自动续费。</p>
          </aside>
        ) : null}
        {catalog.loading ? (
          <p role="status">正在读取体验目录…</p>
        ) : catalog.error ? (
          <section role="alert">
            <p>{catalog.error}</p>
            <SecondaryCTA onClick={catalog.retry}>重新读取目录</SecondaryCTA>
          </section>
        ) : (
          <section className="growth-product-grid" aria-label="可选体验">
            {products.length ? (
              products.map((product) => {
                const directlyOwned = account.data?.entitlements.some(
                  (entry) => entry.productId === product.id && entry.status === 'ACTIVE',
                );
                const membershipOwned =
                  product.membershipIncluded &&
                  account.data?.entitlements.some(
                    (entry) => entry.type === 'MEMBERSHIP' && entry.status === 'ACTIVE',
                  );
                const owned = directlyOwned || membershipOwned;
                const offer = catalog.data?.offers.find((entry) => entry.productId === product.id);
                return (
                  <article key={product.id}>
                    <Eyebrow>
                      {product.type === 'MEMBERSHIP'
                        ? '会员体验'
                        : product.type === 'REPORT_ACCESS'
                          ? '报告位置'
                          : product.type === 'BUNDLE'
                            ? '组合权益'
                            : '世界体验'}
                    </Eyebrow>
                    <h2>{product.title}</h2>
                    <p>{product.description}</p>
                    <strong className="growth-product-price">
                      {displayMoney(offer?.priceCents ?? product.priceCents)}
                    </strong>
                    <ul>
                      <li>
                        {product.membershipIncluded ? '有效会员权益可包含此体验' : '独立体验权益'}
                      </li>
                      {product.energyCost !== null ? (
                        <li>可用 {product.energyCost} 秘境能量兑换</li>
                      ) : null}
                    </ul>
                    {owned ? (
                      <p className="growth-access-granted" role="status">
                        {directlyOwned ? '已获得权益' : '会员权益已包含'}
                      </p>
                    ) : (
                      <div className="growth-product-actions">
                        {catalog.data?.paymentAvailable &&
                        !['ENERGY', 'CAMPAIGN', 'FREE'].includes(product.availability) ? (
                          <PrimaryCTA
                            disabled={busy !== null}
                            onClick={() => void checkout(product.id)}
                            trail="确认"
                          >
                            查看体验订单
                          </PrimaryCTA>
                        ) : null}
                        {product.energyCost !== null ? (
                          <SecondaryCTA
                            disabled={busy !== null}
                            onClick={() => void redeem(product.id)}
                          >
                            {busy === product.id
                              ? '正在处理…'
                              : `用 ${product.energyCost} 能量兑换`}
                          </SecondaryCTA>
                        ) : null}
                      </div>
                    )}
                    {!productId ? (
                      <a className="growth-text-link" href={`/offer/${product.id}`}>
                        查看体验说明
                      </a>
                    ) : null}
                  </article>
                );
              })
            ) : (
              <p>新的可选体验正在准备中。你可以继续探索所有当前开放的免费世界。</p>
            )}
          </section>
        )}
        {message ? (
          <p
            className={failed ? 'growth-error' : 'growth-success'}
            role={failed ? 'alert' : 'status'}
          >
            {message}
          </p>
        ) : null}
        {account.unauthenticated ? (
          <section className="growth-save-callout">
            <p>能量、订单与权益属于已保存账号。先完成测试，再保存自己的秘境。</p>
            <SecondaryCTA onClick={() => onNavigate('/my-mystery')}>保存我的秘境</SecondaryCTA>
          </section>
        ) : account.error ? (
          <section role="alert">
            <p>{account.error}</p>
            <SecondaryCTA onClick={account.retry}>重新读取权益</SecondaryCTA>
          </section>
        ) : account.data ? (
          <>
            <section className="growth-entitlements">
              <h2>已获得的权益</h2>
              {account.data.entitlements.length ? (
                <ul>
                  {account.data.entitlements.map((entry) => (
                    <li key={entry.id}>
                      <div>
                        <strong>
                          {entry.type === 'MEMBERSHIP'
                            ? '会员体验'
                            : entry.type === 'REPORT_ACCESS'
                              ? '报告位置体验'
                              : entry.type === 'TEST_ACCESS'
                                ? '世界探索权益'
                                : '组合体验权益'}
                        </strong>
                        <small>
                          {entry.expiresAt
                            ? `有效至 ${displayDate(entry.expiresAt)}`
                            : '无固定到期日'}
                        </small>
                      </div>
                      <span>
                        {entry.status === 'ACTIVE'
                          ? '可使用'
                          : entry.status === 'EXPIRED'
                            ? '已到期'
                            : '已撤回'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>还没有额外权益。免费世界不受影响。</p>
              )}
            </section>
            {catalog.data?.localPaymentOnly ? (
              <ReportAccess key={account.data.entitlements.length} />
            ) : null}
            <section className="growth-order-list">
              <h2>我的体验订单</h2>
              {account.data.orders.length ? (
                <ul>
                  {account.data.orders.map((order) => (
                    <li key={order.id}>
                      <div>
                        <strong>{order.productSnapshot.title}</strong>
                        <small>
                          {displayDate(order.createdAt)} · {displayMoney(order.amountCents)}
                        </small>
                      </div>
                      <button type="button" onClick={() => onNavigate(`/checkout/${order.id}`)}>
                        {ORDER_LABEL[order.status]}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>还没有体验订单。</p>
              )}
            </section>
          </>
        ) : null}
        <div className="growth-inline-actions">
          <SecondaryCTA onClick={() => onNavigate('/my-mystery/energy')}>查看秘境能量</SecondaryCTA>
          <SecondaryCTA onClick={() => onNavigate('/my-mystery')}>返回我的秘境</SecondaryCTA>
        </div>
      </main>
    </div>
  );
}
function ReportAccess() {
  const state = useGrowthQuery<{ allowed: boolean }>(
    '/api/access?type=REPORT_ACCESS&resource=gate6-report-slot',
  );
  return (
    <section className="growth-report-slot">
      <Eyebrow>报告内容边界</Eyebrow>
      <h2>{state.data?.allowed ? '报告位置已解锁' : '报告位置尚未解锁'}</h2>
      <p>正式深度报告内容尚未开放。这里仅验证权益控制，不会生成或展示虚构的人格分析。</p>
      {state.error ? <p role="alert">{state.error}</p> : null}
    </section>
  );
}
export function CheckoutScreen({
  orderId,
  onNavigate,
}: {
  orderId: string;
  onNavigate: (path: string) => void;
}) {
  const state = useGrowthQuery<Order>(`/api/commerce/orders/${encodeURIComponent(orderId)}`);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const current = order ?? state.data;
  const pay = async () => {
    setBusy(true);
    setMessage('');
    try {
      setOrder(
        await growthRequest<Order>(`/api/commerce/orders/${encodeURIComponent(orderId)}/pay`, {}),
      );
      setMessage('付款演练已核验，权益已保存。未发生真实扣款。');
    } catch (error) {
      setMessage(growthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="page-frame growth-page">
      <Topbar light meta="YOUR ORDER / EXPERIENCE" onHome={() => onNavigate('/')} />
      <main id="main-content">
        <header className="growth-page-heading">
          <Eyebrow>体验订单</Eyebrow>
          <h1>确认这一次体验</h1>
        </header>
        {state.error ? (
          <section role="alert">
            <p>{state.error}</p>
            <SecondaryCTA onClick={state.retry}>重新读取订单</SecondaryCTA>
          </section>
        ) : state.unauthenticated ? (
          <p>请先回到自己的已保存账号。</p>
        ) : !current ? (
          <p role="status">正在读取订单…</p>
        ) : (
          <section className="growth-checkout">
            <Eyebrow>{ORDER_LABEL[current.status]}</Eyebrow>
            <h2>{current.productSnapshot.title}</h2>
            <p>{current.productSnapshot.description}</p>
            <strong className="growth-product-price">{displayMoney(current.amountCents)}</strong>
            <p>金额与权益以创建订单时的服务端记录为准。</p>
            {process.env.NODE_ENV !== 'production' ? (
              <aside className="growth-local-notice">
                <strong>本地付款演练 · 不会扣款</strong>
                <p>不连接银行、微信或支付宝。这个流程只验证订单和权益。</p>
              </aside>
            ) : null}
            {current.status === 'PAID' ? (
              <>
                <p className="growth-access-granted" role="status">
                  权益已保存，刷新后仍然有效。
                </p>
                <PrimaryCTA onClick={() => onNavigate('/my-mystery/benefits')}>
                  查看我的权益
                </PrimaryCTA>
                {process.env.NODE_ENV !== 'production' ? (
                  <SecondaryCTA disabled={busy} onClick={() => void pay()}>
                    再次核验付款结果
                  </SecondaryCTA>
                ) : null}
              </>
            ) : ['CREATED', 'PENDING_PAYMENT'].includes(current.status) &&
              process.env.NODE_ENV !== 'production' ? (
              <PrimaryCTA disabled={busy} onClick={() => void pay()} trail="演练">
                {busy ? '正在核验…' : '开始本地付款演练'}
              </PrimaryCTA>
            ) : (
              <p>此订单已结束或付款暂未开放。</p>
            )}
            {message ? <p role="status">{message}</p> : null}
          </section>
        )}
        <SecondaryCTA onClick={() => onNavigate('/my-mystery/benefits')}>
          返回体验与权益
        </SecondaryCTA>
      </main>
    </div>
  );
}

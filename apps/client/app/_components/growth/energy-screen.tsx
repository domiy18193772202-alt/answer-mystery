'use client';
import { displayDate, useGrowthQuery, type RewardResponse } from '../../_lib/growth-client';
import { Topbar } from '../navigation/client-chrome';
import { Eyebrow, PrimaryCTA, SecondaryCTA } from '../shared/client-ui';
import { ShareAction } from './share-action';

export function EnergyScreen({ onNavigate }: { onNavigate: (path: string) => void }) {
  const state = useGrowthQuery<RewardResponse>('/api/me/rewards');
  const data = state.data;
  return (
    <div className="page-frame growth-page">
      <Topbar light meta="ENERGY / MORE TO DISCOVER" onHome={() => onNavigate('/')} />
      <main id="main-content">
        <header className="growth-page-heading">
          <Eyebrow>秘境能量</Eyebrow>
          <h1>让发现，继续发生。</h1>
          <p>当前本地演练中的体验积分，只用于兑换体验，不等同于正式分享收益。</p>
        </header>
        {state.loading ? (
          <p role="status">正在读取能量账本…</p>
        ) : state.error ? (
          <section role="alert">
            <p>{state.error}</p>
            <SecondaryCTA onClick={state.retry}>重新读取</SecondaryCTA>
          </section>
        ) : state.unauthenticated ? (
          <section className="growth-empty">
            <h2>先保存你的秘境</h2>
            <p>绑定自己的探索记录后，才有属于你的能量与权益。</p>
            <PrimaryCTA onClick={() => onNavigate('/my-mystery')}>保存我的秘境</PrimaryCTA>
          </section>
        ) : data ? (
          <>
            <section className="growth-energy-balance">
              <div>
                <Eyebrow>可用秘境能量</Eyebrow>
                <strong>{data.balance}</strong>
                <p>余额来自下方可核对的每一笔记录。</p>
              </div>
              <SecondaryCTA onClick={() => onNavigate('/my-mystery/benefits')}>
                看看可兑换的体验
              </SecondaryCTA>
            </section>
            <section className="growth-invitation">
              <Eyebrow>把发现分享给朋友</Eyebrow>
              <h2>
                你眼中的世界，
                <br />
                也值得他来走一趟。
              </h2>
              {data.referralReward ? (
                <p>
                  当前本地旧规则会在新朋友通过分享进入、完成测试并保存账号后发放{' '}
                  {data.referralReward.amount} 秘境能量。只计算直接邀请，同一朋友仅一次，最多{' '}
                  {data.referralReward.perInviterLimit} 次有效邀请。正式分享收益与提现尚未开放。
                </p>
              ) : (
                <p>邀请奖励暂未开放。你仍然可以分享自己的发现。</p>
              )}
              <ShareAction target={{ kind: 'PRODUCT' }} label="分享答案秘境" />
            </section>
            <section className="growth-ledger">
              <div className="growth-section-heading">
                <h2>能量明细</h2>
                <span>{data.entries.length} 笔记录</span>
              </div>
              {data.entries.length ? (
                <ol>
                  {data.entries.map((entry) => (
                    <li key={entry.id}>
                      <div>
                        <strong>
                          {entry.sourceType === 'REFERRAL'
                            ? '朋友完成探索并保存'
                            : entry.kind === 'SPEND'
                              ? '兑换体验权益'
                              : entry.kind === 'REVERSAL'
                                ? '能量冲正'
                                : entry.kind === 'EXPIRE'
                                  ? '能量到期'
                                  : '官方能量调整'}
                        </strong>
                        <small>{displayDate(entry.createdAt)}</small>
                      </div>
                      <b>
                        {entry.amount > 0 ? '+' : ''}
                        {entry.amount}
                      </b>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>还没有能量记录。这里不会显示预估或虚构收益。</p>
              )}
            </section>
          </>
        ) : null}
        <SecondaryCTA onClick={() => onNavigate('/my-mystery')}>返回我的秘境</SecondaryCTA>
      </main>
    </div>
  );
}

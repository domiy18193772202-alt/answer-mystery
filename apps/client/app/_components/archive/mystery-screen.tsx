'use client';

import { useRef, useState } from 'react';
import {
  displayDate,
  growthErrorMessage,
  profileConfidenceLabel,
  saveGuestMystery,
  useGrowthQuery,
  type EntitlementResponse,
  type ProfileResponse,
  type RewardResponse,
} from '../../_lib/growth-client';
import { archivedResultVisual, type RuntimeWorld } from '../../_lib/published-client';
import { Topbar } from '../navigation/client-chrome';
import { Eyebrow, PrimaryCTA, SecondaryCTA } from '../shared/client-ui';
import { ProfilePanel } from '../growth/profile-panel';
import { ShareAction } from '../growth/share-action';

function AccountValue({ onNavigate }: { onNavigate: (path: string) => void }) {
  const rewards = useGrowthQuery<RewardResponse>('/api/me/rewards');
  const rights = useGrowthQuery<EntitlementResponse>('/api/me/entitlements');
  return (
    <section className="growth-account-value" aria-label="能量与权益">
      <article>
        <Eyebrow>秘境能量</Eyebrow>
        {rewards.data ? (
          <strong>{rewards.data.balance}</strong>
        ) : (
          <p>{rewards.error ?? '正在读取…'}</p>
        )}
        <p>不可提现，只用于产品内体验。</p>
        <SecondaryCTA onClick={() => onNavigate('/my-mystery/energy')}>查看能量明细</SecondaryCTA>
      </article>
      <article>
        <Eyebrow>我的权益</Eyebrow>
        {rights.data ? (
          <strong>
            {rights.data.entitlements.filter((entry) => entry.status === 'ACTIVE').length}
          </strong>
        ) : (
          <p>{rights.error ?? '正在读取…'}</p>
        )}
        <p>已解锁的内容与会员体验。</p>
        <SecondaryCTA onClick={() => onNavigate('/my-mystery/benefits')}>查看我的权益</SecondaryCTA>
      </article>
    </section>
  );
}
export function MysteryScreen({
  onHome,
  onRetake,
  onWorlds,
  onNavigate,
  worlds,
  profileOnly = false,
}: {
  onHome: () => void;
  onRetake: () => void;
  onWorlds: () => void;
  onNavigate: (path: string) => void;
  worlds: readonly RuntimeWorld[];
  profileOnly?: boolean;
}) {
  const state = useGrowthQuery<ProfileResponse>('/api/me/profile');
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const requestId = useRef<string | null>(null);
  const profile = state.data?.profile;
  const authenticated = state.data?.authenticated ?? false;
  const nextWorld = worlds.find(
    (world) =>
      world.available && !profile?.worldDistribution.some((entry) => entry.worldId === world.id),
  );
  const save = async () => {
    setClaiming(true);
    setClaimError(null);
    requestId.current ??= crypto.randomUUID();
    try {
      await saveGuestMystery(requestId.current);
      state.retry();
    } catch (error) {
      setClaimError(growthErrorMessage(error));
    } finally {
      setClaiming(false);
    }
  };
  return (
    <div className="page-frame mystery-page growth-page">
      <Topbar light meta="MY MYSTERY / YOUR JOURNEY" onHome={onHome} />
      <main id="main-content">
        <header className="mystery-heading">
          <Eyebrow>我的秘境 / 一段由你写下的旅程</Eyebrow>
          <h1>{profileOnly ? '阶段画像' : '我的秘境'}</h1>
          <p>在不同世界里，发现不同侧面的自己。每次探索，都留下真实的观察。</p>
        </header>
        {state.loading ? (
          <section className="archive-state" aria-live="polite">
            <h2>正在整理你的秘境…</h2>
          </section>
        ) : state.error ? (
          <section className="archive-state" role="alert">
            <h2>记录暂时无法读取</h2>
            <p>{state.error}</p>
            <SecondaryCTA onClick={state.retry}>重新读取</SecondaryCTA>
          </section>
        ) : !profile || profile.completedTestCount === 0 ? (
          <section className="growth-empty">
            <Eyebrow>旅程还未开始</Eyebrow>
            <h2>
              第一份画像，
              <br />
              从你的选择开始。
            </h2>
            <p>无需先注册。完成一个世界后，你会得到真实身份，再决定是否保存到自己的秘境。</p>
            <PrimaryCTA onClick={onWorlds}>去探索世界</PrimaryCTA>
            <dl>
              <div>
                <dt>发现身份</dt>
                <dd>完成测试，看看你的世界映照。</dd>
              </div>
              <div>
                <dt>形成画像</dt>
                <dd>只汇合真实完成的结果。</dd>
              </div>
              <div>
                <dt>回看变化</dt>
                <dd>有足够历史时，再观察阶段差异。</dd>
              </div>
            </dl>
          </section>
        ) : (
          <>
            <section className="growth-overview" aria-label="真实探索统计">
              <div>
                <span>当前阶段</span>
                <strong>{profileConfidenceLabel[profile.profileConfidence]}</strong>
              </div>
              <div>
                <span>完成测试</span>
                <strong>
                  {profile.completedTestCount}
                  <small> 次</small>
                </strong>
              </div>
              <div>
                <span>已探索世界</span>
                <strong>
                  {profile.exploredWorldCount}
                  <small> 个</small>
                </strong>
              </div>
            </section>
            {!authenticated ? (
              <section className="growth-save-callout">
                <div>
                  <Eyebrow>先发现价值，再留下记录</Eyebrow>
                  <h2>保存我的秘境</h2>
                  <p>保存这些结果，累积阶段画像，收藏不同世界的身份。</p>
                  <p>当前访客记录尚未绑定账号，会话失效后可能无法找回。</p>
                </div>
                <div>
                  {process.env.NODE_ENV !== 'production' ? (
                    <>
                      <PrimaryCTA
                        disabled={claiming}
                        onClick={() => void save()}
                        trail={claiming ? '保存中' : '保存'}
                      >
                        {claiming ? '正在保存你的秘境…' : '保存我的秘境'}
                      </PrimaryCTA>
                      <small>当前为本地账号演练，未接入微信或短信。</small>
                    </>
                  ) : (
                    <p>账号保存暂未开放，仍可继续探索与查看当前会话记录。</p>
                  )}
                  {claimError ? <p role="alert">{claimError}</p> : null}
                </div>
              </section>
            ) : (
              <p className="growth-saved-note">
                你的探索已保存。新增结果会继续累积，过去的身份不会被覆盖。
              </p>
            )}
            <ProfilePanel profile={profile} />
            {!profileOnly ? (
              <>
                <section className="growth-world-coverage">
                  <div className="growth-section-heading">
                    <div>
                      <Eyebrow>已留下足迹</Eyebrow>
                      <h2>你的世界版图</h2>
                    </div>
                    <SecondaryCTA onClick={() => onNavigate('/my-mystery/profile')}>
                      查看阶段画像
                    </SecondaryCTA>
                  </div>
                  <ul>
                    {profile.worldDistribution.map((entry) => (
                      <li key={entry.worldId}>
                        <span>{entry.worldName}</span>
                        <strong>{entry.count} 次探索</strong>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="growth-recent">
                  <div className="growth-section-heading">
                    <div>
                      <Eyebrow>最近的你</Eyebrow>
                      <h2>新获得的身份</h2>
                    </div>
                    <SecondaryCTA onClick={() => onNavigate('/collection')}>
                      查看全部图鉴
                    </SecondaryCTA>
                  </div>
                  <div className="growth-identity-list">
                    {profile.recentIdentities.slice(0, 4).map((identity) => {
                      const visual = archivedResultVisual(
                        identity.characterId,
                        identity.displayName,
                        identity.worldSlug ?? identity.worldId,
                        identity.worldName,
                        identity.portraitAsset,
                      );
                      return (
                        <article key={identity.attemptId}>
                          <div
                            className="growth-identity-art"
                            role="img"
                            aria-label={visual.imageAlt}
                            style={{ backgroundImage: 'url(' + visual.image + ')' }}
                          />
                          <div>
                            <small>
                              {identity.worldName} · {displayDate(identity.completedAt)}
                            </small>
                            <h3>{identity.displayName}</h3>
                            <p>{identity.oneLineResult}</p>
                            <ShareAction
                              target={{ kind: 'IDENTITY', attemptId: identity.attemptId }}
                            />
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
                {authenticated ? <AccountValue onNavigate={onNavigate} /> : null}
                <section className="growth-next-world">
                  <div>
                    <Eyebrow>下一扇门</Eyebrow>
                    <h2>
                      {nextWorld
                        ? '去' + nextWorld.title + '，再发现一种自己。'
                        : '再一次选择，也可能看见新的自己。'}
                    </h2>
                    <p>
                      {nextWorld?.description ??
                        '你已经探索过当前开放的世界。可以再次探索，也可以回看自己的阶段变化。'}
                    </p>
                  </div>
                  <PrimaryCTA onClick={nextWorld ? () => onNavigate(nextWorld.path) : onRetake}>
                    {nextWorld ? '探索' + nextWorld.title : '再探索一次'}
                  </PrimaryCTA>
                </section>
              </>
            ) : (
              <SecondaryCTA onClick={() => onNavigate('/my-mystery')}>返回我的秘境</SecondaryCTA>
            )}
          </>
        )}
      </main>
    </div>
  );
}

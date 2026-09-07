'use client';

import { useState } from 'react';
import {
  displayDate,
  profileConfidenceLabel,
  recordPageEvent,
  useGrowthQuery,
  type EntitlementResponse,
  type ProfileResponse,
  type RewardResponse,
} from '../../_lib/growth-client';
import { beginAccountSaveJourney, consumeClaimSuccess } from '../../_lib/account-client';
import {
  archivedResultVisual,
  testIntroPath,
  type RuntimeWorld,
} from '../../_lib/published-client';
import { Topbar } from '../navigation/client-chrome';
import { Eyebrow, PrimaryCTA, SecondaryCTA } from '../shared/client-ui';
import { ProfilePanel } from '../growth/profile-panel';
import { ShareAction } from '../growth/share-action';
import { TimelinePanel } from '../growth/timeline-panel';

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
        <p>当前本地演练中的体验能量，不等同于正式分享收益。</p>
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
  timelineOnly = false,
}: {
  onHome: () => void;
  onRetake: () => void;
  onWorlds: () => void;
  onNavigate: (path: string) => void;
  worlds: readonly RuntimeWorld[];
  profileOnly?: boolean;
  timelineOnly?: boolean;
}) {
  const state = useGrowthQuery<ProfileResponse>('/api/me/profile');
  const [claimSuccess] = useState(() => consumeClaimSuccess());
  const profile = state.data?.profile;
  const authenticated = state.data?.authenticated ?? false;
  const recommendation = profile?.recommendation ?? null;
  const nextWorld = recommendation
    ? worlds.find(
        (world) => world.id === recommendation.worldId || world.slug === recommendation.worldSlug,
      )
    : null;
  const nextPath = recommendation?.testSlug
    ? testIntroPath(recommendation.testSlug)
    : nextWorld?.path;
  return (
    <div className="page-frame mystery-page growth-page">
      <Topbar light meta="MY MYSTERY / YOUR JOURNEY" onHome={onHome} />
      <main id="main-content">
        <header className="mystery-heading">
          <Eyebrow>我的档案 / 一段由你写下的旅程</Eyebrow>
          <h1>{timelineOnly ? '探索历史' : profileOnly ? '我的变化' : '当前的我'}</h1>
          <p>在不同世界里，发现不同侧面的自己。每次探索，都留下真实的观察。</p>
        </header>
        {claimSuccess ? (
          <p className="growth-claim-success" role="status">
            刚才的测试已经保存到你的档案。以后退出再登录，仍然可以在这里找到它。
          </p>
        ) : null}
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
            <p>
              {authenticated
                ? '你的账号已经准备好。完成第一个秘境后，这里会出现身份、历史与阶段观察。'
                : '无需先注册。完成一个世界后，你会先得到真实结果，再决定是否保存到自己的档案。'}
            </p>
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
                <span>不同测试</span>
                <strong>
                  {profile.completedTestFamilyCount}
                  <small> 个</small>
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
                  <h2>保存到我的档案</h2>
                  <p>保留历史结果与再次测试的变化，继续探索不同秘境，并逐渐形成长期档案。</p>
                  <p>当前访客记录尚未绑定账号，会话失效后可能无法找回。</p>
                </div>
                <div>
                  {process.env.NODE_ENV !== 'production' ? (
                    <>
                      <PrimaryCTA
                        onClick={() => {
                          beginAccountSaveJourney();
                          onNavigate('/account/register');
                        }}
                      >
                        保存到我的档案
                      </PrimaryCTA>
                      <button onClick={() => onNavigate('/account/login')} type="button">
                        已有账号，直接登录
                      </button>
                    </>
                  ) : (
                    <p>账号保存暂未开放，仍可继续探索与查看当前会话记录。</p>
                  )}
                </div>
              </section>
            ) : (
              <div className="growth-saved-note">
                <p>你的探索已保存。新增结果会继续累积，过去的身份不会被覆盖。</p>
                <button onClick={() => onNavigate('/account')} type="button">
                  账号设置与退出
                </button>
              </div>
            )}
            {timelineOnly ? (
              <>
                <TimelinePanel full onNavigate={onNavigate} />
                <SecondaryCTA onClick={() => onNavigate('/my-mystery')}>返回我的秘境</SecondaryCTA>
              </>
            ) : (
              <>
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
                          <Eyebrow>最近探索</Eyebrow>
                          <h2>我的角色</h2>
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
                                <a
                                  href={`/my-mystery/results/${encodeURIComponent(identity.attemptId)}`}
                                  onClick={(event) => {
                                    event.preventDefault();
                                    onNavigate(
                                      `/my-mystery/results/${encodeURIComponent(identity.attemptId)}`,
                                    );
                                  }}
                                >
                                  查看当时的结果
                                </a>
                                <ShareAction
                                  target={{ kind: 'IDENTITY', attemptId: identity.attemptId }}
                                />
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                    <TimelinePanel onNavigate={onNavigate} />
                    {authenticated ? <AccountValue onNavigate={onNavigate} /> : null}
                    <section className="growth-next-world">
                      <div>
                        <Eyebrow>下一扇门</Eyebrow>
                        <h2>
                          {recommendation
                            ? recommendation.reason === 'RETAKE_FOR_CHANGE' ||
                              recommendation.reason === 'ALL_WORLDS_EXPLORED'
                              ? `回到${recommendation.worldName}，看看阶段是否有了变化。`
                              : `去${recommendation.worldName}，再发现一种自己。`
                            : '当前没有可用的下一扇门。'}
                        </h2>
                        <p>
                          {recommendation?.reason === 'UNEXPLORED_WORLD'
                            ? '这个已发布世界尚未留下观察，能够增加跨世界证据覆盖。'
                            : recommendation?.reason === 'COVERAGE_GAIN'
                              ? '这类测试能够补充当前画像的观察范围。'
                              : recommendation?.reason === 'RETAKE_FOR_CHANGE'
                                ? '所有当前世界已经探索；按最早一次完成时间稳定选择复测，不使用付款、能量、分享或推广数据。'
                                : recommendation?.reason === 'ALL_WORLDS_EXPLORED'
                                  ? '所有当前世界已经探索；可以留下第一组可比较的复测记录。'
                                  : '推荐只依据已发布内容与真实探索记录。'}
                        </p>
                      </div>
                      <PrimaryCTA
                        onClick={() => {
                          if (recommendation) {
                            void recordPageEvent(
                              'next_mystery_selected',
                              crypto.randomUUID(),
                              recommendation.worldSlug,
                            ).catch(() => {
                              /* Optional telemetry never blocks recommendation navigation. */
                            });
                          }
                          if (nextPath) onNavigate(nextPath);
                          else onRetake();
                        }}
                      >
                        {recommendation ? `进入${recommendation.worldName}` : '再探索一次'}
                      </PrimaryCTA>
                    </section>
                  </>
                ) : (
                  <SecondaryCTA onClick={() => onNavigate('/my-mystery')}>
                    返回我的秘境
                  </SecondaryCTA>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

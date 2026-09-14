'use client';
import { useEffect, useRef, useState } from 'react';
import type { PublicShareSnapshot } from '@answer-mystery/domain/growth';
import {
  dimensionLabel,
  ensureGrowthSession,
  growthErrorMessage,
  growthRequest,
  profileConfidenceLabel,
} from '../../_lib/growth-client';
import { type RuntimeWorld, testIntroPath } from '../../_lib/published-client';
import { productionSafeCharacterAsset } from '../../_lib/production-character-assets';
import { Topbar } from '../navigation/client-chrome';
import { Eyebrow, PrimaryCTA, SecondaryCTA } from '../shared/client-ui';

export function PublicShareScreen({
  code,
  worlds,
  onNavigate,
}: {
  code: string;
  worlds: readonly RuntimeWorld[];
  onNavigate: (path: string) => void;
}) {
  const [snapshot, setSnapshot] = useState<PublicShareSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attributionMessage, setAttributionMessage] = useState('');
  const loadRef = useRef<Promise<{ snapshot: PublicShareSnapshot; notice: string }> | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadRef.current ??= (async () => {
      const snapshot = await growthRequest<PublicShareSnapshot>(
        `/api/share/${encodeURIComponent(code)}`,
      );
      let notice = '';
      try {
        await ensureGrowthSession();
        await growthRequest(`/api/share/${encodeURIComponent(code)}/open`, {});
      } catch (error) {
        notice = growthErrorMessage(error);
      }
      return { snapshot, notice };
    })();
    void loadRef.current
      .then((result) => {
        if (!cancelled) {
          setSnapshot(result.snapshot);
          setAttributionMessage(result.notice);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setError(growthErrorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [code]);
  const world = worlds.find((entry) => entry.slug === snapshot?.worldSlug);
  const image =
    productionSafeCharacterAsset(snapshot?.image) ?? productionSafeCharacterAsset(world?.image);
  return (
    <div className="page-frame growth-public-share">
      <Topbar meta="ANSWER MYSTERY / AN INVITATION" onHome={() => onNavigate('/')} />
      <main id="main-content">
        {error ? (
          <section className="growth-public-share__copy" role="alert">
            <h1>这封邀请暂时无法打开</h1>
            <p>{error}</p>
            <SecondaryCTA onClick={() => onNavigate('/worlds')}>看看其他世界</SecondaryCTA>
          </section>
        ) : !snapshot ? (
          <p className="runtime-loading" role="status">
            正在展开这份发现…
          </p>
        ) : (
          <section className="growth-public-share__layout">
            <div
              className="growth-public-share__art"
              data-character-art={image?.startsWith('/assets/gate-7/') || undefined}
              style={image ? { backgroundImage: `url(${image})` } : undefined}
              role="img"
              aria-label={
                snapshot.identityName
                  ? `${snapshot.identityName}的公开人物画面`
                  : snapshot.worldName
                    ? `${snapshot.worldName}的世界意象`
                    : '答案秘境的世界邀请'
              }
            />
            <div className="growth-public-share__copy">
              <Eyebrow>{snapshot.worldName ?? '答案秘境'} / 来自一位旅人的发现</Eyebrow>
              <h1>{snapshot.identityName ?? '你的另一面，藏在哪个世界？'}</h1>
              <p>{snapshot.description}</p>
              {snapshot.kind === 'PROFILE' && snapshot.profileSummary ? (
                <div className="gate8-public-profile" aria-label="公开阶段画像摘要">
                  <dl>
                    <div>
                      <dt>世界覆盖</dt>
                      <dd>{snapshot.profileSummary.exploredWorldCount} 个</dd>
                    </div>
                    <div>
                      <dt>不同测试</dt>
                      <dd>{snapshot.profileSummary.completedTestFamilyCount} 个</dd>
                    </div>
                    <div>
                      <dt>当前证据</dt>
                      <dd>{profileConfidenceLabel[snapshot.profileSummary.maturity]}</dd>
                    </div>
                  </dl>
                  <ul>
                    {snapshot.profileSummary.dimensions.map((dimension) => (
                      <li key={dimension.dimensionId}>
                        <span>
                          {dimensionLabel[dimension.dimensionId] ?? dimension.dimensionId}
                        </span>
                        <meter min={0} max={100} value={dimension.value}>
                          {dimension.value}
                        </meter>
                        <strong>{Math.round(dimension.value)}</strong>
                      </li>
                    ))}
                  </ul>
                  {snapshot.profileSummary.identities.length ? (
                    <p>
                      公开身份摘要：
                      {snapshot.profileSummary.identities
                        .map((identity) => `${identity.worldName}·${identity.displayName}`)
                        .join('、')}
                    </p>
                  ) : null}
                  <small>
                    此页面固定为分享创建时的公开摘要；不含答案、账号标识、完整私人画像、订单、支付或邀请数据。
                  </small>
                </div>
              ) : null}
              <div className="growth-share-brand">
                答案秘境<span>在不同世界里，发现不同侧面的自己</span>
              </div>
              <PrimaryCTA
                onClick={() =>
                  onNavigate(snapshot.testSlug ? testIntroPath(snapshot.testSlug) : '/worlds')
                }
              >
                {snapshot.cta}
              </PrimaryCTA>
              <small>
                无需先注册 · 完成后再决定是否保存
                <br />
                趣味探索与阶段观察，不是心理诊断。
              </small>
              {attributionMessage ? (
                <p className="growth-attribution-note" role="status">
                  {attributionMessage}
                </p>
              ) : null}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

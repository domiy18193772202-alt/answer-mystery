'use client';

import { useGrowthQuery, type CollectionResponse } from '../../_lib/growth-client';
import { ShareAction } from '../growth/share-action';
import { Eyebrow, SecondaryCTA } from '../shared/client-ui';
import { Topbar } from '../navigation/client-chrome';
import { archivedResultVisual, type RuntimeWorld } from '../../_lib/published-client';

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

export function CollectionScreen({
  onHome,
  onWorlds,
  worlds,
}: {
  onHome: () => void;
  onWorlds: () => void;
  worlds: readonly RuntimeWorld[];
}) {
  const collection = useGrowthQuery<CollectionResponse>('/api/me/identities');
  const groups = [...new Set(collection.data?.entries.map((entry) => entry.worldId) ?? [])];

  return (
    <div className="page-frame collection-page">
      <Topbar light meta="COLLECTION / IDENTITIES" onHome={onHome} />
      <main id="main-content">
        <header className="collection-heading">
          <Eyebrow>身份图鉴 / IDENTITY ARCHIVE</Eyebrow>
          <h1>身份图鉴</h1>
          <p>你在探索中真正获得过的身份，都会收藏在这里。</p>
        </header>

        {collection.loading ? (
          <section aria-live="polite" className="archive-state">
            <Eyebrow>正在读取</Eyebrow>
            <h2>正在整理你已获得的身份…</h2>
          </section>
        ) : collection.error ? (
          <section className="archive-state" role="alert">
            <Eyebrow>暂时不可用</Eyebrow>
            <h2>身份图鉴没有成功载入</h2>
            <SecondaryCTA onClick={collection.retry}>重新读取</SecondaryCTA>
          </section>
        ) : collection.data?.entries.length === 0 ? (
          <section className="collection-empty-experience">
            <div className="archive-state archive-state--empty">
              <Eyebrow>身份图鉴 / 尚待点亮</Eyebrow>
              <h2>
                <span>你的身份图鉴</span>
                <span>尚未点亮</span>
              </h2>
              <p>
                完成不同世界的选择并保存，你获得的真实身份会收藏在这里。下方仅为尚待点亮的位置。
              </p>
              <SecondaryCTA onClick={onWorlds}>完成第一个秘境</SecondaryCTA>
            </div>
            <div aria-label="未解锁身份位置预览" className="locked-collection-grid">
              {worlds.map((world) => (
                <article key={world.id} style={{ backgroundImage: `url(${world.image})` }}>
                  <span aria-hidden="true" className="locked-collection-grid__veil" />
                  <div>
                    <small>尚待点亮</small>
                    <strong aria-label={`${world.title}身份尚未解锁`}>??</strong>
                    <span>{world.title}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : (
          <>
            <p className="collection-count" role="status">
              已获得身份 {collection.data?.totalIdentities ?? 0} 个
            </p>
            {collection.data && !collection.data.authenticated ? (
              <p className="growth-saved-note">
                这些身份暂存在当前访客会话。到“我的”保存后，才会归入账号。
              </p>
            ) : null}
            {groups.map((worldId) => (
              <section className="growth-collection-group" key={worldId}>
                <h2>
                  {collection.data?.entries.find((entry) => entry.worldId === worldId)?.worldName}
                </h2>
                <div className="collection-grid">
                  {collection.data?.entries
                    .filter((entry) => entry.worldId === worldId)
                    .map((entry) => {
                      const visual = archivedResultVisual(
                        entry.characterId,
                        entry.displayName,
                        entry.worldSlug ?? entry.worldId,
                        entry.worldName,
                        entry.portraitAsset,
                      );
                      return (
                        <article
                          aria-labelledby={`collection-${entry.worldId}-${entry.characterId}`}
                          className="collection-identity"
                          key={`${entry.worldId}:${entry.characterId}`}
                        >
                          <div
                            aria-label={visual.imageAlt}
                            className="collection-identity__image"
                            role="img"
                            style={{ backgroundImage: `url(${visual.image})` }}
                          />
                          <div className="collection-identity__veil" />
                          <div className="collection-identity__copy">
                            <Eyebrow>已获得身份 / {entry.worldName}</Eyebrow>
                            <div className="collection-identity__heading">
                              <h3 id={`collection-${entry.worldId}-${entry.characterId}`}>
                                {entry.displayName}
                              </h3>
                              <strong aria-label={`最高契合度 ${entry.highestMatchScore}%`}>
                                {Math.round(entry.highestMatchScore * 10) / 10}%
                              </strong>
                            </div>
                            <dl className="collection-entry-facts">
                              <div>
                                <dt>首次获得</dt>
                                <dd>{formatDate(entry.firstAcquiredAt)}</dd>
                              </div>
                              <div>
                                <dt>获得次数</dt>
                                <dd>×{entry.acquiredCount}</dd>
                              </div>
                              <div>
                                <dt>最近解锁</dt>
                                <dd>{formatDate(entry.lastAcquiredAt)}</dd>
                              </div>
                            </dl>
                            <ShareAction
                              target={{ kind: 'IDENTITY', attemptId: entry.latestAttemptId }}
                            />
                          </div>
                        </article>
                      );
                    })}
                </div>
              </section>
            ))}
            <section className="archive-actions">
              <div>
                <Eyebrow>新的身份仍在门后</Eyebrow>
                <h2>继续完成真实开放的世界，图鉴才会增加。</h2>
              </div>
              <SecondaryCTA onClick={onWorlds}>继续探索</SecondaryCTA>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

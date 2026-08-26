'use client';

import { useUserCollection } from '../../_lib/use-user-archive';
import { Eyebrow, SecondaryCTA } from '../shared/client-ui';
import { Topbar } from '../navigation/client-chrome';
import { archivedResultVisual } from '../../_lib/published-client';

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
}: {
  onHome: () => void;
  onWorlds: () => void;
}) {
  const collection = useUserCollection();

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
        ) : !collection.authenticated || collection.data?.entries.length === 0 ? (
          <section className="archive-state archive-state--empty">
            <Eyebrow>尚未获得身份</Eyebrow>
            <h2>完成一次测试并保存后，真实身份会出现在这里</h2>
            <p>未获得的角色不会以锁定卡片或假进度出现。</p>
            <SecondaryCTA onClick={onWorlds}>去发现世界</SecondaryCTA>
          </section>
        ) : (
          <>
            <p className="collection-count" role="status">
              已获得身份 {collection.data?.totalIdentities ?? 0} 个
            </p>
            <div className="collection-grid">
              {collection.data?.entries.map((entry) => {
                const visual = archivedResultVisual(
                  entry.characterId,
                  entry.displayName,
                  entry.worldSlug ?? entry.worldId,
                  entry.worldName,
                );
                return (
                  <article
                    aria-labelledby={`collection-${entry.characterId}`}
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
                        <h2 id={`collection-${entry.characterId}`}>{entry.displayName}</h2>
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
                      </dl>
                    </div>
                  </article>
                );
              })}
            </div>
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

'use client';

import { useUserAttemptHistory } from '../../_lib/use-user-archive';
import { Eyebrow, PrimaryCTA, SecondaryCTA, TraitRow } from '../shared/client-ui';
import { Topbar } from '../navigation/client-chrome';
import { archivedResultVisual } from '../../_lib/published-client';

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function MysteryScreen({
  onHome,
  onRetake,
  onWorlds,
}: {
  onHome: () => void;
  onRetake: () => void;
  onWorlds: () => void;
}) {
  const archive = useUserAttemptHistory();
  const latest = archive.data?.attempts[0] ?? null;
  const latestVisual = latest
    ? archivedResultVisual(
        latest.finalCharacterId,
        latest.displayName,
        latest.worldSlug ?? latest.worldId,
        latest.worldName,
      )
    : null;

  return (
    <div className="page-frame mystery-page">
      <Topbar light meta="MY MYSTERY / SAVED JOURNEYS" onHome={onHome} />
      <main id="main-content">
        <header className="mystery-heading">
          <Eyebrow>我的秘境 / SAVED RECORDS</Eyebrow>
          <h1>我的秘境</h1>
          <p>这里收纳你已经保存的探索记录。</p>
        </header>

        {archive.loading ? (
          <section aria-live="polite" className="archive-state">
            <Eyebrow>正在读取</Eyebrow>
            <h2>正在整理你的探索记录…</h2>
          </section>
        ) : archive.error ? (
          <section className="archive-state" role="alert">
            <Eyebrow>暂时不可用</Eyebrow>
            <h2>记录没有成功载入</h2>
            <p>已保存的记录不会因此改变，可以稍后重试。</p>
            <SecondaryCTA onClick={archive.retry}>重新读取</SecondaryCTA>
          </section>
        ) : !archive.authenticated || !latest ? (
          <section className="archive-state archive-state--empty">
            <Eyebrow>还没有已保存记录</Eyebrow>
            <h2>完成一次测试并保存后，你的秘境记录会出现在这里</h2>
            <p>这里不会用虚构进度填补尚未发生的探索。</p>
            <PrimaryCTA onClick={onWorlds} trail="进入">
              去探索世界
            </PrimaryCTA>
          </section>
        ) : (
          <>
            <section className="archive-overview" aria-label="秘境记录概览">
              <div className="archive-overview__identity">
                <div
                  aria-label={latestVisual?.imageAlt}
                  className="archive-overview__image"
                  role="img"
                  style={{ backgroundImage: `url(${latestVisual?.image})` }}
                />
                <div className="archive-overview__copy">
                  <Eyebrow>最近一次身份 / {latest.worldName}</Eyebrow>
                  <h2>{latest.displayName}</h2>
                  <strong>{Math.round(latest.matchScore * 10) / 10}%</strong>
                  <p>{latest.oneLineResult}</p>
                  <TraitRow traits={latest.fourKeywords} />
                </div>
              </div>
              <dl className="archive-stats">
                <div>
                  <dt>历史测试数量</dt>
                  <dd>{archive.data?.total ?? 0}</dd>
                </div>
                <div>
                  <dt>已探索世界数</dt>
                  <dd>{archive.data?.exploredWorldCount ?? 0}</dd>
                </div>
                <div>
                  <dt>最近测试时间</dt>
                  <dd>{formatDate(latest.completedAt)}</dd>
                </div>
              </dl>
            </section>

            <section className="archive-history" aria-labelledby="archive-history-heading">
              <div className="section-heading-row">
                <div>
                  <Eyebrow>已保存的测试记录</Eyebrow>
                  <h2 id="archive-history-heading">历史探索</h2>
                </div>
                <span>{archive.data?.total ?? 0} 条</span>
              </div>
              <ol className="archive-history__list">
                {archive.data?.attempts.map((attempt) => (
                  <li key={attempt.attemptId}>
                    <div>
                      <strong>{attempt.displayName}</strong>
                      <span>{Math.round(attempt.matchScore * 10) / 10}%</span>
                    </div>
                    <p>
                      {attempt.worldName} · {formatDate(attempt.completedAt)}
                    </p>
                    <small>{attempt.oneLineResult}</small>
                  </li>
                ))}
              </ol>
            </section>

            <section className="archive-actions">
              <div>
                <Eyebrow>继续探索</Eyebrow>
                <h2>再完成一次测试，会新增一条独立记录。</h2>
                <p>完成更多秘境后，这里会逐步记录你的探索轨迹。</p>
              </div>
              <PrimaryCTA onClick={onRetake} trail="开始">
                再测一次
              </PrimaryCTA>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

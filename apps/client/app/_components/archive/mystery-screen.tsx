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
          <Eyebrow>我的秘境 / 探索记录</Eyebrow>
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
          <section className="mystery-empty-experience">
            <div className="archive-state archive-state--empty">
              <Eyebrow>还没有保存记录</Eyebrow>
              <h2>
                <span>从第一个世界开始</span>
                <span>留下此刻的你</span>
              </h2>
              <p>保存后，这里会呈现你的真实记录。预览区仅为未来档案的结构示意。</p>
              <PrimaryCTA onClick={onWorlds} trail="进入">
                去探索世界
              </PrimaryCTA>
            </div>

            <div aria-label="我的秘境结构示意，不是真实用户结果" className="mystery-preview">
              <div className="mystery-preview__heading">
                <div>
                  <Eyebrow>结构示意 / 非真实结果</Eyebrow>
                  <h2>当前阶段画像</h2>
                </div>
                <span>非真实结果</span>
              </div>
              <div className="mystery-preview__profile">
                <div>
                  <span>阶段完整度</span>
                  <strong>随探索逐步形成</strong>
                </div>
                <progress aria-label="示例阶段画像完整度" max="100" value="38" />
              </div>
              <dl className="mystery-preview__features">
                {[
                  ['当前阶段画像', '汇合不同世界的判断倾向'],
                  ['探索记录', '保留每一次独立探索'],
                  ['身份图鉴', '收藏真正获得过的身份'],
                  ['时间变化', '回看不同阶段的变化轨迹'],
                  ['重复特征', '识别跨世界反复出现的信号'],
                  ['推荐补全方向', '提示尚待探索的判断维度'],
                ].map(([title, copy]) => (
                  <div key={title}>
                    <dt>{title}</dt>
                    <dd>{copy}</dd>
                  </div>
                ))}
              </dl>
            </div>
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
                  <dt>历史探索数量</dt>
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
                  <Eyebrow>已保存的探索</Eyebrow>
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
                <h2>再完成一次探索，会新增一条独立记录。</h2>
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

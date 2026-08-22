'use client';

import { Eyebrow, PrimaryCTA } from '../shared/client-ui';
import { Topbar } from '../navigation/client-chrome';
import { RESULT_IMAGE, WORLDS, type World } from '../client-contract';

export function MysteryScreen({
  saved,
  onHome,
  onWorlds,
}: {
  saved: boolean;
  onHome: () => void;
  onWorlds: () => void;
}) {
  return (
    <div className="page-frame mystery-page">
      <Topbar light meta="2026 夏 / 阶段 01" onHome={onHome} />
      <main id="main-content">
        <header className="mystery-heading">
          <Eyebrow>我的秘境 / CURRENT STAGE</Eyebrow>
          <h1>
            此刻的我，
            <br />
            像一位观局者
          </h1>
          <p>不同世界正在一起拼出现在的你。</p>
        </header>
        {saved ? (
          <p className="saved-notice" role="status">
            三国身份已保存，画像完整度更新至 69%
          </p>
        ) : null}
        <div className="mystery-layout">
          <section className="mystery-world-composition" aria-label="多个世界共同形成的当前画像">
            <div className="mystery-world-composition__core">
              <span>CURRENT STAGE</span>
              <strong aria-label="画像完整度 69%">69%</strong>
              <p>三个世界信号，正在汇成同一张画像。</p>
            </div>
            {(Object.values(WORLDS) as World[]).map((world) => (
              <article
                className={`mystery-world-fragment mystery-world-fragment--${world.id}`}
                key={world.id}
              >
                <div
                  aria-label={world.imageAlt}
                  className="mystery-world-fragment__image"
                  role="img"
                  style={{ backgroundImage: `url(${world.image})` }}
                />
                <div>
                  <span>{world.shortTitle}</span>
                  <strong>
                    {world.id === 'sanguo'
                      ? '长期判断'
                      : world.id === 'greek'
                        ? '克制表达'
                        : '未知应对'}
                  </strong>
                  <small>{world.id === 'rpg' ? '形成中' : '已确认'}</small>
                </div>
              </article>
            ))}
          </section>
          <div className="mystery-traits">
            <section className="mystery-trait-section mystery-trait-section--stable">
              <Eyebrow>稳定特征 / REPEATED SIGNALS</Eyebrow>
              <h2>反复出现的选择方式</h2>
              <ul className="large-traits">
                <li>长期判断</li>
                <li>克制行动</li>
                <li>结构化谋略</li>
              </ul>
            </section>
            <div className="forming-grid">
              <section className="mystery-trait-section">
                <Eyebrow>正在形成</Eyebrow>
                <h2>在压力下如何分配信任</h2>
                <p>还需要新的世界情境继续验证。</p>
              </section>
              <section className="mystery-trait-section">
                <Eyebrow>尚不明确</Eyebrow>
                <h2>面对未知时会冒多大风险</h2>
                <p>RPG 世界会补上这一块。</p>
              </section>
            </div>
          </div>
        </div>
        <section className="recent-exploration">
          <div className="section-heading-row">
            <div>
              <Eyebrow>最近探索</Eyebrow>
              <h2>刚刚形成的身份</h2>
            </div>
            <span>本次新确认 +6%</span>
          </div>
          <button className="identity-row" onClick={() => window.history.back()} type="button">
            <span
              aria-hidden="true"
              className="identity-row__accent"
              style={{ backgroundImage: `url(${RESULT_IMAGE})` }}
            />
            <span>
              <strong>诸葛亮 · 87%</strong>
              <small>三国秘境 · 今天</small>
            </span>
            <span>查看记录</span>
          </button>
        </section>
        <section className="next-world-card">
          <div
            aria-label={WORLDS.rpg.imageAlt}
            className="next-world-card__image"
            role="img"
            style={{ backgroundImage: `url(${WORLDS.rpg.image})` }}
          />
          <div className="next-world-card__copy">
            <Eyebrow>下一次，用新世界补全画像</Eyebrow>
            <h2>进入 RPG · 看你如何面对未知</h2>
            <PrimaryCTA onClick={onWorlds} trail="进入">
              继续探索
            </PrimaryCTA>
          </div>
        </section>
      </main>
    </div>
  );
}

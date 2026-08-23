'use client';

import { Eyebrow, PrimaryCTA, SecondaryCTA, WorldCard, WorldHero } from '../shared/client-ui';
import { Topbar } from '../navigation/client-chrome';
import { WORLDS, type WorldId } from '../client-contract';

export function HomeScreen({
  onNavigate,
  onWorld,
}: {
  onNavigate: (path: string, transition?: boolean) => void;
  onWorld: (world: WorldId) => void;
}) {
  return (
    <div className="page-frame home-page">
      <Topbar meta="EXPLORE / 01" onHome={() => onNavigate('/')} />
      <main id="main-content">
        <div className="home-layout">
          <WorldHero
            className="home-flagship"
            eyebrow="FLAGSHIP WORLD · 约 4 分钟"
            image={WORLDS.sanguo.image}
            imageAlt={WORLDS.sanguo.imageAlt}
            prompt="在乱世里，你会把什么留到最后？"
            title="三国秘境"
          >
            <PrimaryCTA onClick={() => onNavigate(WORLDS.sanguo.path, true)} trail="进入">
              进入三国秘境
            </PrimaryCTA>
          </WorldHero>

          <div className="home-context">
            <section className="home-stage-brief">
              <Eyebrow>本地游客体验 / 当前会话</Eyebrow>
              <h2>本次体验只生成本地结果</h2>
              <div className="stage-summary">
                <p>完成三国首测后，会在当前浏览器会话生成本次结果。</p>
                <strong aria-label="当前状态：本地游客体验">本地</strong>
              </div>
              <div aria-hidden="true" className="stage-summary__line" />
            </section>

            <section className="continue-card home-continue">
              <Eyebrow>长期秘境档案</Eyebrow>
              <h2>尚未建立阶段画像</h2>
              <p>登录、云端保存与跨世界画像属于后续 Gate；当前不会写入。</p>
              <SecondaryCTA onClick={() => onNavigate('/worlds')}>查看筹备中的世界</SecondaryCTA>
            </section>
          </div>
        </div>

        <section aria-labelledby="more-worlds" className="home-worlds">
          <div className="section-heading-row">
            <div>
              <Eyebrow>下一扇门</Eyebrow>
              <h2 id="more-worlds">多个世界，同一个你</h2>
            </div>
            <SecondaryCTA onClick={() => onNavigate('/worlds')}>全部世界</SecondaryCTA>
          </div>
          <div className="world-card-grid world-card-grid--home">
            <WorldCard
              accent={WORLDS.greek.accent}
              description={WORLDS.greek.description}
              eyebrow="RECOMMENDED / WORLD 02"
              image={WORLDS.greek.image}
              imageAlt={WORLDS.greek.imageAlt}
              meta={`${WORLDS.greek.questionCount} · ${WORLDS.greek.status}`}
              onClick={() => onWorld('greek')}
              title={WORLDS.greek.title}
            />
            <WorldCard
              accent={WORLDS.rpg.accent}
              description={WORLDS.rpg.description}
              eyebrow="FORMING / WORLD 03"
              image={WORLDS.rpg.image}
              imageAlt={WORLDS.rpg.imageAlt}
              meta={`${WORLDS.rpg.questionCount} · ${WORLDS.rpg.status}`}
              onClick={() => onWorld('rpg')}
              title={WORLDS.rpg.title}
            />
          </div>
        </section>
      </main>
    </div>
  );
}

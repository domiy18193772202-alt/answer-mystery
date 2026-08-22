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
            eyebrow="FLAGSHIP WORLD · 约 3 分钟"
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
              <Eyebrow>我的当前秘境 / 画像完整度</Eyebrow>
              <h2>你的画像正在变得清晰</h2>
              <div className="stage-summary">
                <p>长期判断反复出现，风险姿态仍在形成。</p>
                <strong aria-label="画像完整度 69%">69%</strong>
              </div>
              <div aria-hidden="true" className="stage-summary__line">
                <span />
              </div>
            </section>

            <section className="continue-card home-continue">
              <Eyebrow>继续探索</Eyebrow>
              <h2>完成另一个世界，补全你的选择轮廓</h2>
              <p>不是重做一次测试，而是从新的语境里看见同一个你。</p>
              <SecondaryCTA onClick={() => onNavigate('/worlds')}>查看全部世界</SecondaryCTA>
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
              meta="12 题 · 约 4 分钟"
              onClick={() => onWorld('greek')}
              title={WORLDS.greek.title}
            />
            <WorldCard
              accent={WORLDS.rpg.accent}
              description={WORLDS.rpg.description}
              eyebrow="FORMING / WORLD 03"
              image={WORLDS.rpg.image}
              imageAlt={WORLDS.rpg.imageAlt}
              meta="16 题 · 约 6 分钟"
              onClick={() => onWorld('rpg')}
              title={WORLDS.rpg.title}
            />
          </div>
        </section>
      </main>
    </div>
  );
}

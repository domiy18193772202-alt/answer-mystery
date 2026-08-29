'use client';

import type { RuntimeWorld } from '../../_lib/published-client';
import { Topbar } from '../navigation/client-chrome';
import { HomeProgress } from '../growth/home-progress';
import {
  activateButtonFromKeyboard,
  Eyebrow,
  PrimaryCTA,
  SecondaryCTA,
  WorldCard,
} from '../shared/client-ui';

const HERO_WORLD_SLUGS = ['three-kingdoms', 'shanhai', 'jianghu', 'afterlight'] as const;

function worldType(world: RuntimeWorld): string {
  return world.slug === 'three-kingdoms' ? '推荐' : '可探索';
}

function HeroWorldFragment({ world, onEnter }: { world: RuntimeWorld; onEnter: () => void }) {
  return (
    <button
      aria-label={`进入${world.title}：${world.question}`}
      className="platform-hero__fragment"
      onClick={onEnter}
      onKeyDown={activateButtonFromKeyboard}
      style={{ backgroundImage: `url(${world.image})` }}
      type="button"
    >
      <span>{worldType(world)}</span>
      <strong>
        <span className="platform-hero__fragment-full">{world.title}</span>
        <span className="platform-hero__fragment-short">{world.shortTitle}</span>
      </strong>
    </button>
  );
}

export function HomeScreen({
  onNavigate,
  onWorld,
  worlds,
}: {
  onNavigate: (path: string, transition?: boolean) => void;
  onWorld: (world: RuntimeWorld) => void;
  worlds: readonly RuntimeWorld[];
}) {
  const availableWorlds = worlds.filter((world) => world.available);
  const startWorld =
    availableWorlds.find((world) => world.slug === 'three-kingdoms') ?? availableWorlds[0];
  const heroWorlds = HERO_WORLD_SLUGS.map((slug) =>
    worlds.find((world) => world.slug === slug),
  ).filter((world): world is RuntimeWorld => Boolean(world));

  if (!startWorld) return null;

  return (
    <div className="page-frame home-page">
      <Topbar
        meta={`MULTI-WORLD / ${String(worlds.length).padStart(2, '0')}`}
        onHome={() => onNavigate('/')}
      />
      <main id="main-content">
        <section aria-labelledby="platform-hero-title" className="platform-hero">
          <div className="platform-hero__copy">
            <Eyebrow>每一次选择，都更靠近此刻的你</Eyebrow>
            <p className="platform-hero__brand">答案秘境</p>
            <h1 id="platform-hero-title">
              <span>在不同世界里，</span>
              <span>发现不同侧面的自己</span>
            </h1>
            <p className="platform-hero__lead">
              进入三国、山海、西游、王者荣耀、末日与希腊神话做出选择。每一次探索都会留下一个身份，多个世界会逐渐拼出这个阶段的你。
            </p>
            <div className="platform-hero__actions">
              <PrimaryCTA onClick={() => onWorld(startWorld)} trail="进入">
                开始探索
              </PrimaryCTA>
              <SecondaryCTA onClick={() => onNavigate('/worlds')}>查看所有秘境</SecondaryCTA>
            </div>
            <p className="platform-hero__access-note">无需注册即可开始，完成后再决定是否保存。</p>
            <ul className="platform-hero__promise" aria-label="产品价值">
              <li>一个世界，一个身份</li>
              <li>多次探索，一份阶段画像</li>
              <li>持续记录，看见变化中的你</li>
            </ul>
          </div>

          <div className="platform-hero__gateway" aria-label="多个可探索世界">
            {heroWorlds.map((world) => (
              <HeroWorldFragment key={world.id} onEnter={() => onWorld(world)} world={world} />
            ))}
          </div>
        </section>

        <section aria-labelledby="world-explorer-title" className="home-worlds" id="world-explorer">
          <div className="section-heading-row home-worlds__heading">
            <div>
              <Eyebrow>六个世界 / 下一段旅程</Eyebrow>
              <h2 id="world-explorer-title">选择一个世界，开启你的探索</h2>
              <p>六个世界使用同一套清晰入口，却会把你放进完全不同的处境与选择。</p>
            </div>
            <SecondaryCTA onClick={() => onNavigate('/worlds')}>进入秘境索引</SecondaryCTA>
          </div>
          <div className="world-card-grid world-card-grid--home">
            {worlds.map((world, index) => (
              <WorldCard
                accent={world.accent}
                description={world.question}
                eyebrow={`${worldType(world)} / ${String(index + 1).padStart(2, '0')}`}
                featured={world.slug === 'three-kingdoms'}
                image={world.image}
                imageAlt={world.imageAlt}
                key={world.id}
                meta={`${world.questionCount} · ${world.duration} · ${world.status}`}
                onClick={() => onWorld(world)}
                title={world.title}
              />
            ))}
          </div>
        </section>

        <section aria-labelledby="journey-title" className="home-journey">
          <div className="home-journey__heading">
            <Eyebrow>WHY CONTINUE / 为什么继续</Eyebrow>
            <h2 id="journey-title">每一次测试，都会让你更接近此刻的自己</h2>
          </div>
          <ol className="home-journey__steps">
            {[
              ['01', '获得一个身份', '完成一个世界的选择，发现你在这段情境中最接近的身份。'],
              ['02', '留下一段记录', '保存这次结果，让当下的判断与特征成为可以回看的档案。'],
              [
                '03',
                '拼出这个阶段的你',
                '跨世界的重复特征会逐渐汇合，形成此刻而非永久的阶段画像。',
              ],
            ].map(([index, title, copy]) => (
              <li key={index}>
                <span>{index}</span>
                <h3>{title}</h3>
                <p>{copy}</p>
              </li>
            ))}
          </ol>
        </section>

        <HomeProgress onNavigate={onNavigate} />
      </main>
    </div>
  );
}

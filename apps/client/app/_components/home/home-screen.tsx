'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Eyebrow, PrimaryCTA, SecondaryCTA, WorldCard, WorldHero } from '../shared/client-ui';
import { Topbar } from '../navigation/client-chrome';
import type { RuntimeWorld } from '../../_lib/published-client';

function HomeFlagship({ world, onEnter }: { world: RuntimeWorld; onEnter: () => void }) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const pointerFrameRef = useRef<number | null>(null);
  const boundsRef = useRef<DOMRect | null>(null);
  const [ambientActive, setAmbientActive] = useState(false);

  useEffect(() => {
    const node = wrapperRef.current;
    if (!node) return;

    let inView = true;
    const syncActivity = () => setAmbientActive(inView && document.visibilityState === 'visible');
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncActivity();
    });
    const resizeObserver = new ResizeObserver(() => {
      boundsRef.current = node.getBoundingClientRect();
    });
    observer.observe(node);
    resizeObserver.observe(node);
    document.addEventListener('visibilitychange', syncActivity);
    syncActivity();

    return () => {
      observer.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', syncActivity);
      if (pointerFrameRef.current !== null) window.cancelAnimationFrame(pointerFrameRef.current);
    };
  }, []);

  const moveLineField = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const wrapper = event.currentTarget;
    const { left, top, width, height } = boundsRef.current ?? wrapper.getBoundingClientRect();
    const x = ((event.clientX - left) / width - 0.5) * 6;
    const y = ((event.clientY - top) / height - 0.5) * 4;
    if (pointerFrameRef.current !== null) window.cancelAnimationFrame(pointerFrameRef.current);
    pointerFrameRef.current = window.requestAnimationFrame(() => {
      wrapper.style.setProperty('--ambient-x', `${x.toFixed(2)}px`);
      wrapper.style.setProperty('--ambient-y', `${y.toFixed(2)}px`);
      pointerFrameRef.current = null;
    });
  };

  const resetLineField = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.style.setProperty('--ambient-x', '0px');
    event.currentTarget.style.setProperty('--ambient-y', '0px');
  };

  return (
    <div
      className={`home-flagship-wrap ${ambientActive ? 'is-ambient-active' : ''}`.trim()}
      onPointerEnter={(event) => {
        boundsRef.current = event.currentTarget.getBoundingClientRect();
      }}
      onPointerLeave={resetLineField}
      onPointerMove={moveLineField}
      ref={wrapperRef}
    >
      <WorldHero
        className="home-flagship"
        eyebrow={`FLAGSHIP WORLD · ${world.duration}`}
        image={world.image}
        imageAlt={world.imageAlt}
        prompt={world.question}
        title={world.title}
      >
        <PrimaryCTA onClick={onEnter} trail="进入">
          进入{world.title}
        </PrimaryCTA>
      </WorldHero>
    </div>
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
  const flagship =
    worlds.find((world) => world.slug === 'three-kingdoms' && world.available) ??
    worlds.find((world) => world.available) ??
    worlds[0];
  const additionalWorlds = worlds.filter((world) => world.id !== flagship?.id);

  if (!flagship) return null;

  return (
    <div className="page-frame home-page">
      <Topbar meta="EXPLORE / 01" onHome={() => onNavigate('/')} />
      <main id="main-content">
        <div className="home-layout">
          <HomeFlagship onEnter={() => onWorld(flagship)} world={flagship} />

          <div className="home-context">
            <section className="home-stage-brief">
              <Eyebrow>访客探索 / 随时开始</Eyebrow>
              <h2>无需注册即可开始</h2>
              <div className="stage-summary">
                <p>答题进度会在本次会话中保留；完成后，你可以选择把这次探索收入我的秘境。</p>
                <strong aria-label="当前状态：访客探索">访客</strong>
              </div>
              <div aria-hidden="true" className="stage-summary__line" />
            </section>

            <section className="continue-card home-continue">
              <Eyebrow>长期秘境档案</Eyebrow>
              <h2>探索轨迹仍待展开</h2>
              <p>完成更多秘境后，这里会逐步记录你的探索轨迹。</p>
              <SecondaryCTA onClick={() => onNavigate('/worlds')}>查看全部秘境</SecondaryCTA>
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
            {additionalWorlds.map((world, index) => (
              <WorldCard
                accent={world.accent}
                description={world.description}
                eyebrow={`${world.available ? 'OPEN' : 'FORMING'} / WORLD ${String(index + 2).padStart(2, '0')}`}
                image={world.image}
                imageAlt={world.imageAlt}
                key={world.id}
                meta={`${world.questionCount} · ${world.status}`}
                onClick={() => onWorld(world)}
                title={world.title}
              />
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

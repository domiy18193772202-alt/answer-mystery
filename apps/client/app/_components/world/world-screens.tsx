'use client';

import { Eyebrow, PrimaryCTA, TestMeta, Wordmark, WorldCard } from '../shared/client-ui';
import { BackButton, Topbar } from '../navigation/client-chrome';
import { WORLDS, type World, type WorldId } from '../client-contract';
import { FORMAL_THREE_KINGDOMS_CONTENT } from '../../_lib/three-kingdoms-integration';

export function WorldEntryScreen({
  world,
  onBack,
  onStart,
  onHome,
  onUnavailable,
}: {
  world: World;
  onBack: () => void;
  onStart: () => void;
  onHome: () => void;
  onUnavailable: () => void;
}) {
  const available = world.id === 'sanguo';
  const testName = available ? FORMAL_THREE_KINGDOMS_CONTENT.test.displayName : world.question;
  const description = available
    ? FORMAL_THREE_KINGDOMS_CONTENT.test.introduction
    : world.description;

  return (
    <main className="world-entry" id="main-content">
      <div
        aria-label={world.imageAlt}
        className="world-entry__visual"
        role="img"
        style={{ backgroundImage: `url(${world.image})` }}
      >
        <div className="world-entry__visual-veil" />
        <div className="world-entry__visual-header">
          <BackButton onClick={onBack} />
          <Wordmark onClick={onHome} />
        </div>
        <div className="world-entry__visual-title">
          <Eyebrow>{world.index}</Eyebrow>
          <h1>{world.title}</h1>
        </div>
      </div>
      <section className="world-entry__brief">
        <div>
          <Eyebrow>测试 · 选择中的你</Eyebrow>
          <h2>{testName}</h2>
          <p>{description} 没有知识问答，也没有标准答案。</p>
        </div>
        <TestMeta
          items={[
            { label: '题数', value: world.questionCount },
            { label: '时间', value: world.duration },
            { label: '记录', value: available ? '当前会话暂存' : '尚未开放' },
          ]}
        />
        <div className="world-entry__action">
          <PrimaryCTA
            onClick={available ? onStart : onUnavailable}
            trail={available ? '进入' : '预览'}
          >
            {available ? '开始探索' : '查看同一体验核心'}
          </PrimaryCTA>
          <p>
            {available
              ? '无需登录。完成后由正式模型计算基础身份，答案只暂存在当前浏览器会话。'
              : '该世界使用同一套导航、测试、身份与档案结构；正式内容暂未开放。'}
          </p>
        </div>
      </section>
    </main>
  );
}

export function WorldsScreen({
  onHome,
  onWorld,
}: {
  onHome: () => void;
  onWorld: (world: WorldId) => void;
}) {
  return (
    <div className="page-frame worlds-page">
      <Topbar meta="WORLD INDEX / 03" onHome={onHome} />
      <main id="main-content">
        <header className="worlds-heading">
          <Eyebrow>同一个入口系统，不同世界气候</Eyebrow>
          <h1>世界正在打开</h1>
          <p>世界视觉、Accent 与微动效可以变化；导航、排版与操作保持一致。</p>
        </header>
        <div className="world-card-grid world-card-grid--index">
          {(Object.values(WORLDS) as World[]).map((world, index) => (
            <WorldCard
              accent={world.accent}
              description={world.description}
              eyebrow={`WORLD 0${index + 1}`}
              featured={world.id === 'sanguo'}
              image={world.image}
              imageAlt={world.imageAlt}
              key={world.id}
              meta={`${world.questionCount} · ${world.duration} · ${world.status}`}
              onClick={() => onWorld(world.id)}
              title={world.title}
            />
          ))}
        </div>
      </main>
    </div>
  );
}

export function WorldTransition({ world }: { world: World }) {
  return (
    <div
      aria-label={`正在进入${world.title}`}
      aria-live="polite"
      className="world-transition"
      role="status"
    >
      <div className="world-transition__image" style={{ backgroundImage: `url(${world.image})` }} />
      <div className="world-transition__door world-transition__door--left" />
      <div className="world-transition__door world-transition__door--right" />
      <div className="world-transition__copy">
        <span>ENTER WORLD</span>
        <strong>{world.title}</strong>
      </div>
    </div>
  );
}

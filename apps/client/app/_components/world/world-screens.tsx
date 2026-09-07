'use client';

import { Eyebrow, PrimaryCTA, TestMeta, Wordmark, WorldCard } from '../shared/client-ui';
import { BackButton, Topbar } from '../navigation/client-chrome';
import type { PublishedClientDefinition, RuntimeWorld } from '../../_lib/published-client';
import {
  useGrowthQuery,
  type ProfileResponse,
  type WorldAccessResponse,
} from '../../_lib/growth-client';
import { ShareAction } from '../growth/share-action';

export function WorldEntryScreen({
  world,
  onBack,
  onStart,
  onHome,
  onUnavailable,
  definition,
  onBenefits,
}: {
  world: RuntimeWorld;
  onBack: () => void;
  onStart: () => void;
  onHome: () => void;
  onUnavailable: () => void;
  definition: PublishedClientDefinition | null;
  onBenefits: () => void;
}) {
  const available = world.available;
  const access = useGrowthQuery<WorldAccessResponse>('/api/worlds/access');
  const decision = access.data?.entries.find((entry) => entry.worldId === world.id);
  const testName = definition?.test.name ?? world.question;
  const description = definition?.test.description ?? world.description;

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
          <Eyebrow>WORLD / {world.shortTitle}</Eyebrow>
          <h1>{world.title}</h1>
        </div>
      </div>
      <section className="world-entry__brief">
        <div>
          <Eyebrow>选择 · 看见不同的你</Eyebrow>
          <h2>{testName}</h2>
          <p>{description} 没有知识问答，也没有标准答案。</p>
        </div>
        <TestMeta
          items={[
            { label: '题数', value: world.questionCount },
            { label: '时间', value: world.duration },
            { label: '记录', value: available ? '完成后可保存' : '尚未开放' },
          ]}
        />
        <div className="world-entry__action">
          <PrimaryCTA
            onClick={!available ? onUnavailable : decision?.allowed ? onStart : onBenefits}
            disabled={available && !decision}
            trail={available ? '进入' : '预览'}
          >
            {!available
              ? '查看世界预告'
              : !decision
                ? '正在确认探索状态…'
                : decision.allowed
                  ? '开始探索'
                  : '查看所需权益'}
          </PrimaryCTA>
          {access.error ? (
            <p role="alert">
              {access.error}{' '}
              <button className="text-link" type="button" onClick={access.retry}>
                重试
              </button>
            </p>
          ) : null}
          <p>
            {decision && !decision.allowed
              ? '这项体验需要对应权益。你可以先查看权益，也可以返回秘境选择免费世界。'
              : available
                ? '无需登录即可开始。完成所有选择后，将揭晓与你最接近的世界身份；你也可以随后保存这次探索。'
                : '这扇门后的内容仍在准备中，当前不会生成身份或探索记录。'}
          </p>
          {available ? (
            <ShareAction target={{ kind: 'WORLD', worldSlug: world.slug }} label="分享这个世界" />
          ) : null}
        </div>
      </section>
    </main>
  );
}

export function WorldsScreen({
  onHome,
  onWorld,
  worlds,
}: {
  onHome: () => void;
  onWorld: (world: RuntimeWorld) => void;
  worlds: readonly RuntimeWorld[];
}) {
  const progress = useGrowthQuery<ProfileResponse>('/api/me/profile');
  const access = useGrowthQuery<WorldAccessResponse>('/api/worlds/access');
  const completed = new Set(
    progress.data?.profile?.worldDistribution.map((entry) => entry.worldId) ?? [],
  );
  const recommended = worlds.find((world) => world.available && !completed.has(world.id));
  return (
    <div className="page-frame worlds-page">
      <Topbar meta={`WORLD INDEX / ${String(worlds.length).padStart(2, '0')}`} onHome={onHome} />
      <main id="main-content">
        <header className="worlds-heading">
          <Eyebrow>ALL WORLDS / 秘境索引</Eyebrow>
          <h1>
            <span>选择一个世界，</span>
            <span>开启你的探索</span>
          </h1>
          <p>
            首发秘境已经开放，更多秘境会持续加入。每完成一次探索，你会获得一个独立身份；继续进入不同世界，它们才会逐渐拼出这个阶段的你。
          </p>
        </header>
        <div className="world-card-grid world-card-grid--index">
          {worlds.map((world, index) => {
            const decision = access.data?.entries.find((entry) => entry.worldId === world.id);
            const status = !world.available
              ? '尚未开放'
              : decision
                ? decision.allowed
                  ? decision.reason === 'FREE'
                    ? '可直接探索'
                    : '权益已解锁'
                  : '需解锁权益'
                : '查看探索条件';
            return (
              <WorldCard
                accent={world.accent}
                description={world.question}
                eyebrow={`${completed.has(world.id) ? '已完成' : world.id === recommended?.id ? '推荐下一世界' : '可探索'} / ${String(index + 1).padStart(2, '0')}`}
                featured={world.id === recommended?.id}
                image={world.image}
                imageAlt={world.imageAlt}
                key={world.id}
                meta={`${world.questionCount} · ${world.duration} · ${status}`}
                onClick={() => onWorld(world)}
                title={world.title}
              />
            );
          })}
        </div>
      </main>
    </div>
  );
}

export function WorldTransition({ world }: { world: RuntimeWorld }) {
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

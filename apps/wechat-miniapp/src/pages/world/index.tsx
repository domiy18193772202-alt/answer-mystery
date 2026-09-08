import { useCallback, useState, type CSSProperties } from 'react';
import { Button, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useLoad, useRouter, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { buildMiniappSharePayload } from '@answer-mystery/presentation';
import type { MiniappDefinition } from '../../contracts';
import { LocalReviewNotice, PageError, PageLoading, WorldGlyph } from '../../components/states';
import { userMessageFor } from '../../lib/errors';
import { testPath } from '../../lib/navigation';
import { getMiniappApi, miniappEnvironment } from '../../services/api';

export default function WorldPage() {
  const router = useRouter();
  const worldSlug = router.params.slug ?? '';
  const [definition, setDefinition] = useState<MiniappDefinition | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const world = (await getMiniappApi().getCatalog()).find(
        (candidate) => candidate.slug === worldSlug,
      );
      if (!world) throw new Error('world_missing');
      const next = await getMiniappApi().getDefinition(world.testSlug);
      setDefinition(next);
      setError('');
      await Taro.setNavigationBarTitle({ title: next.world.name });
    } catch (cause) {
      setError(userMessageFor(cause, 'load'));
    } finally {
      setLoading(false);
    }
  }, [worldSlug]);

  useLoad(() => void load());
  useShareAppMessage(() =>
    buildMiniappSharePayload({
      worldSlug: definition?.world.slug ?? worldSlug,
      worldName: definition?.world.name ?? '这个秘境',
    }),
  );
  useShareTimeline(() => ({
    title: buildMiniappSharePayload({
      worldSlug: definition?.world.slug ?? worldSlug,
      worldName: definition?.world.name ?? '这个秘境',
    }).title,
    query: `slug=${encodeURIComponent(definition?.world.slug ?? worldSlug)}`,
  }));

  if (loading) return <PageLoading label="正在展开这段故事…" />;
  if (!definition) return <PageError message={error} onRetry={() => void load()} />;

  const { world, test } = definition;
  return (
    <ScrollView className="page page--world" scrollY enhanced showScrollbar={false}>
      <View className="safe-shell">
        {miniappEnvironment === 'LOCAL_REVIEW' ? <LocalReviewNotice compact /> : null}
        <View className="world-hero" style={{ '--world-accent': world.accent } as CSSProperties}>
          <WorldGlyph symbol={world.symbol} accent={world.accent} />
          <Text className="eyebrow">现在可进入 · {world.questionCount} 题</Text>
          <Text className="display-title">{world.name}</Text>
          <Text className="world-hero__question">{test.name}</Text>
          <Text className="lead">{test.description}</Text>
        </View>

        <View className="story-acts">
          {(test.experience?.acts ?? []).map((act, index) => (
            <View className="story-act" key={act.id}>
              <Text className="story-act__index">{String(index + 1).padStart(2, '0')}</Text>
              <View>
                <Text className="story-act__title">{act.title}</Text>
                <Text className="muted">{act.introduction}</Text>
                <Text className="story-act__range">
                  第 {act.startQuestion}–{act.endQuestion} 题
                </Text>
              </View>
            </View>
          ))}
        </View>

        <View className="start-panel">
          <Text className="section-title">开始前，只记住一件事</Text>
          <Text className="muted">
            没有标准答案。选择此刻更自然的做法；你可以先以访客身份完成全部内容。
          </Text>
          <Button
            className="button button--primary"
            onClick={() => void Taro.navigateTo({ url: testPath(test.slug) })}
          >
            开始探索 · 约 {test.estimatedMinutes} 分钟
          </Button>
          <Button className="button button--quiet" openType="share">
            分享这个秘境
          </Button>
        </View>
      </View>
    </ScrollView>
  );
}

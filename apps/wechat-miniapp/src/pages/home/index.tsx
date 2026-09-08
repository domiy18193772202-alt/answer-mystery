import { useCallback, useState } from 'react';
import { Button, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import type { MiniappWorld } from '../../contracts';
import { LocalReviewNotice, PageError, PageLoading, WorldGlyph } from '../../components/states';
import { userMessageFor } from '../../lib/errors';
import { worldPath } from '../../lib/navigation';
import { getMiniappApi, miniappEnvironment } from '../../services/api';

export default function HomePage() {
  const [worlds, setWorlds] = useState<readonly MiniappWorld[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setWorlds(await getMiniappApi().getCatalog());
      setError('');
    } catch (cause) {
      setError(userMessageFor(cause, 'catalog'));
    } finally {
      setLoading(false);
    }
  }, []);

  useDidShow(() => void load());

  if (loading && worlds.length === 0) return <PageLoading />;
  if (error && worlds.length === 0)
    return <PageError message={error} onRetry={() => void load()} />;

  return (
    <ScrollView className="page page--home" scrollY enhanced showScrollbar={false}>
      <View className="safe-shell">
        {miniappEnvironment === 'LOCAL_REVIEW' ? <LocalReviewNotice /> : null}
        <View className="home-hero">
          <Text className="eyebrow">答案秘境 · 趣味互动测试</Text>
          <Text className="display-title">走进一个世界，看看你会成为谁</Text>
          <Text className="lead">
            每个秘境都有一组真实情境。无需注册，完成选择后即可看到完整的免费人物结果。
          </Text>
          <View className="hero-promise" aria-label="产品说明">
            <Text>无需注册</Text>
            <Text>完整基础结果</Text>
            <Text>历史不会覆盖</Text>
          </View>
        </View>

        <View className="section-heading">
          <View>
            <Text className="eyebrow">选择当前开放秘境</Text>
            <Text className="section-title">你想先走进哪一段故事？</Text>
          </View>
          <Text className="section-count">{worlds.length} 个世界</Text>
        </View>

        <View className="world-list">
          {worlds.map((world, index) => (
            <Button
              key={world.id}
              className="world-card"
              hoverClass="world-card--pressed"
              onClick={() => void Taro.navigateTo({ url: worldPath(world.slug) })}
            >
              <WorldGlyph symbol={world.symbol} accent={world.accent} />
              <View className="world-card__copy">
                <Text className="eyebrow">秘境 {String(index + 1).padStart(2, '0')}</Text>
                <Text className="world-card__title">{world.name}</Text>
                <Text className="world-card__question">{world.testName}</Text>
                <Text className="muted">{world.shortDescription}</Text>
                <View className="world-card__meta">
                  <Text>{world.questionCount} 题</Text>
                  <Text>约 {world.estimatedMinutes} 分钟</Text>
                  <Text>现在可进入</Text>
                </View>
              </View>
              <Text className="world-card__arrow">→</Text>
            </Button>
          ))}
        </View>

        <View className="quiet-note">
          <Text>这是一项娱乐体验，不是心理诊断。不同阶段再次测试，旧结果仍会留在时间线里。</Text>
        </View>
      </View>
    </ScrollView>
  );
}

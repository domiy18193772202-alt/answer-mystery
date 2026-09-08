import { useCallback, useMemo, useState } from 'react';
import { Button, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useLoad } from '@tarojs/taro';
import type { StageProfileResponse } from '@answer-mystery/schemas';
import {
  dimensionBehaviorTitleFor,
  dimensionChangeDirectionFor,
} from '@answer-mystery/presentation';
import { EmptyState, LocalReviewNotice, PageError, PageLoading } from '../../../components/states';
import { changeLabel, profileConfidenceLabel } from '../../../lib/display';
import { userMessageFor } from '../../../lib/errors';
import { testPath } from '../../../lib/navigation';
import { getMiniappApi, miniappEnvironment } from '../../../services/api';

export default function ProfilePage() {
  const [response, setResponse] = useState<StageProfileResponse | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setResponse(await getMiniappApi().getProfile());
      setError('');
    } catch (cause) {
      setError(userMessageFor(cause, 'load'));
    } finally {
      setLoading(false);
    }
  }, []);
  useLoad(() => void load());

  const strongestClues = useMemo(
    () =>
      (response?.profile?.globalDimensions ?? [])
        .flatMap((dimension, sourceIndex) =>
          dimension.value === null ? [] : [{ ...dimension, sourceIndex }],
        )
        .sort(
          (left, right) =>
            Math.abs(right.value! - 50) - Math.abs(left.value! - 50) ||
            left.sourceIndex - right.sourceIndex,
        )
        .slice(0, 3),
    [response],
  );

  if (loading) return <PageLoading label="正在连接你在不同秘境留下的线索…" />;
  if (!response) return <PageError message={error} onRetry={() => void load()} />;
  const profile = response.profile;
  if (!profile) {
    return (
      <ScrollView className="page" scrollY enhanced showScrollbar={false}>
        <View className="safe-shell">
          {miniappEnvironment === 'LOCAL_REVIEW' ? <LocalReviewNotice /> : null}
          <EmptyState
            title="还没有形成阶段画像"
            detail={
              miniappEnvironment === 'LOCAL_REVIEW'
                ? '本地审查模式不伪造长期画像。接入开发后端并完成探索后，这里才会出现真实汇总。'
                : '完成一些秘境后，这里会连接跨世界反复出现的线索。'
            }
            action="去探索秘境"
            onAction={() => void Taro.switchTab({ url: '/pages/home/index' })}
          />
        </View>
      </ScrollView>
    );
  }

  const materialChanges = profile.dimensionChanges.filter(
    (item) => item.classification !== 'NO_MATERIAL_CHANGE',
  );
  return (
    <ScrollView className="page page--profile" scrollY enhanced showScrollbar={false}>
      <View className="safe-shell">
        <View className="page-intro">
          <Text className="eyebrow">当前阶段</Text>
          <Text className="display-title">这是此刻反复出现的你</Text>
          <Text className="lead">
            根据 {profile.exploredWorldCount} 个秘境、{profile.completedTestFamilyCount}{' '}
            类测试形成；同类测试只让最近一次参与当前观察，旧结果仍完整保留。
          </Text>
          <Text className="profile-confidence">
            {profileConfidenceLabel[profile.profileConfidence]}
          </Text>
        </View>

        <View className="result-section clue-section">
          <Text className="eyebrow">先看结论</Text>
          <Text className="section-title">目前最明显的几条线索</Text>
          {strongestClues.length ? (
            strongestClues.map((clue) => (
              <View className="clue-card" key={clue.dimensionId}>
                <Text>{dimensionBehaviorTitleFor(clue.dimensionId, clue.value!)}</Text>
                <Text className="muted">来自 {clue.contributingWorldCount} 个世界的重复观察</Text>
              </View>
            ))
          ) : (
            <Text className="muted">现在证据还不多，继续探索后再看哪些倾向会反复出现。</Text>
          )}
        </View>

        <View className="evidence-grid">
          <View>
            <Text>{profile.exploredWorldCount}</Text>
            <Text>已探索世界</Text>
          </View>
          <View>
            <Text>{profile.completedTestFamilyCount}</Text>
            <Text>不同测试</Text>
          </View>
          <View>
            <Text>{profile.completedTestCount}</Text>
            <Text>历史完成</Text>
          </View>
        </View>

        <View className="result-section">
          <Text className="eyebrow">最近变化</Text>
          <Text className="section-title">不是永久标签，而是一段阶段记录</Text>
          {!profile.previousProfileId ? (
            <Text className="muted">
              这是第一份阶段记录；有了更多探索或再次测试后，才会出现可比较的变化。
            </Text>
          ) : materialChanges.length ? (
            materialChanges.map((change) => (
              <View className="change-row" key={change.dimensionId}>
                <View>
                  <Text>{dimensionChangeDirectionFor(change.dimensionId, change.delta)}</Text>
                  <Text className="muted">{changeLabel[change.classification]}</Text>
                </View>
              </View>
            ))
          ) : (
            <Text className="muted">
              与上一份阶段记录相比，目前没有足够明显、值得特别提示的变化。
            </Text>
          )}
        </View>

        <View className="result-section">
          <Button className="details-toggle" onClick={() => setDetailsOpen((open) => !open)}>
            <View>
              <Text className="details-toggle__title">
                查看 {profile.globalDimensions.length} 项详细倾向
              </Text>
              <Text className="muted">数值是产品内阶段刻度，不是准确率或诊断概率</Text>
            </View>
            <Text>{detailsOpen ? '收起' : '展开'}</Text>
          </Button>
          {detailsOpen ? (
            <View className="dimension-list">
              {profile.globalDimensions.map((dimension) => (
                <View className="dimension-row" key={dimension.dimensionId}>
                  <View className="dimension-row__heading">
                    <Text>
                      {dimension.value === null
                        ? '这项倾向仍待观察'
                        : dimensionBehaviorTitleFor(dimension.dimensionId, dimension.value)}
                    </Text>
                    <Text>{dimension.value === null ? '—' : Math.round(dimension.value)}</Text>
                  </View>
                  <View className="meter">
                    <View className="meter__fill" style={{ width: `${dimension.value ?? 0}%` }} />
                  </View>
                  <Text className="muted">
                    {dimension.contributingWorldCount} 个世界 ·{' '}
                    {dimension.contributingTestFamilyCount} 类测试
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {profile.recommendation ? (
          <View className="start-panel">
            <Text className="eyebrow">下一段线索</Text>
            <Text className="section-title">
              去 {profile.recommendation.worldName} 看看另一面的你
            </Text>
            <Button
              className="button button--primary"
              onClick={() =>
                void Taro.navigateTo({ url: testPath(profile.recommendation!.testSlug) })
              }
            >
              开始推荐测试
            </Button>
          </View>
        ) : null}
        <View className="quiet-note">
          <Text>这里描述的是当前阶段，不是永久性格、心理诊断或对未来的保证。</Text>
        </View>
      </View>
    </ScrollView>
  );
}

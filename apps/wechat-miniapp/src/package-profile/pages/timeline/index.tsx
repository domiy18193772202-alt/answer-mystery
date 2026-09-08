import { useCallback, useState } from 'react';
import { Button, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useLoad } from '@tarojs/taro';
import type { ProfileTimelinePageResponse } from '@answer-mystery/schemas';
import { EmptyState, LocalReviewNotice, PageError, PageLoading } from '../../../components/states';
import { changeLabel, displayDate } from '../../../lib/display';
import { userMessageFor } from '../../../lib/errors';
import { resultPath } from '../../../lib/navigation';
import { getMiniappApi, miniappEnvironment } from '../../../services/api';

export default function TimelinePage() {
  const [timeline, setTimeline] = useState<ProfileTimelinePageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setTimeline(await getMiniappApi().getTimeline());
      setError('');
    } catch (cause) {
      setError(userMessageFor(cause, 'load'));
    } finally {
      setLoading(false);
    }
  }, []);
  useLoad(() => void load());

  if (loading) return <PageLoading label="正在按时间铺开记录…" />;
  if (!timeline) return <PageError message={error} onRetry={() => void load()} />;
  return (
    <ScrollView className="page page--timeline" scrollY enhanced showScrollbar={false}>
      <View className="safe-shell">
        {miniappEnvironment === 'LOCAL_REVIEW' ? <LocalReviewNotice compact /> : null}
        <View className="page-intro">
          <Text className="eyebrow">探索时间线</Text>
          <Text className="display-title">每份结果都留在它发生的那一天</Text>
          <Text className="lead">再次测试不会覆盖上一次。阶段记录只负责连接这些独立快照。</Text>
        </View>
        {timeline.events.length ? (
          <View className="timeline-list">
            {timeline.events.map((event) => (
              <View className="timeline-event" key={event.id}>
                <View className="timeline-event__dot" />
                <View className="timeline-event__body">
                  <Text className="eyebrow">{displayDate(event.occurredAt)}</Text>
                  {event.type === 'TEST_COMPLETED' || event.type === 'RETAKE' ? (
                    <>
                      <Text className="timeline-event__title">
                        {event.type === 'RETAKE' ? '再次走进' : '第一次走进'}
                        {event.worldName}
                      </Text>
                      <Text className="muted">当时更接近：{event.identityName}</Text>
                      {event.profileChange ? (
                        <Text className="timeline-event__change">
                          {changeLabel[event.profileChange]}
                        </Text>
                      ) : null}
                      <Button
                        className="text-button text-button--left"
                        onClick={() => void Taro.navigateTo({ url: resultPath(event.attemptId) })}
                      >
                        查看当时的完整结果 →
                      </Button>
                    </>
                  ) : event.type === 'PROFILE_CHECKPOINT' ? (
                    <>
                      <Text className="timeline-event__title">形成一份新的阶段观察</Text>
                      <Text className="muted">
                        {event.legacyBaseline
                          ? '这是从既有历史建立的第一份基线。'
                          : changeLabel[event.overallChange]}
                      </Text>
                    </>
                  ) : event.type === 'CLAIM_CONTINUITY' ? (
                    <>
                      <Text className="timeline-event__title">访客历史已连续保留</Text>
                      <Text className="muted">
                        共有 {event.claimedAttemptCount} 份探索接续到当前身份。
                      </Text>
                    </>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        ) : (
          <EmptyState
            title="时间线还是空的"
            detail="完成第一个秘境后，这里会留下当时的结果。"
            action="回到首页"
            onAction={() => void Taro.switchTab({ url: '/pages/home/index' })}
          />
        )}
      </View>
    </ScrollView>
  );
}

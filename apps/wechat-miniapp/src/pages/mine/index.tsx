import { useCallback, useState } from 'react';
import { Button, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import type { MiniappHistoryItem } from '../../contracts';
import { EmptyState, LocalReviewNotice, PageError, PageLoading } from '../../components/states';
import { displayDate } from '../../lib/display';
import { userMessageFor } from '../../lib/errors';
import { resultPath } from '../../lib/navigation';
import { getMiniappApi, miniappEnvironment } from '../../services/api';
import { createIdentityAdapter, type IdentityStatus } from '../../services/identity';

const TIMELINE_PATH = '/package-profile/pages/timeline/index';
const PROFILE_PATH = '/package-profile/pages/profile/index';
const ACCOUNT_PATH = '/package-profile/pages/account/index';

export default function MinePage() {
  const [history, setHistory] = useState<readonly MiniappHistoryItem[]>([]);
  const [identity, setIdentity] = useState<IdentityStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const api = getMiniappApi();
      const adapter = createIdentityAdapter(miniappEnvironment, api);
      const [nextHistory, nextIdentity] = await Promise.all([
        api.getHistory(),
        adapter.getStatus(),
      ]);
      setHistory(nextHistory);
      setIdentity(nextIdentity);
      setError('');
    } catch (cause) {
      setError(userMessageFor(cause, 'load'));
    } finally {
      setLoading(false);
    }
  }, []);

  useDidShow(() => void load());

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const receipt = await createIdentityAdapter(
        miniappEnvironment,
        getMiniappApi(),
      ).saveGuestHistory();
      setMessage(receipt.message);
      await load();
    } catch (cause) {
      setMessage(userMessageFor(cause, 'identity'));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !identity) return <PageLoading label="正在整理你的探索…" />;
  if (error && !identity) return <PageError message={error} onRetry={() => void load()} />;

  return (
    <ScrollView className="page page--mine" scrollY enhanced showScrollbar={false}>
      <View className="safe-shell">
        {miniappEnvironment === 'LOCAL_REVIEW' ? <LocalReviewNotice /> : null}
        <View className="mine-hero">
          <Text className="eyebrow">我的秘境</Text>
          <Text className="display-title">
            每次抵达，都会留下<Text className="mine-title-tail">当时的你</Text>
          </Text>
          <Text className="lead">
            旧结果不会被新结果改写。阶段画像只会在已有记录之上，讲述目前更常出现的线索。
          </Text>
          <View className="identity-pill">
            <Text>{identity?.label ?? '访客探索'}</Text>
            <Text>{identity?.canSaveAcrossDevices ? '可跨设备保留' : '只在当前设备'}</Text>
          </View>
          <Button
            className={`button button--primary${saving ? ' control--disabled' : ''}`}
            disabled={saving}
            onClick={() => void save()}
          >
            {saving
              ? '正在保留…'
              : miniappEnvironment === 'LOCAL_REVIEW'
                ? '把记录保留在本机'
                : '连接微信并保存记录'}
          </Button>
          {message ? <Text className="action-message">{message}</Text> : null}
        </View>

        <View className="mine-links">
          <Button
            className="feature-link"
            onClick={() => void Taro.navigateTo({ url: TIMELINE_PATH })}
          >
            <Text className="feature-link__mark">线</Text>
            <View>
              <Text className="feature-link__title">探索时间线</Text>
              <Text className="muted">按发生时间回看每份独立结果</Text>
            </View>
            <Text>→</Text>
          </Button>
          <Button
            className="feature-link"
            onClick={() => void Taro.navigateTo({ url: PROFILE_PATH })}
          >
            <Text className="feature-link__mark">章</Text>
            <View>
              <Text className="feature-link__title">当前阶段画像</Text>
              <Text className="muted">看跨秘境反复出现的行动倾向</Text>
            </View>
            <Text>→</Text>
          </Button>
          <Button
            className="feature-link"
            onClick={() => void Taro.navigateTo({ url: ACCOUNT_PATH })}
          >
            <Text className="feature-link__mark">设</Text>
            <View>
              <Text className="feature-link__title">
                {miniappEnvironment === 'LOCAL_REVIEW' ? '本机记录设置' : '账号与数据'}
              </Text>
              <Text className="muted">
                {miniappEnvironment === 'LOCAL_REVIEW'
                  ? '清除当前设备里的审查记录'
                  : '查看账号状态或申请注销账号'}
              </Text>
            </View>
            <Text>→</Text>
          </Button>
        </View>

        <View className="section-heading">
          <View>
            <Text className="eyebrow">最近抵达</Text>
            <Text className="section-title">你的独立结果</Text>
          </View>
          <Text className="section-count">{history.length} 份</Text>
        </View>
        {history.length ? (
          <View className="history-list">
            {history.map((item) => (
              <Button
                className="history-card"
                key={item.attemptId}
                onClick={() => void Taro.navigateTo({ url: resultPath(item.attemptId) })}
              >
                <View>
                  <Text className="eyebrow">
                    {item.worldName} · {displayDate(item.completedAt)}
                  </Text>
                  <Text className="history-card__title">{item.identityName}</Text>
                  {item.oneLineResult ? <Text className="muted">{item.oneLineResult}</Text> : null}
                </View>
                <View className="history-card__side">
                  {item.retake ? <Text className="retake-badge">再次测试</Text> : null}
                  <Text>→</Text>
                </View>
              </Button>
            ))}
          </View>
        ) : (
          <EmptyState
            title="还没有抵达记录"
            detail="从首页选一个秘境，无需注册就能开始。"
            action="去选择秘境"
            onAction={() => void Taro.switchTab({ url: '/pages/home/index' })}
          />
        )}
        <View className="quiet-note">
          <Text>当前产品不需要手机号、位置、通讯录或支付信息。</Text>
        </View>
      </View>
    </ScrollView>
  );
}

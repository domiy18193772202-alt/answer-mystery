import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Image, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useLoad, useRouter, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import {
  buildMiniappSharePayload,
  dimensionChangeDirectionFor,
  selectNotableRetakeChanges,
} from '@answer-mystery/presentation';
import type { ResultProfileEvolutionResponse } from '@answer-mystery/schemas';
import type { MiniappResultView } from '../../contracts';
import { LocalReviewNotice, PageError, PageLoading, WorldGlyph } from '../../components/states';
import { changeLabel, displayDate } from '../../lib/display';
import { userMessageFor } from '../../lib/errors';
import { goMine, testPath } from '../../lib/navigation';
import { getMiniappApi, miniappEnvironment } from '../../services/api';
import { createIdentityAdapter } from '../../services/identity';

export default function ResultPage() {
  const router = useRouter();
  const attemptId = router.params.attemptId ?? '';
  const [view, setView] = useState<MiniappResultView | null>(null);
  const [evolution, setEvolution] = useState<ResultProfileEvolutionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [error, setError] = useState('');
  const [portraitState, setPortraitState] = useState<'loading' | 'ready' | 'fallback'>('loading');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const api = getMiniappApi();
      const nextView = await api.getResult(attemptId);
      setPortraitState(nextView.result.portraitAsset ? 'loading' : 'fallback');
      setView(nextView);
      setError('');
      await Taro.setNavigationBarTitle({ title: `${nextView.world.name} · 你的答案` });
      try {
        setEvolution(await api.getEvolution(attemptId));
      } catch {
        setEvolution(null);
      }
    } catch (cause) {
      setError(userMessageFor(cause, 'load'));
    } finally {
      setLoading(false);
    }
  }, [attemptId]);

  useLoad(() => void load());
  useEffect(() => {
    if (!view) return;
    const timer = setTimeout(() => setRevealed(true), 650);
    return () => clearTimeout(timer);
  }, [view]);
  const sharePayload = useMemo(
    () =>
      buildMiniappSharePayload({
        worldSlug: view?.world.slug ?? 'three-kingdoms',
        worldName: view?.world.name ?? '这个秘境',
        ...(!view?.localReview && view
          ? { identityName: view.result.displayName, oneLineResult: view.result.oneLineResult }
          : {}),
      }),
    [view],
  );
  useShareAppMessage(() => sharePayload);
  useShareTimeline(() => ({
    title: sharePayload.title,
    query: `slug=${encodeURIComponent(view?.world.slug ?? 'three-kingdoms')}`,
  }));

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const receipt = await createIdentityAdapter(
        miniappEnvironment,
        getMiniappApi(),
      ).saveGuestHistory();
      setSaveMessage(receipt.message);
    } catch (cause) {
      setSaveMessage(userMessageFor(cause, 'identity'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoading label="正在让人物从故事里显形…" />;
  if (!view) return <PageError message={error} onRetry={() => void load()} />;

  const { result, projection, characterProfile, world } = view;
  const notableChanges = selectNotableRetakeChanges(evolution);
  return (
    <ScrollView className="page page--result" scrollY enhanced showScrollbar={false}>
      <View className="safe-shell result-shell">
        {view.localReview ? <LocalReviewNotice /> : null}

        <View className={`result-reveal${revealed ? ' result-reveal--ready' : ''}`}>
          <View className={`result-portrait result-portrait--${portraitState}`}>
            {result.portraitAsset ? (
              <Image
                className="result-portrait__image"
                src={result.portraitAsset}
                mode="aspectFill"
                aria-label={`${result.displayName}人物画面`}
                onLoad={() => setPortraitState('ready')}
                onError={() => setPortraitState('fallback')}
              />
            ) : null}
            <View className="result-portrait__fallback">
              <WorldGlyph symbol={world.symbol} accent={world.accent} />
            </View>
            <View className="result-portrait__veil" />
          </View>
          <View className="result-identity">
            <Text className="eyebrow">
              {view.localReview ? '固定版式预览' : '你在这段故事里更接近'}
            </Text>
            <Text className="result-name">{result.displayName}</Text>
            <Text className="result-line">{result.oneLineResult}</Text>
            {!view.localReview ? (
              <Text className="result-match">
                相似线索 {Math.round(result.displaySimilarity)} / 100
              </Text>
            ) : null}
            <View className="keyword-row">
              {result.fourKeywords.map((keyword) => (
                <Text key={keyword}>{keyword}</Text>
              ))}
            </View>
          </View>
        </View>

        <View className="result-section">
          <Text className="eyebrow">为什么是这位人物</Text>
          <Text className="section-title">答案落在具体选择里</Text>
          <View className="reason-list">
            {projection.why.slice(0, 3).map((reason, index) => (
              <View className="reason-card" key={reason.id}>
                <Text className="reason-card__number">{String(index + 1).padStart(2, '0')}</Text>
                <View>
                  <Text className="reason-card__title">{reason.title}</Text>
                  <Text className="muted">{reason.explanation}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        <View className="result-section result-section--contrast">
          <Text className="eyebrow">相似，但不是同一个人</Text>
          <Text className="section-title">你们之间的三处差别</Text>
          {projection.differences.slice(0, 3).map((difference) => (
            <View className="contrast-row" key={difference.id}>
              <Text className="contrast-row__title">{difference.title}</Text>
              <Text className="muted">{difference.explanation}</Text>
            </View>
          ))}
        </View>

        {characterProfile ? (
          <View className="result-section profile-story">
            <Text className="eyebrow">人物档案</Text>
            <Text className="section-title">先认识真实故事里的 {result.displayName}</Text>
            <Text className="profile-story__lead">{characterProfile.biographySummary}</Text>
            <View className="profile-story__columns">
              <View>
                <Text className="mini-heading">擅长的事</Text>
                {characterProfile.strengths.slice(0, 3).map((item) => (
                  <Text className="line-item" key={item}>
                    · {item}
                  </Text>
                ))}
              </View>
              <View>
                <Text className="mini-heading">需要留意</Text>
                {characterProfile.blindSpots.slice(0, 3).map((item) => (
                  <Text className="line-item" key={item}>
                    · {item}
                  </Text>
                ))}
              </View>
            </View>
            <View className="event-list">
              {characterProfile.representativeEvents.slice(0, 2).map((event) => (
                <View key={event.title}>
                  <Text className="mini-heading">{event.title}</Text>
                  <Text className="muted">{event.description}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {notableChanges.length ? (
          <View className="result-section change-section">
            <Text className="eyebrow">与你上次相比</Text>
            <Text className="section-title">最值得注意的 {notableChanges.length} 项变化</Text>
            {notableChanges.map((change) => (
              <View className="change-row" key={`${change.scope}:${change.dimensionId}`}>
                <View>
                  <Text>{dimensionChangeDirectionFor(change.dimensionId, change.delta)}</Text>
                  <Text className="muted">
                    {change.scope === 'global' ? '跨秘境倾向' : '这个秘境里的倾向'} ·{' '}
                    {changeLabel[change.classification]}
                  </Text>
                </View>
                <Text className="change-row__date">
                  {evolution?.retake ? displayDate(evolution.retake.previousCompletedAt) : ''}
                </Text>
              </View>
            ))}
            <Text className="footnote">前后两次结果会分别留在时间线里；这里不会覆盖旧结果。</Text>
          </View>
        ) : null}

        <View className="result-section">
          <Text className="eyebrow">还可能遇见</Text>
          <Text className="section-title">相邻的三种人物方向</Text>
          <View className="related-list">
            {projection.relatedCharacters.slice(0, 3).map((character) => (
              <View className="related-card" key={character.id}>
                <Text className="related-card__name">{character.displayName}</Text>
                <Text className="muted">
                  {'reason' in character
                    ? character.reason
                    : `${character.identityLine}。${character.keywords.slice(0, 2).join('、')}。`}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <View className="result-actions safe-bottom">
          <Button
            className={`button button--primary${saving ? ' control--disabled' : ''}`}
            disabled={saving}
            onClick={() => void save()}
          >
            {saving ? '正在保留…' : view.localReview ? '保留到本机' : '保存这次探索'}
          </Button>
          <Button className="button button--secondary" openType="share">
            {view.localReview ? '分享这个秘境' : '分享这份结果'}
          </Button>
          <Button
            className="button button--secondary"
            onClick={() => void Taro.navigateTo({ url: testPath(world.testSlug, true) })}
          >
            再测一次，保留前后结果
          </Button>
          <Button className="text-button" onClick={() => void goMine()}>
            去“我的”看历史
          </Button>
          {saveMessage ? <Text className="action-message">{saveMessage}</Text> : null}
        </View>

        <View className="quiet-note">
          <Text>这是一项娱乐体验，不是心理诊断。人物相似不代表你们完全相同。</Text>
        </View>
      </View>
    </ScrollView>
  );
}

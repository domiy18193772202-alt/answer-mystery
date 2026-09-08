import { useCallback, useMemo, useState } from 'react';
import { Button, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useLoad, useRouter } from '@tarojs/taro';
import { advanceBranchState, presentQuestion, type TypedResponse } from '@answer-mystery/domain';
import type { AttemptRecordDto } from '@answer-mystery/schemas';
import type { MiniappDefinition } from '../../contracts';
import { QuestionInput, type AnswerDraft } from '../../components/question-input';
import { PageError, PageLoading } from '../../components/states';
import { userMessageFor } from '../../lib/errors';
import { resultPath } from '../../lib/navigation';
import { getMiniappApi } from '../../services/api';

function responseForBranch(answer: AttemptRecordDto['answers'][number]): TypedResponse {
  return answer.response ?? { type: 'single-choice', optionId: answer.optionId };
}

function resumeIndex(definition: MiniappDefinition, attempt: AttemptRecordDto): number {
  const answered = new Set(attempt.answers.map((answer) => answer.questionId));
  const firstMissing = definition.questions.findIndex((question) => !answered.has(question.id));
  return firstMissing < 0 ? Math.max(0, definition.questions.length - 1) : firstMissing;
}

export default function TestPage() {
  const router = useRouter();
  const testSlug = router.params.slug ?? '';
  const retake = router.params.retake === '1';
  const [definition, setDefinition] = useState<MiniappDefinition | null>(null);
  const [attempt, setAttempt] = useState<AttemptRecordDto | null>(null);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState<AnswerDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const api = getMiniappApi();
      const nextDefinition = await api.getDefinition(testSlug);
      const nextAttempt = await api.startAttempt({ testSlug, ...(retake ? { retake: true } : {}) });
      setDefinition(nextDefinition);
      setAttempt(nextAttempt);
      setIndex(resumeIndex(nextDefinition, nextAttempt));
      setError('');
      await Taro.setNavigationBarTitle({ title: nextDefinition.world.name });
    } catch (cause) {
      setError(userMessageFor(cause, 'load'));
    } finally {
      setLoading(false);
    }
  }, [retake, testSlug]);

  useLoad(() => void load());

  const branchState = useMemo(() => {
    let state: Readonly<Record<string, number>> = {
      ...(definition?.test.experience?.initialBranchState ?? {}),
    };
    for (const question of definition?.questions.slice(0, index) ?? []) {
      const answer = attempt?.answers.find((candidate) => candidate.questionId === question.id);
      if (answer)
        state = advanceBranchState(question.presentation, responseForBranch(answer), state);
    }
    return state;
  }, [attempt?.answers, definition, index]);

  const rawQuestion = definition?.questions[index];
  const question = useMemo(
    () =>
      rawQuestion ? { ...rawQuestion, ...presentQuestion(rawQuestion, branchState) } : undefined,
    [branchState, rawQuestion],
  );
  const savedAnswer = question
    ? attempt?.answers.find((answer) => answer.questionId === question.id)
    : undefined;

  const leave = async () => {
    const response = await Taro.showModal({
      title: '先离开这次探索？',
      content: '已经继续过的选择会保留；当前还没继续的这一题不会保存。',
      confirmText: '先离开',
      cancelText: '继续作答',
    });
    if (response.confirm) await Taro.navigateBack();
  };

  const next = async () => {
    if (!attempt || !definition || !question || !draft || busy) return;
    setBusy(true);
    setError('');
    try {
      const updated = await getMiniappApi().saveAnswer({
        attemptId: attempt.attemptId,
        questionId: question.id,
        optionId: draft.optionId,
        ...(draft.response ? { response: draft.response } : {}),
      });
      setAttempt(updated);
      setDraft(null);
      if (index < definition.questions.length - 1) {
        setIndex((current) => current + 1);
        return;
      }
      const completed = await getMiniappApi().completeAttempt(attempt.attemptId);
      if (completed.status !== 'completed' || !completed.result) {
        throw new Error('completion_missing_result');
      }
      await Taro.redirectTo({ url: resultPath(attempt.attemptId) });
    } catch (cause) {
      setError(
        userMessageFor(cause, index === definition.questions.length - 1 ? 'complete' : 'save'),
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoading label="正在准备题目…" />;
  if (!definition || !attempt || !question) {
    return <PageError message={error || '题目暂时没有准备好。'} onRetry={() => void load()} />;
  }

  const progress = ((index + 1) / definition.questions.length) * 100;
  return (
    <View className="page page--question">
      <View className="question-topbar">
        <Button
          className={`text-button${busy ? ' control--disabled' : ''}`}
          disabled={busy}
          onClick={() => void leave()}
        >
          先离开
        </Button>
        <Text>
          {index + 1} / {definition.questions.length}
        </Text>
        <Text className="question-topbar__act">
          {question.presentation?.actId
            ? definition.test.experience?.acts.find(
                (act) => act.id === question.presentation?.actId,
              )?.title
            : '选择'}
        </Text>
      </View>
      <View
        className="progress-track"
        aria-label={`已到第 ${index + 1} 题，共 ${definition.questions.length} 题`}
      >
        <View className="progress-track__fill" style={{ width: `${progress}%` }} />
      </View>

      <ScrollView className="question-scroll" scrollY enhanced showScrollbar={false}>
        <View className="question-card">
          <Text className="eyebrow">
            {question.presentation?.sceneKind ?? definition.world.name}
          </Text>
          {question.context ? <Text className="question-context">{question.context}</Text> : null}
          <Text className="question-title">{question.prompt}</Text>
          {question.helperText ? (
            <Text className="question-helper">{question.helperText}</Text>
          ) : null}
          <QuestionInput
            key={question.id}
            question={question}
            answer={savedAnswer}
            disabled={busy}
            onChange={setDraft}
          />
          {error ? (
            <View className="inline-error" role="alert">
              <Text>{error}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View className="question-actions safe-bottom">
        <Button
          className={`button button--secondary question-actions__previous${
            busy || index === 0 ? ' control--disabled' : ''
          }`}
          disabled={busy || index === 0}
          onClick={() => {
            setDraft(null);
            setIndex((current) => Math.max(0, current - 1));
          }}
        >
          上一题
        </Button>
        <Button
          className={`button button--primary${busy || !draft ? ' control--disabled' : ''}`}
          disabled={busy || !draft}
          onClick={() => void next()}
        >
          {busy ? '正在保存…' : index === definition.questions.length - 1 ? '揭晓结果' : '继续'}
        </Button>
      </View>
    </View>
  );
}

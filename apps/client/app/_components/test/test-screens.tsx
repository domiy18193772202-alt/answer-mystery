'use client';

import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useState } from 'react';
import type {
  PublishedClientDefinition,
  PublishedClientQuestion,
} from '../../_lib/published-client';
import type { GenderPreference, TypedResponse } from '@answer-mystery/domain';
import { TypedQuestionInput } from './typed-question-input';
import {
  ChoiceButton,
  Eyebrow,
  PrimaryCTA,
  Progress,
  QuestionCard,
  SecondaryCTA,
  TestMeta,
} from '../shared/client-ui';
import { BackButton, Topbar } from '../navigation/client-chrome';

export function TestIntroScreen({
  onBack,
  onStart,
  onHome,
  ready,
  starting,
  error,
  definition,
  genderPreference = 'unrestricted',
  onGenderPreference,
  preferenceLocked = false,
}: {
  onBack: () => void;
  onStart: () => void;
  onHome: () => void;
  ready: boolean;
  starting: boolean;
  error: string | null;
  definition: PublishedClientDefinition;
  genderPreference?: GenderPreference;
  onGenderPreference?: (value: GenderPreference) => void;
  preferenceLocked?: boolean;
}) {
  return (
    <div className="page-frame intro-page">
      <Topbar meta="THRESHOLD / 02" onHome={onHome} />
      <main id="main-content">
        <BackButton label="返回世界" onClick={onBack} />
        <div className="intro-layout">
          <div className="intro-copy">
            <Eyebrow>{definition.world.name} / 进入之前</Eyebrow>
            <h1>{definition.test.name}</h1>
            <p>
              {definition.test.experience ? definition.test.subtitle : definition.test.description}
            </p>
          </div>
          <section className="intro-notes">
            {definition.test.experience ? (
              <div className="experience-intro">
                <p>{definition.test.experience.thesis}</p>
                <ol>
                  {definition.test.experience.acts.map((act) => (
                    <li key={act.id}>
                      <strong>{act.title}</strong>
                      <p>{act.introduction}</p>
                    </li>
                  ))}
                </ol>
                {definition.test.experience.genderPreferenceMode === 'enabled' ? (
                  <fieldset className="gender-preference" disabled={preferenceLocked}>
                    <legend>结果人物偏好（可不选）</legend>
                    {(['unrestricted', 'preferMale', 'preferFemale'] as const).map(
                      (value, index) => (
                        <label key={value}>
                          <input
                            type="radio"
                            name="gender-preference"
                            value={value}
                            checked={genderPreference === value}
                            onChange={() => onGenderPreference?.(value)}
                          />
                          {['不限定', '更希望看到男性人物', '更希望看到女性人物'][index]}
                        </label>
                      ),
                    )}
                    <p>
                      不推断你的性别，不改变人格分数。偏好只在原始排名产生后选择人物；开始后本次偏好固定。
                    </p>
                  </fieldset>
                ) : (
                  <p>此世界的神话生命不套用人类性别偏好。</p>
                )}
              </div>
            ) : null}
            <ol>
              <li>
                <span>01</span>
                <strong>没有标准答案</strong>
                <p>每个选择只代表此刻的你。</p>
              </li>
              <li>
                <span>02</span>
                <strong>按第一反应选择</strong>
                <p>不用替更理想的自己作答。</p>
              </li>
              <li>
                <span>03</span>
                <strong>完成后留下探索记录</strong>
                <p>刷新页面后，你仍可继续本次尚未完成的探索。</p>
              </li>
            </ol>
            <TestMeta
              items={[
                { label: '正式题数', value: `${definition.questions.length} 道` },
                { label: '预计时间', value: `约 ${definition.test.estimatedMinutes} 分钟` },
                { label: '记录方式', value: '本次会话保留' },
              ]}
            />
            {error ? (
              <p aria-live="polite" className="runtime-message runtime-message--error">
                {error}
              </p>
            ) : null}
            <PrimaryCTA disabled={!ready || starting} onClick={onStart} trail="开始">
              {starting ? '正在开启秘境' : '我准备好了'}
            </PrimaryCTA>
          </section>
        </div>
      </main>
    </div>
  );
}

export function QuestionScreen({
  index,
  selectedOptionId,
  onSelect,
  onPrevious,
  onNext,
  onBack,
  saving,
  error,
  onRetry,
  definition,
  worldImage,
  presentedQuestion,
  response,
  onResponse,
  branchState = {},
}: {
  index: number;
  selectedOptionId?: string;
  onSelect: (optionId: string) => void;
  onPrevious: () => void;
  onNext: () => void;
  onBack: () => void;
  saving: boolean;
  error: string | null;
  onRetry?: () => void;
  definition: PublishedClientDefinition;
  worldImage: string;
  presentedQuestion?: PublishedClientQuestion | null;
  response?: TypedResponse;
  onResponse?: (response: TypedResponse) => void;
  branchState?: Readonly<Record<string, number>>;
}) {
  const question = presentedQuestion ?? definition.questions[index];
  const [dirtyQuestionId, setDirtyQuestionId] = useState<string | null>(null);
  const experience = definition.test.experience;
  const act = experience?.acts.find(
    (a) => index + 1 >= a.startQuestion && index + 1 <= a.endQuestion,
  );
  const typed = Boolean(question.type && question.type !== 'single-choice');
  const isLast = index === definition.questions.length - 1;

  const handleChoiceKeys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (typed) return;
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
    const selected = question.options.findIndex((option) => option.id === selectedOptionId);
    const current = selected >= 0 ? selected : direction > 0 ? -1 : 0;
    const next = (current + direction + question.options.length) % question.options.length;
    onSelect(question.options[next].id);
    document.getElementById(`choice-${index}-${next}`)?.focus();
  };

  return (
    <div className="question-page">
      <header className="question-header">
        <BackButton label="退出" onClick={onBack} />
        <span>{definition.world.name}</span>
        <Progress current={index + 1} label="探索进度" total={definition.questions.length} />
      </header>
      <main id="main-content">
        {act ? (
          <section className="journey-act" aria-label="当前旅程">
            <span>{act.title}</span>
            <p>{act.introduction}</p>
            {Object.keys(branchState).length ? (
              <dl className="branch-resources">
                {Object.entries(branchState).map(([key, value]) => (
                  <div key={key}>
                    <dt>
                      {(
                        { water: '净水', trust: '信任', power: '电力', order: '秩序' } as Record<
                          string,
                          string
                        >
                      )[key] ?? key}
                    </dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </section>
        ) : null}
        <div
          aria-hidden="true"
          className="question-atmosphere"
          style={{
            backgroundImage: `linear-gradient(90deg, var(--color-immersive-bg), transparent 48%), linear-gradient(0deg, var(--color-immersive-bg), transparent 58%), url(${worldImage})`,
          }}
        />
        <QuestionCard
          context={question.context}
          eyebrow={`${question.presentation?.sceneKind ?? '情境抉择'} / ${String(index + 1).padStart(2, '0')}`}
          key={index}
          onKeyDown={handleChoiceKeys}
          answerRole={!typed || question.type === 'binary' ? 'radiogroup' : 'group'}
          title={question.prompt}
        >
          {typed ? (
            <TypedQuestionInput
              key={question.id}
              question={question}
              response={response}
              disabled={saving}
              onDirty={() => setDirtyQuestionId(question.id)}
              onChange={(value) => {
                setDirtyQuestionId(null);
                onResponse?.(value);
              }}
            />
          ) : (
            question.options.map((option, optionIndex) => (
              <ChoiceButton
                code={String.fromCharCode(65 + optionIndex)}
                id={`choice-${index}-${optionIndex}`}
                description={option.description || undefined}
                key={option.id}
                onClick={() => onSelect(option.id)}
                selected={selectedOptionId === option.id}
                title={option.label}
              />
            ))
          )}
        </QuestionCard>
        <div className="question-actions">
          <SecondaryCTA
            disabled={index === 0 || Object.keys(branchState).length > 0}
            onClick={onPrevious}
          >
            {Object.keys(branchState).length ? '连续事件已记录' : '上一题'}
          </SecondaryCTA>
          <PrimaryCTA
            disabled={
              !selectedOptionId || saving || dirtyQuestionId === question.id || Boolean(error)
            }
            onClick={onNext}
            trail={saving ? '保存中' : isLast ? '揭晓' : '继续'}
          >
            {saving ? '正在保存选择' : isLast ? '完成这次探索' : '确认这一选择'}
          </PrimaryCTA>
        </div>
        {error ? (
          <div aria-live="polite" className="runtime-recovery">
            <p className="runtime-message runtime-message--error">{error}</p>
            {onRetry ? (
              <button className="text-action" onClick={onRetry} type="button">
                重试保存这一题
              </button>
            ) : null}
          </div>
        ) : null}
      </main>
    </div>
  );
}

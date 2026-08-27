'use client';

import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { PublishedClientDefinition } from '../../_lib/published-client';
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
}: {
  onBack: () => void;
  onStart: () => void;
  onHome: () => void;
  ready: boolean;
  starting: boolean;
  error: string | null;
  definition: PublishedClientDefinition;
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
            <p>{definition.test.description}</p>
          </div>
          <section className="intro-notes">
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
}) {
  const question = definition.questions[index];
  const isLast = index === definition.questions.length - 1;

  const handleChoiceKeys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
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
        <div
          aria-hidden="true"
          className="question-atmosphere"
          style={{
            backgroundImage: `linear-gradient(90deg, var(--color-immersive-bg), transparent 48%), linear-gradient(0deg, var(--color-immersive-bg), transparent 58%), url(${worldImage})`,
          }}
        />
        <QuestionCard
          context={question.context}
          eyebrow={`情境抉择 / ${String(index + 1).padStart(2, '0')}`}
          key={index}
          onKeyDown={handleChoiceKeys}
          title={question.prompt}
        >
          {question.options.map((option, optionIndex) => (
            <ChoiceButton
              code={String.fromCharCode(65 + optionIndex)}
              id={`choice-${index}-${optionIndex}`}
              description={option.description || undefined}
              key={option.id}
              onClick={() => onSelect(option.id)}
              selected={selectedOptionId === option.id}
              title={option.label}
            />
          ))}
        </QuestionCard>
        <div className="question-actions">
          <SecondaryCTA disabled={index === 0} onClick={onPrevious}>
            上一题
          </SecondaryCTA>
          <PrimaryCTA
            disabled={!selectedOptionId || saving}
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

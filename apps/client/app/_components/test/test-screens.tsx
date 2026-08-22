'use client';

import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { QUESTIONS } from '../../answer-record';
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
}: {
  onBack: () => void;
  onStart: () => void;
  onHome: () => void;
}) {
  return (
    <div className="page-frame intro-page">
      <Topbar meta="THRESHOLD / 02" onHome={onHome} />
      <main id="main-content">
        <BackButton label="返回世界" onClick={onBack} />
        <div className="intro-layout">
          <div className="intro-copy">
            <Eyebrow>进入之前</Eyebrow>
            <h1>别寻找正确答案。</h1>
            <p>你要留下的，是第一反应里真实的取舍。</p>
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
                <strong>完成后形成记录</strong>
                <p>身份会回到“我的秘境”。</p>
              </li>
            </ol>
            <TestMeta
              items={[
                { label: '体验题数', value: '4 道' },
                { label: '预计时间', value: '约 3 分钟' },
                { label: '完成之后', value: '写入本地档案' },
              ]}
            />
            <PrimaryCTA onClick={onStart} trail="开始">
              我准备好了
            </PrimaryCTA>
          </section>
        </div>
      </main>
    </div>
  );
}

export function QuestionScreen({
  index,
  selected,
  onSelect,
  onPrevious,
  onNext,
  onBack,
}: {
  index: number;
  selected: number | null;
  onSelect: (choice: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const question = QUESTIONS[index];
  const isLast = index === QUESTIONS.length - 1;

  const handleChoiceKeys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
    const current = selected ?? (direction > 0 ? -1 : 0);
    const next = (current + direction + question.choices.length) % question.choices.length;
    onSelect(next);
    document.getElementById(`choice-${index}-${next}`)?.focus();
  };

  return (
    <div className="question-page">
      <header className="question-header">
        <BackButton label="退出" onClick={onBack} />
        <span>三国秘境</span>
        <Progress current={index + 1} label="探索进度" total={QUESTIONS.length} />
      </header>
      <main id="main-content">
        <div className="question-atmosphere" aria-hidden="true" />
        <QuestionCard
          context={question.context}
          eyebrow={question.eyebrow}
          key={index}
          onKeyDown={handleChoiceKeys}
          title={question.title}
        >
          {question.choices.map((choice, choiceIndex) => (
            <ChoiceButton
              code={choice.code}
              description={choice.description}
              id={`choice-${index}-${choiceIndex}`}
              key={choice.code}
              onClick={() => onSelect(choiceIndex)}
              selected={selected === choiceIndex}
              title={choice.title}
            />
          ))}
        </QuestionCard>
        <div className="question-actions">
          <SecondaryCTA disabled={index === 0} onClick={onPrevious}>
            上一题
          </SecondaryCTA>
          <PrimaryCTA
            disabled={selected === null}
            onClick={onNext}
            trail={isLast ? '揭晓' : '继续'}
          >
            {isLast ? '完成这次探索' : '确认这一选择'}
          </PrimaryCTA>
        </div>
      </main>
    </div>
  );
}

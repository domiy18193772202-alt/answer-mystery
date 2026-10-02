'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AttemptAnswerDto, AttemptResultDto } from '@answer-mystery/schemas';
import {
  buildPublishedAnswerRecord,
  resultVisualForWorld,
  type PublishedClientDefinition,
  type RuntimeWorld,
} from '../../_lib/published-client';
import {
  Eyebrow,
  IdentityHero,
  PrimaryCTA,
  SecondaryCTA,
  SharePreview,
  SurfaceBezel,
  TraitRow,
} from '../shared/client-ui';
import { Topbar, BackButton } from '../navigation/client-chrome';
import { ShareAction } from '../growth/share-action';
import { ResultEvolutionPanel } from '../growth/result-evolution-panel';
import {
  ResultAdvancedAnalysis,
  ResultDifferences,
  ResultRelatedCharacters,
  ResultWhyMatch,
} from './character-result-details';
import { roundResultSimilarity } from './result-experience-projection';

const RESULT_PARTICLES = [
  { x: 21, y: 34, size: 2, delay: 0 },
  { x: 32, y: 24, size: 3, delay: 90 },
  { x: 45, y: 41, size: 2, delay: 180 },
  { x: 56, y: 29, size: 2, delay: 60 },
  { x: 66, y: 46, size: 3, delay: 240 },
  { x: 74, y: 35, size: 2, delay: 130 },
  { x: 27, y: 61, size: 2, delay: 280 },
  { x: 39, y: 70, size: 3, delay: 150 },
  { x: 51, y: 58, size: 2, delay: 340 },
  { x: 62, y: 67, size: 2, delay: 220 },
  { x: 72, y: 57, size: 3, delay: 310 },
  { x: 81, y: 71, size: 2, delay: 190 },
] as const;

export function ResultRevealScreen({
  autoComplete = true,
  result,
  world,
  reducedMotion,
  onComplete,
}: {
  autoComplete?: boolean;
  result: AttemptResultDto;
  world: RuntimeWorld;
  reducedMotion: boolean;
  onComplete: () => void;
}) {
  const completed = useRef(false);
  const visual = resultVisualForWorld(world, result);
  const [displayScore, setDisplayScore] = useState(0);
  const [particlesVisible, setParticlesVisible] = useState(!reducedMotion);
  const theme = result.experience?.worldExperience.reveal;
  const revealDurationMs = theme?.durationMs ?? 2150;
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (!theme || reducedMotion) return;
    const timers = theme.phases.map((_, index) =>
      window.setTimeout(() => setPhase(index), (index * theme.durationMs) / 6),
    );
    return () => timers.forEach(window.clearTimeout);
  }, [theme, reducedMotion]);

  const finish = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    if (!autoComplete) return;
    const timeout = window.setTimeout(finish, reducedMotion ? 1 : revealDurationMs);
    return () => window.clearTimeout(timeout);
  }, [autoComplete, finish, reducedMotion, revealDurationMs]);

  useEffect(() => {
    const target = result.displaySimilarity;
    const roundedTarget = roundResultSimilarity(target);
    if (reducedMotion) {
      const reducedSync = window.setTimeout(() => {
        setDisplayScore(roundedTarget);
        setParticlesVisible(false);
      }, 0);
      return () => window.clearTimeout(reducedSync);
    }

    let animationFrame: number | null = null;
    let startedAt: number | null = null;
    const particleStart = window.setTimeout(() => setParticlesVisible(true), 0);

    const scoreDelay = window.setTimeout(() => {
      setDisplayScore(0);
      const tick = (timestamp: number) => {
        startedAt ??= timestamp;
        const progress = Math.min((timestamp - startedAt) / 720, 1);
        const eased = 1 - (1 - progress) ** 3;
        setDisplayScore(Math.round(roundedTarget * eased));
        if (progress < 1) {
          animationFrame = window.requestAnimationFrame(tick);
        } else {
          setDisplayScore(roundedTarget);
          animationFrame = null;
        }
      };
      animationFrame = window.requestAnimationFrame(tick);
    }, 610);
    const particleCleanup = window.setTimeout(() => setParticlesVisible(false), 1700);

    return () => {
      window.clearTimeout(scoreDelay);
      window.clearTimeout(particleStart);
      window.clearTimeout(particleCleanup);
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
    };
  }, [reducedMotion, result.displaySimilarity]);

  return (
    <main
      className={`reveal-screen ${theme ? 'experience-reveal' : ''}`}
      data-motif={theme?.motif}
      data-phase={phase}
      data-reduced-motion={reducedMotion}
      style={
        theme
          ? ({
              '--world-accent': theme.accent,
              '--world-secondary': theme.secondary,
              '--world-background': theme.background,
              '--reveal-duration': `${theme.durationMs}ms`,
            } as CSSProperties)
          : undefined
      }
      id="main-content"
    >
      {theme ? (
        <div className="world-reveal-caption">
          <span>{theme.opening}</span>
          <p role="status">{theme.phases[reducedMotion ? 5 : phase]}</p>
          <ol aria-hidden="true">
            {theme.phases.map((item, index) => (
              <li className={index <= phase ? 'is-revealed' : ''} key={item}>
                {item}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      <div
        aria-label={visual.imageAlt}
        className="reveal-screen__image"
        role="img"
        style={{ backgroundImage: `url(${visual.image})` }}
      />
      <div className="reveal-screen__gate" />
      {particlesVisible ? (
        <div aria-hidden="true" className="reveal-screen__particles">
          {RESULT_PARTICLES.map((particle, index) => (
            <span
              key={`${particle.x}-${particle.y}`}
              style={
                {
                  '--particle-delay': `${particle.delay}ms`,
                  '--particle-size': `${particle.size}px`,
                  '--particle-x': `${particle.x}%`,
                  '--particle-y': `${particle.y}%`,
                  '--particle-drift': `${index % 2 === 0 ? -1 : 1}rem`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      ) : null}
      <div className="reveal-screen__copy">
        <p className="reveal-screen__wordmark">答案秘境</p>
        <Eyebrow>你在{world.title}最接近</Eyebrow>
        <h1 aria-label={result.displayName} className="reveal-screen__name">
          {Array.from(result.displayName).map((character, index) => (
            <span
              aria-hidden="true"
              key={`${character}-${index}`}
              style={{ '--character-index': index } as CSSProperties}
            >
              {character}
            </span>
          ))}
        </h1>
        <p>{result.oneLineResult}</p>
        <div className="reveal-screen__score">
          <strong aria-label={`契合度 ${roundResultSimilarity(result.displaySimilarity)}%`}>
            <span className="reveal-screen__score-animated">{displayScore}</span>
            <span aria-hidden="true" className="reveal-screen__score-reduced">
              {roundResultSimilarity(result.displaySimilarity)}
            </span>
          </strong>
          <span>
            %<br />
            契合度
          </span>
        </div>
        <TraitRow traits={result.fourKeywords} />
      </div>
      <button className="reveal-screen__skip" onClick={finish} type="button">
        立即查看完整结果
      </button>
    </main>
  );
}

function ResultActions({
  attemptId,
  accountSaveEnabled,
  onCollection,
  onHome,
  onMystery,
  onRetake,
  onSave,
  onToggleRecord,
  recordOpen = false,
  saved,
  showBenefits = false,
  showRecordToggle = false,
}: {
  attemptId?: string;
  accountSaveEnabled: boolean;
  onCollection: () => void;
  onHome: () => void;
  onMystery: () => void;
  onRetake: () => void;
  onSave: () => void;
  onToggleRecord?: () => void;
  recordOpen?: boolean;
  saved: boolean;
  showBenefits?: boolean;
  showRecordToggle?: boolean;
}) {
  return (
    <div className="result-actions">
      {accountSaveEnabled ? (
        <>
          <PrimaryCTA
            ariaLabel={saved ? '已保存到我的档案' : '保存到我的档案'}
            disabled={saved}
            onClick={onSave}
            trail={saved ? '已保存' : '保存'}
          >
            {saved ? '已保存到我的档案' : '保存到我的档案'}
          </PrimaryCTA>
          {!saved && showBenefits ? (
            <ul className="result-save-benefits">
              <li>以后重新查看这次测试</li>
              <li>继续探索不同秘境，形成长期档案</li>
              <li>再次测试时，看见变化与稳定倾向</li>
            </ul>
          ) : null}
        </>
      ) : (
        <p className="runtime-note">保存功能尚未开放；你仍可查看并重新完成本次测试。</p>
      )}
      {saved ? (
        <>
          <SecondaryCTA onClick={onMystery}>查看我的秘境</SecondaryCTA>
          <SecondaryCTA onClick={onCollection}>查看身份图鉴</SecondaryCTA>
        </>
      ) : null}
      <SecondaryCTA onClick={onRetake}>再测一次</SecondaryCTA>
      <SecondaryCTA onClick={onHome}>返回首页</SecondaryCTA>
      {attemptId ? <ShareAction target={{ kind: 'RESULT', attemptId }} /> : null}
      {showRecordToggle && onToggleRecord ? (
        <button
          aria-expanded={recordOpen}
          className="text-action"
          onClick={onToggleRecord}
          type="button"
        >
          {recordOpen ? '收起本次记录' : '查看本次记录'}
        </button>
      ) : null}
    </div>
  );
}

export function ResultScreen({
  previewOnly = false,
  attemptId,
  answers,
  result,
  recordOpen,
  onToggleRecord,
  onHome,
  onSave,
  onMystery,
  onCollection,
  onRetake,
  saved,
  claimedFromGuest,
  accountSaveEnabled,
  definition,
  world,
}: {
  previewOnly?: boolean;
  answers: readonly AttemptAnswerDto[];
  attemptId?: string;
  result: AttemptResultDto;
  recordOpen: boolean;
  onToggleRecord: () => void;
  onHome: () => void;
  onSave: () => void;
  onMystery: () => void;
  onCollection: () => void;
  onRetake: () => void;
  saved: boolean;
  claimedFromGuest: boolean;
  accountSaveEnabled: boolean;
  definition: PublishedClientDefinition;
  world: RuntimeWorld;
}) {
  const answerRecord = buildPublishedAnswerRecord(definition, answers);
  const visual = resultVisualForWorld(world, result);

  return (
    <div
      className={`page-frame result-page ${result.experience ? 'experience-result' : ''}`}
      data-motif={result.experience?.worldExperience.reveal.motif}
    >
      <Topbar meta="RESULT / 01" onHome={onHome} />
      <main id="main-content">
        <section aria-label="01 Identity / 身份" className="result-identity-chapter">
          <span className="result-chapter-label">01 / IDENTITY</span>
          <IdentityHero
            eyebrow={`你在${world.title}最接近`}
            image={visual.image}
            imageAlt={visual.imageAlt}
            name={result.displayName}
            score={roundResultSimilarity(result.displaySimilarity)}
            statement={result.oneLineResult}
          />
        </section>
        {result.experience ? (
          <div className="result-report character-result-details">
            <ResultWhyMatch experience={result.experience} />
            <ResultDifferences experience={result.experience} />
            {!previewOnly ? (
              attemptId ? (
                <ResultEvolutionPanel attemptId={attemptId} />
              ) : (
                <section className="gate8-evolution">
                  <span className="eyebrow">阶段记录 / EVOLUTION</span>
                  <h2>这次为长期档案新增了什么</h2>
                  <p>
                    这是你的第一条阶段记录。以后再次测试时，我们会告诉你哪些倾向发生了变化，哪些一直比较稳定。
                  </p>
                </section>
              )
            ) : null}
            <ResultRelatedCharacters experience={result.experience} />
            {!previewOnly ? (
              <section className="result-product-save" aria-labelledby="result-save-title">
                <div>
                  <p className="profile-kicker">{saved ? '已收入档案' : '把这次探索留下来'}</p>
                  <h2 id="result-save-title">
                    {saved ? '这次结果已经保存在你的档案里。' : '保存这次值得回看的结果。'}
                  </h2>
                  <p className="discovery-note">
                    {saved
                      ? claimedFromGuest
                        ? '保存前后的答案、人物结果与契合程度保持不变；以后可以随时重新查看。'
                        : '这次探索已经保留；以后可以随时重新查看。'
                      : '建立账号后，这次结果会自动保存，不需要重新测试。'}
                  </p>
                </div>
                <ResultActions
                  attemptId={attemptId}
                  accountSaveEnabled={accountSaveEnabled}
                  onCollection={onCollection}
                  onHome={onHome}
                  onMystery={onMystery}
                  onRetake={onRetake}
                  onSave={onSave}
                  saved={saved}
                  showBenefits
                />
              </section>
            ) : (
              <section className="result-preview-note">
                <p>这是只读结果预览，不会创建或保存真实用户记录。</p>
              </section>
            )}
            <ResultAdvancedAnalysis experience={result.experience}>
              {!previewOnly ? (
                <section className="result-answer-record" aria-labelledby="answer-record-title">
                  <h3 id="answer-record-title">完整答题记录</h3>
                  <p>如需回看，可以展开本次问题与选择；这里不会展示内部计算数据。</p>
                  <button
                    aria-controls="result-answer-record-list"
                    aria-expanded={recordOpen}
                    className="text-action"
                    onClick={onToggleRecord}
                    type="button"
                  >
                    {recordOpen ? '收起完整答题记录' : '查看完整答题记录'}
                  </button>
                  {recordOpen ? (
                    <ol id="result-answer-record-list">
                      {answerRecord.map((answer, index) => (
                        <li key={answer.questionId}>
                          <span>{String(index + 1).padStart(2, '0')}</span>
                          <div>
                            <strong>{answer.question}</strong>
                            <p>{answer.option}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </section>
              ) : null}
            </ResultAdvancedAnalysis>
          </div>
        ) : (
          <>
            <div className="result-chapters">
              <section className="result-chapter result-chapter--why">
                <div className="result-chapter__heading">
                  <span>02</span>
                  <div>
                    <Eyebrow>WHY / 为什么是这个身份</Eyebrow>
                    <h2>你的 {definition.questions.length} 次取舍，汇成了这三条线索。</h2>
                  </div>
                </div>
                <div className="reason-list">
                  {result.threeReasons.map((reason, index) => (
                    <article key={reason}>
                      <span>{String(index + 1).padStart(2, '0')}</span>
                      <h2>{reason}</h2>
                    </article>
                  ))}
                </div>
              </section>
              <section className="result-chapter result-chapter--traits">
                <div className="result-chapter__heading">
                  <span>03</span>
                  <div>
                    <Eyebrow>TRAITS / 身份关键词</Eyebrow>
                    <h2>{result.fourKeywords.join('、')}</h2>
                  </div>
                </div>
                <TraitRow traits={result.fourKeywords} />
              </section>
              {!previewOnly ? (
                <section className="result-chapter result-chapter--next">
                  <div className="result-chapter__heading">
                    <span>04</span>
                    <div>
                      <Eyebrow>WHAT NEXT / 接下来</Eyebrow>
                      <h2>{saved ? '这次结果已经保存。' : '把这次结果留在档案里。'}</h2>
                    </div>
                  </div>
                  <ResultActions
                    attemptId={attemptId}
                    accountSaveEnabled={accountSaveEnabled}
                    onCollection={onCollection}
                    onHome={onHome}
                    onMystery={onMystery}
                    onRetake={onRetake}
                    onSave={onSave}
                    onToggleRecord={onToggleRecord}
                    recordOpen={recordOpen}
                    saved={saved}
                    showRecordToggle
                  />
                </section>
              ) : null}
            </div>
            {recordOpen ? (
              <section className="record-panel result-chapter">
                <div className="result-chapter__heading">
                  <span>05</span>
                  <div>
                    <Eyebrow>本次记录 / ANSWER RECORD</Eyebrow>
                    <h2>{definition.questions.length} 次选择留下的线索</h2>
                  </div>
                </div>
                <ol>
                  {answerRecord.map((answer, index) => (
                    <li data-answer-code={answer.code} key={answer.questionId}>
                      <span>{String(index + 1).padStart(2, '0')}</span>
                      <div>
                        <strong>{answer.question}</strong>
                        <p>{answer.option}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}

export function ResultUnavailableScreen({
  onRestart,
  onHome,
  questionCount = 12,
}: {
  onRestart: () => void;
  onHome: () => void;
  questionCount?: number;
}) {
  return (
    <div className="page-frame intro-page">
      <Topbar meta="EXPLORE AGAIN" onHome={onHome} />
      <main id="main-content">
        <div className="intro-layout">
          <div className="intro-copy">
            <Eyebrow>本次探索无法继续</Eyebrow>
            <h1>需要重新完成 {questionCount} 道选择。</h1>
            <p>记录可能已过期、损坏，或不属于当前测试版本；旧数据不会被错误恢复。</p>
          </div>
          <section className="intro-notes">
            <PrimaryCTA onClick={onRestart} trail="重新开始">
              返回测试介绍
            </PrimaryCTA>
          </section>
        </div>
      </main>
    </div>
  );
}

export function ShareScreen({
  attemptId,
  onBack,
  onHome,
  result,
  world,
}: {
  onBack: () => void;
  attemptId?: string;
  onHome: () => void;
  result: AttemptResultDto;
  world: RuntimeWorld;
}) {
  const visual = resultVisualForWorld(world, result);
  return (
    <div className="page-frame share-page">
      <Topbar meta="SHARE PREVIEW" onHome={onHome} />
      <main id="main-content">
        <div className="share-heading">
          <BackButton label="返回结果" onClick={onBack} />
          <div>
            <Eyebrow>分享作品预览</Eyebrow>
            <h1>把身份带出秘境</h1>
            <p>这是一件完整的分享作品；入口被收进底部签名，不再像广告横幅。</p>
          </div>
        </div>
        <div className="share-layout">
          <SharePreview
            image={visual.image}
            imageAlt={visual.imageAlt}
            name={result.displayName}
            score={roundResultSimilarity(result.displaySimilarity)}
            statement={result.oneLineResult}
            traits={result.fourKeywords}
            worldName={world.title}
          />
          <SurfaceBezel className="share-controls">
            <Eyebrow>预览操作</Eyebrow>
            <h2>预览沿用本次身份结果</h2>
            <p>生成公开身份摘要，让朋友也来探索自己的答案。</p>
            {attemptId ? <ShareAction target={{ kind: 'RESULT', attemptId }} /> : null}
            <small>只公开世界、身份与简短描述，不公开答案或完整画像。</small>
          </SurfaceBezel>
        </div>
      </main>
    </div>
  );
}

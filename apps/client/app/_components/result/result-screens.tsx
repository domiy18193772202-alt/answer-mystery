'use client';

import type { AnswerInput } from '@answer-mystery/personality-engine';
import { useCallback, useEffect, useRef } from 'react';
import {
  buildThreeKingdomsAnswerRecord,
  type ThreeKingdomsGuestResult,
} from '../../_lib/three-kingdoms-integration';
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
import { RESULT_IMAGE, RESULT_TRAITS, resultVisualFor } from '../client-contract';

export function ResultRevealScreen({
  result,
  reducedMotion,
  onComplete,
}: {
  result: ThreeKingdomsGuestResult;
  reducedMotion: boolean;
  onComplete: () => void;
}) {
  const completed = useRef(false);
  const visual = resultVisualFor(result.characterId, result.displayName);

  const finish = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    const timeout = window.setTimeout(finish, reducedMotion ? 140 : 4400);
    return () => window.clearTimeout(timeout);
  }, [finish, reducedMotion]);

  return (
    <main className="reveal-screen" id="main-content">
      <div
        aria-label={visual.imageAlt}
        className="reveal-screen__image"
        role="img"
        style={{ backgroundImage: `url(${visual.image})` }}
      />
      <div className="reveal-screen__gate" />
      <div className="reveal-screen__copy">
        <p className="reveal-screen__wordmark">答案秘境</p>
        <Eyebrow>你在三国最接近</Eyebrow>
        <h1>{result.displayName}</h1>
        <p>{result.oneLineResult}</p>
        <div className="reveal-screen__score">
          <strong>{result.displaySimilarity}</strong>
          <span>
            %<br />
            契合度
          </span>
        </div>
        <TraitRow traits={result.fourKeywords} />
      </div>
      <button className="reveal-screen__skip" onClick={finish} type="button">
        点击提前查看完整结果
      </button>
    </main>
  );
}

export function ResultScreen({
  answers,
  result,
  recordOpen,
  onToggleRecord,
  onHome,
}: {
  answers: readonly AnswerInput[];
  result: ThreeKingdomsGuestResult;
  recordOpen: boolean;
  onToggleRecord: () => void;
  onHome: () => void;
}) {
  const answerRecord = buildThreeKingdomsAnswerRecord(answers);
  const visual = resultVisualFor(result.characterId, result.displayName);

  return (
    <div className="page-frame result-page">
      <Topbar meta="RESULT / 01" onHome={onHome} />
      <main id="main-content">
        <section aria-label="01 Identity / 身份" className="result-identity-chapter">
          <span className="result-chapter-label">01 / IDENTITY</span>
          <IdentityHero
            eyebrow="你在三国最接近"
            image={visual.image}
            imageAlt={visual.imageAlt}
            name={result.displayName}
            score={result.displaySimilarity}
            statement={result.oneLineResult}
          />
        </section>
        <div className="result-chapters">
          <section className="result-chapter result-chapter--why">
            <div className="result-chapter__heading">
              <span>02</span>
              <div>
                <Eyebrow>WHY / 为什么是这个身份</Eyebrow>
                <h2>你的十二次取舍，汇成了这三条线索。</h2>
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

          <section className="result-chapter result-chapter--archive">
            <div className="result-chapter__heading">
              <span>04</span>
              <div>
                <Eyebrow>LOCAL RECORD / 本地记录</Eyebrow>
                <h2>本次答案仅暂存在当前浏览器会话。</h2>
              </div>
            </div>
            <p className="discovery-note">
              刷新结果页时，会使用保存的十二道答案重新运行正式模型；没有云端账号或云端保存。
            </p>
          </section>

          <section className="result-chapter result-chapter--next">
            <div className="result-chapter__heading">
              <span>05</span>
              <div>
                <Eyebrow>WHAT NEXT / 接下来</Eyebrow>
                <h2>查看本次选择，或回到入口继续探索。</h2>
              </div>
            </div>
            <div className="result-actions">
              <SecondaryCTA onClick={onHome}>返回首页</SecondaryCTA>
              <button
                aria-expanded={recordOpen}
                className="text-action"
                onClick={onToggleRecord}
                type="button"
              >
                {recordOpen ? '收起本次记录' : '查看本次记录'}
              </button>
            </div>
          </section>
        </div>
        {recordOpen ? (
          <section className="record-panel result-chapter">
            <div className="result-chapter__heading">
              <span>06</span>
              <div>
                <Eyebrow>本次记录 / ANSWER RECORD</Eyebrow>
                <h2>十二次选择留下的线索</h2>
              </div>
            </div>
            <ol>
              {answerRecord.map((answer, index) => (
                <li data-answer-code={answer.code} key={answer.questionId}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <strong>
                      <span className="record-answer-code">{answer.code}</span>
                      {answer.question}
                    </strong>
                    <p>{answer.option}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
      </main>
    </div>
  );
}

export function ResultUnavailableScreen({
  onRestart,
  onHome,
}: {
  onRestart: () => void;
  onHome: () => void;
}) {
  return (
    <div className="page-frame intro-page">
      <Topbar meta="LOCAL ATTEMPT" onHome={onHome} />
      <main id="main-content">
        <div className="intro-layout">
          <div className="intro-copy">
            <Eyebrow>本地答题记录不可用</Eyebrow>
            <h1>需要重新完成十二道选择。</h1>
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
  onBack,
  onDownload,
  onSharePlaceholder,
  onHome,
}: {
  onBack: () => void;
  onDownload: () => void;
  onSharePlaceholder: () => void;
  onHome: () => void;
}) {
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
            image={RESULT_IMAGE}
            imageAlt="诸葛亮边光层叠半剪影"
            name="诸葛亮"
            score={87}
            traits={RESULT_TRAITS}
          />
          <SurfaceBezel className="share-controls">
            <Eyebrow>预览操作</Eyebrow>
            <h2>保存后可直接分享</h2>
            <p>Prototype 生成 1080 × 1440 PNG；真实微信分享将在后续 Gate 接入。</p>
            <PrimaryCTA onClick={onDownload} trail="PNG">
              保存图片
            </PrimaryCTA>
            <SecondaryCTA onClick={onSharePlaceholder}>打开分享入口（占位）</SecondaryCTA>
            <small>不会请求微信权限，也不会上传任何数据。</small>
          </SurfaceBezel>
        </div>
      </main>
    </div>
  );
}

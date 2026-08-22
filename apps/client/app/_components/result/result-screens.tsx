'use client';

import { useCallback, useEffect, useRef } from 'react';
import { buildAnswerRecord } from '../../answer-record';
import {
  Eyebrow,
  IdentityHero,
  PrimaryCTA,
  SecondaryCTA,
  SharePreview,
  SurfaceBezel,
  TraitRow,
} from '../shared/client-ui';
import { BackButton, Topbar } from '../navigation/client-chrome';
import { RESULT_IMAGE, RESULT_TRAITS } from '../client-contract';

export function ResultRevealScreen({
  reducedMotion,
  onComplete,
}: {
  reducedMotion: boolean;
  onComplete: () => void;
}) {
  const completed = useRef(false);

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
        aria-label="诸葛亮边光层叠半剪影，羽扇与高冠形成清晰轮廓"
        className="reveal-screen__image"
        role="img"
        style={{ backgroundImage: `url(${RESULT_IMAGE})` }}
      />
      <div className="reveal-screen__gate" />
      <div className="reveal-screen__copy">
        <p className="reveal-screen__wordmark">答案秘境</p>
        <Eyebrow>你的三国身份</Eyebrow>
        <h1>诸葛亮</h1>
        <p>
          不是最先出手的人，
          <br />
          却总在看更远的局。
        </p>
        <div className="reveal-screen__score">
          <strong>87</strong>
          <span>
            %<br />
            契合度
          </span>
        </div>
        <TraitRow traits={RESULT_TRAITS} />
      </div>
      <button className="reveal-screen__skip" onClick={finish} type="button">
        点击提前查看完整结果
      </button>
    </main>
  );
}

export function ResultScreen({
  answers,
  recordOpen,
  onToggleRecord,
  onSave,
  onShare,
  onHome,
}: {
  answers: Array<number | null>;
  recordOpen: boolean;
  onToggleRecord: () => void;
  onSave: () => void;
  onShare: () => void;
  onHome: () => void;
}) {
  const answerRecord = buildAnswerRecord(answers);

  return (
    <div className="page-frame result-page">
      <Topbar meta="RESULT / 01" onHome={onHome} />
      <main id="main-content">
        <section aria-label="01 Identity / 身份" className="result-identity-chapter">
          <span className="result-chapter-label">01 / IDENTITY</span>
          <IdentityHero
            eyebrow="你的三国身份"
            image={RESULT_IMAGE}
            imageAlt="诸葛亮边光层叠半剪影，五官隐藏，羽扇与高冠清晰"
            name="诸葛亮"
            score={87}
            statement="不是最先出手的人，却总在看更远的局。"
          />
        </section>
        <div className="result-chapters">
          <section className="result-chapter result-chapter--why">
            <div className="result-chapter__heading">
              <span>02</span>
              <div>
                <Eyebrow>WHY / 为什么是这个身份</Eyebrow>
                <h2>你不是在猜答案，而是在持续组织局面。</h2>
              </div>
            </div>
            <div className="reason-list">
              <article>
                <span>01</span>
                <h2>你会先建立秩序，再寻找胜机。</h2>
                <p>信息不完整时，你更愿意减少不确定，而不是用速度替代判断。</p>
              </article>
              <article>
                <span>02</span>
                <h2>你在意下一步，也在意下一阶段。</h2>
                <p>你的选择会保留资源和关系，不轻易透支未来。</p>
              </article>
              <article>
                <span>03</span>
                <h2>真正的压力，会让你的结构感更清晰。</h2>
                <p>越是复杂的局面，你越倾向重新界定目标与边界。</p>
              </article>
            </div>
          </section>

          <section className="result-chapter result-chapter--traits">
            <div className="result-chapter__heading">
              <span>03</span>
              <div>
                <Eyebrow>TRAITS / 身份特征</Eyebrow>
                <h2>远见、克制、谋略与长期判断</h2>
              </div>
            </div>
            <TraitRow traits={RESULT_TRAITS} />
          </section>

          <section className="result-chapter result-chapter--attempt">
            <div className="result-chapter__heading">
              <span>04</span>
              <div>
                <Eyebrow>IDENTITY TRACE / 本次人格痕迹</Eyebrow>
                <h2>你如何组织复杂局面</h2>
              </div>
            </div>
            <dl className="trace-list">
              <div>
                <dt>长期视角</dt>
                <dd>
                  <meter max="100" value="88">
                    88%
                  </meter>
                  <span>88</span>
                </dd>
              </div>
              <div>
                <dt>行动克制</dt>
                <dd>
                  <meter max="100" value="81">
                    81%
                  </meter>
                  <span>81</span>
                </dd>
              </div>
              <div>
                <dt>结构判断</dt>
                <dd>
                  <meter max="100" value="86">
                    86%
                  </meter>
                  <span>86</span>
                </dd>
              </div>
            </dl>
          </section>

          <section className="result-chapter result-chapter--archive">
            <div className="result-chapter__heading">
              <span>05</span>
              <div>
                <Eyebrow>ARCHIVE UPDATE / 档案更新</Eyebrow>
                <h2>高压情境下，你会先组织人，再组织资源。</h2>
              </div>
            </div>
            <p className="discovery-note">这条痕迹会与未来世界的选择继续互相验证。</p>
          </section>

          <section className="result-chapter result-chapter--next">
            <div className="result-chapter__heading">
              <span>06</span>
              <div>
                <Eyebrow>WHAT NEXT / 接下来</Eyebrow>
                <h2>保存这次身份，或把它带给朋友。</h2>
              </div>
            </div>
            <div className="result-actions">
              <PrimaryCTA onClick={onSave} trail="保存">
                保存到我的秘境
              </PrimaryCTA>
              <SecondaryCTA onClick={onShare}>分享这个身份</SecondaryCTA>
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
              <span>07</span>
              <div>
                <Eyebrow>本次记录 / ANSWER RECORD</Eyebrow>
                <h2>四次选择留下的线索</h2>
              </div>
            </div>
            <ol>
              {answerRecord.map((answer, index) => (
                <li data-answer-code={answer.code} key={`${index}-${answer.code}`}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <strong>
                      <span className="record-answer-code">{answer.code}</span>
                      {answer.title}
                    </strong>
                    <p>{answer.description}</p>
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

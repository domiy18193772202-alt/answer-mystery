'use client';

import {
  BottomNavigation,
  ChoiceButton,
  Eyebrow,
  IdentityHero,
  PrimaryCTA,
  Progress,
  QuestionCard,
  SecondaryCTA,
  SharePreview,
  SurfaceBezel,
  TestMeta,
  TraitRow,
  Wordmark,
  WorldCard,
  WorldHero,
  type NavigationId,
} from '../../../packages/ui/src/index';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { buildAnswerRecord, QUESTIONS } from './answer-record';

type WorldId = 'sanguo' | 'greek' | 'rpg';
type ScreenId =
  | 'home'
  | 'world'
  | 'intro'
  | 'question'
  | 'reveal'
  | 'result'
  | 'share'
  | 'mystery'
  | 'collection'
  | 'worlds';
type MotionMode = 'system' | 'full' | 'reduced';

type World = {
  id: WorldId;
  path: string;
  className: string;
  index: string;
  title: string;
  shortTitle: string;
  question: string;
  description: string;
  image: string;
  imageAlt: string;
  accent: string;
  questionCount: string;
  duration: string;
  status: string;
};

const ASSET_ROOT = '/assets/gate-1b';

const WORLDS: Record<WorldId, World> = {
  sanguo: {
    id: 'sanguo',
    path: '/world/three-kingdoms',
    className: 'world--sanguo',
    index: 'WORLD 01 / THREE KINGDOMS',
    title: '三国秘境',
    shortTitle: '三国',
    question: '当所有人都在等你决定，你会先守住什么？',
    description: '在乱世里，看你如何判断、组织与承担。',
    image: `${ASSET_ROOT}/world-three-kingdoms-threshold.png`,
    imageAlt: '从三国城门望向远处山川与城池，一位人物站在门槛前',
    accent: '#b44837',
    questionCount: '4 道演示题',
    duration: '约 3 分钟',
    status: '主线世界',
  },
  greek: {
    id: 'greek',
    path: '/world/greek',
    className: 'world--greek',
    index: 'WORLD 02 / GREEK MYTH',
    title: '希腊神话',
    shortTitle: '希腊',
    question: '众声之中，你会如何守住自己的判断？',
    description: '在众声里，看你如何守住立场。',
    image: `${ASSET_ROOT}/world-greek-threshold.png`,
    imageAlt: '爱琴海边的石质神殿门庭，一位人物望向远方岛屿',
    accent: '#5b868c',
    questionCount: '12 道正式题',
    duration: '约 4 分钟',
    status: '下一世界',
  },
  rpg: {
    id: 'rpg',
    path: '/world/rpg',
    className: 'world--rpg',
    index: 'WORLD 03 / RPG',
    title: 'RPG 世界',
    shortTitle: 'RPG',
    question: '当地图未完成，你会选择怎样的路？',
    description: '在未知地图里，看你如何选择方向。',
    image: `${ASSET_ROOT}/world-rpg-threshold.png`,
    imageAlt: '月色下的幻想世界门庭与远方城堡，一位旅者站在门前',
    accent: '#7f86aa',
    questionCount: '16 道正式题',
    duration: '约 6 分钟',
    status: '形成中',
  },
};

const RESULT_IMAGE = `${ASSET_ROOT}/zhuge-liang-luminous-relief.png`;
const RESULT_TRAITS = ['远见', '克制', '谋略', '长期判断'];

function screenFromPath(path: string): ScreenId {
  if (path.startsWith('/my-mystery')) return 'mystery';
  if (path.startsWith('/collection')) return 'collection';
  if (path.startsWith('/worlds')) return 'worlds';
  if (path.startsWith('/world/')) return 'world';
  if (path.startsWith('/test/intro')) return 'intro';
  if (path.startsWith('/test/question')) return 'question';
  if (path.startsWith('/result/reveal')) return 'reveal';
  if (path.startsWith('/result/share')) return 'share';
  if (path.startsWith('/result')) return 'result';
  return 'home';
}

function worldFromPath(path: string): WorldId {
  if (path.includes('/greek')) return 'greek';
  if (path.includes('/rpg')) return 'rpg';
  return 'sanguo';
}

function isArchiveScreen(screen: ScreenId) {
  return screen === 'mystery' || screen === 'collection';
}

function Topbar({
  onHome,
  meta,
  light = false,
}: {
  onHome: () => void;
  meta: string;
  light?: boolean;
}) {
  return (
    <header className="topbar">
      <Wordmark onClick={onHome} tone={light ? 'light' : 'dark'} />
      <span>{meta}</span>
    </header>
  );
}

function BackButton({ label = '返回', onClick }: { label?: string; onClick: () => void }) {
  return (
    <button className="back-button" onClick={onClick} type="button">
      <span aria-hidden="true">‹</span>
      {label}
    </button>
  );
}

function HomeScreen({
  onNavigate,
  onWorld,
}: {
  onNavigate: (path: string, transition?: boolean) => void;
  onWorld: (world: WorldId) => void;
}) {
  return (
    <div className="page-frame home-page">
      <Topbar meta="EXPLORE / 01" onHome={() => onNavigate('/')} />
      <main id="main-content">
        <div className="home-layout">
          <WorldHero
            className="home-flagship"
            eyebrow="FLAGSHIP WORLD · 约 3 分钟"
            image={WORLDS.sanguo.image}
            imageAlt={WORLDS.sanguo.imageAlt}
            prompt="在乱世里，你会把什么留到最后？"
            title="三国秘境"
          >
            <PrimaryCTA onClick={() => onNavigate(WORLDS.sanguo.path, true)} trail="进入">
              进入三国秘境
            </PrimaryCTA>
          </WorldHero>

          <div className="home-context">
            <section className="home-stage-brief">
              <Eyebrow>我的当前秘境 / 画像完整度</Eyebrow>
              <h2>你的画像正在变得清晰</h2>
              <div className="stage-summary">
                <p>长期判断反复出现，风险姿态仍在形成。</p>
                <strong aria-label="画像完整度 69%">69%</strong>
              </div>
              <div aria-hidden="true" className="stage-summary__line">
                <span />
              </div>
            </section>

            <section className="continue-card home-continue">
              <Eyebrow>继续探索</Eyebrow>
              <h2>完成另一个世界，补全你的选择轮廓</h2>
              <p>不是重做一次测试，而是从新的语境里看见同一个你。</p>
              <SecondaryCTA onClick={() => onNavigate('/worlds')}>查看全部世界</SecondaryCTA>
            </section>
          </div>
        </div>

        <section aria-labelledby="more-worlds" className="home-worlds">
          <div className="section-heading-row">
            <div>
              <Eyebrow>下一扇门</Eyebrow>
              <h2 id="more-worlds">多个世界，同一个你</h2>
            </div>
            <SecondaryCTA onClick={() => onNavigate('/worlds')}>全部世界</SecondaryCTA>
          </div>
          <div className="world-card-grid world-card-grid--home">
            <WorldCard
              accent={WORLDS.greek.accent}
              description={WORLDS.greek.description}
              eyebrow="RECOMMENDED / WORLD 02"
              image={WORLDS.greek.image}
              imageAlt={WORLDS.greek.imageAlt}
              meta="12 题 · 约 4 分钟"
              onClick={() => onWorld('greek')}
              title={WORLDS.greek.title}
            />
            <WorldCard
              accent={WORLDS.rpg.accent}
              description={WORLDS.rpg.description}
              eyebrow="FORMING / WORLD 03"
              image={WORLDS.rpg.image}
              imageAlt={WORLDS.rpg.imageAlt}
              meta="16 题 · 约 6 分钟"
              onClick={() => onWorld('rpg')}
              title={WORLDS.rpg.title}
            />
          </div>
        </section>
      </main>
    </div>
  );
}

function WorldEntryScreen({
  world,
  onBack,
  onStart,
  onHome,
  onUnavailable,
}: {
  world: World;
  onBack: () => void;
  onStart: () => void;
  onHome: () => void;
  onUnavailable: () => void;
}) {
  const available = world.id === 'sanguo';

  return (
    <main className="world-entry" id="main-content">
      <div
        aria-label={world.imageAlt}
        className="world-entry__visual"
        role="img"
        style={{ backgroundImage: `url(${world.image})` }}
      >
        <div className="world-entry__visual-veil" />
        <div className="world-entry__visual-header">
          <BackButton onClick={onBack} />
          <Wordmark onClick={onHome} />
        </div>
        <div className="world-entry__visual-title">
          <Eyebrow>{world.index}</Eyebrow>
          <h1>{world.title}</h1>
        </div>
      </div>
      <section className="world-entry__brief">
        <div>
          <Eyebrow>测试 · 选择中的你</Eyebrow>
          <h2>{world.question}</h2>
          <p>{world.description} 没有知识问答，也没有标准答案。</p>
        </div>
        <TestMeta
          items={[
            { label: '题数', value: world.questionCount },
            { label: '时间', value: world.duration },
            { label: '记录', value: '完成后可保存' },
          ]}
        />
        <div className="world-entry__action">
          <PrimaryCTA
            onClick={available ? onStart : onUnavailable}
            trail={available ? '进入' : '预览'}
          >
            {available ? '开始探索' : '查看同一体验核心'}
          </PrimaryCTA>
          <p>
            {available
              ? '完成后获得基础身份，并可把这次发现保存到我的秘境。'
              : '该世界使用同一套导航、测试、身份与档案结构；正式内容暂未开放。'}
          </p>
        </div>
      </section>
    </main>
  );
}

function TestIntroScreen({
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

function QuestionScreen({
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

function ResultRevealScreen({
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

function ResultScreen({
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

function ShareScreen({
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

function MysteryScreen({
  saved,
  onHome,
  onWorlds,
}: {
  saved: boolean;
  onHome: () => void;
  onWorlds: () => void;
}) {
  return (
    <div className="page-frame mystery-page">
      <Topbar light meta="2026 夏 / 阶段 01" onHome={onHome} />
      <main id="main-content">
        <header className="mystery-heading">
          <Eyebrow>我的秘境 / CURRENT STAGE</Eyebrow>
          <h1>
            此刻的我，
            <br />
            像一位观局者
          </h1>
          <p>不同世界正在一起拼出现在的你。</p>
        </header>
        {saved ? (
          <p className="saved-notice" role="status">
            三国身份已保存，画像完整度更新至 69%
          </p>
        ) : null}
        <div className="mystery-layout">
          <section className="mystery-world-composition" aria-label="多个世界共同形成的当前画像">
            <div className="mystery-world-composition__core">
              <span>CURRENT STAGE</span>
              <strong aria-label="画像完整度 69%">69%</strong>
              <p>三个世界信号，正在汇成同一张画像。</p>
            </div>
            {(Object.values(WORLDS) as World[]).map((world) => (
              <article
                className={`mystery-world-fragment mystery-world-fragment--${world.id}`}
                key={world.id}
              >
                <div
                  aria-label={world.imageAlt}
                  className="mystery-world-fragment__image"
                  role="img"
                  style={{ backgroundImage: `url(${world.image})` }}
                />
                <div>
                  <span>{world.shortTitle}</span>
                  <strong>
                    {world.id === 'sanguo'
                      ? '长期判断'
                      : world.id === 'greek'
                        ? '克制表达'
                        : '未知应对'}
                  </strong>
                  <small>{world.id === 'rpg' ? '形成中' : '已确认'}</small>
                </div>
              </article>
            ))}
          </section>
          <div className="mystery-traits">
            <section className="mystery-trait-section mystery-trait-section--stable">
              <Eyebrow>稳定特征 / REPEATED SIGNALS</Eyebrow>
              <h2>反复出现的选择方式</h2>
              <ul className="large-traits">
                <li>长期判断</li>
                <li>克制行动</li>
                <li>结构化谋略</li>
              </ul>
            </section>
            <div className="forming-grid">
              <section className="mystery-trait-section">
                <Eyebrow>正在形成</Eyebrow>
                <h2>在压力下如何分配信任</h2>
                <p>还需要新的世界情境继续验证。</p>
              </section>
              <section className="mystery-trait-section">
                <Eyebrow>尚不明确</Eyebrow>
                <h2>面对未知时会冒多大风险</h2>
                <p>RPG 世界会补上这一块。</p>
              </section>
            </div>
          </div>
        </div>
        <section className="recent-exploration">
          <div className="section-heading-row">
            <div>
              <Eyebrow>最近探索</Eyebrow>
              <h2>刚刚形成的身份</h2>
            </div>
            <span>本次新确认 +6%</span>
          </div>
          <button className="identity-row" onClick={() => window.history.back()} type="button">
            <span
              aria-hidden="true"
              className="identity-row__accent"
              style={{ backgroundImage: `url(${RESULT_IMAGE})` }}
            />
            <span>
              <strong>诸葛亮 · 87%</strong>
              <small>三国秘境 · 今天</small>
            </span>
            <span>查看记录</span>
          </button>
        </section>
        <section className="next-world-card">
          <div
            aria-label={WORLDS.rpg.imageAlt}
            className="next-world-card__image"
            role="img"
            style={{ backgroundImage: `url(${WORLDS.rpg.image})` }}
          />
          <div className="next-world-card__copy">
            <Eyebrow>下一次，用新世界补全画像</Eyebrow>
            <h2>进入 RPG · 看你如何面对未知</h2>
            <PrimaryCTA onClick={onWorlds} trail="进入">
              继续探索
            </PrimaryCTA>
          </div>
        </section>
      </main>
    </div>
  );
}

function CollectionScreen({ onHome, onWorlds }: { onHome: () => void; onWorlds: () => void }) {
  return (
    <div className="page-frame collection-page">
      <Topbar light meta="COLLECTION / 01" onHome={onHome} />
      <main id="main-content">
        <header className="collection-heading">
          <Eyebrow>身份图鉴 / IDENTITY ARCHIVE</Eyebrow>
          <h1>身份图鉴</h1>
          <p>已经遇见的身份，会在这里留下可回看的线索。</p>
        </header>
        <div className="collection-layout">
          <article aria-labelledby="collection-zhuge-liang" className="collection-identity">
            <div
              aria-label="诸葛亮边光层叠半剪影，羽扇与高冠清晰"
              className="collection-identity__image"
              role="img"
              style={{ backgroundImage: `url(${RESULT_IMAGE})` }}
            />
            <div className="collection-identity__veil" />
            <div className="collection-identity__copy">
              <Eyebrow>已获得身份 / 三国秘境</Eyebrow>
              <div className="collection-identity__heading">
                <h2 id="collection-zhuge-liang">诸葛亮</h2>
                <strong aria-label="契合度 87%">87%</strong>
              </div>
              <p>不是最先出手的人，却总在看更远的局。</p>
              <TraitRow traits={RESULT_TRAITS} />
            </div>
          </article>
          <div className="collection-summary">
            <section className="collection-ledger">
              <Eyebrow>探索进度 / ARCHIVE LEDGER</Eyebrow>
              <h2>1 个世界已留下身份线索</h2>
              <dl className="collection-stats">
                <div>
                  <dt>已获得身份</dt>
                  <dd>1</dd>
                </div>
                <div>
                  <dt>已探索世界</dt>
                  <dd>1 / 3</dd>
                </div>
                <div>
                  <dt>最近确认</dt>
                  <dd>三国秘境</dd>
                </div>
              </dl>
            </section>
            <section className="collection-unrevealed">
              <div
                aria-label={WORLDS.greek.imageAlt}
                className="collection-unrevealed__image"
                role="img"
                style={{ backgroundImage: `url(${WORLDS.greek.image})` }}
              />
              <div className="collection-unrevealed__copy">
                <Eyebrow>未揭晓身份</Eyebrow>
                <h2>新的身份仍在门后</h2>
                <p>继续完成世界后，下一位身份会在这里显现。</p>
                <SecondaryCTA onClick={onWorlds}>去发现世界</SecondaryCTA>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

function WorldsScreen({
  onHome,
  onWorld,
}: {
  onHome: () => void;
  onWorld: (world: WorldId) => void;
}) {
  return (
    <div className="page-frame worlds-page">
      <Topbar meta="WORLD INDEX / 03" onHome={onHome} />
      <main id="main-content">
        <header className="worlds-heading">
          <Eyebrow>同一个入口系统，不同世界气候</Eyebrow>
          <h1>世界正在打开</h1>
          <p>世界视觉、Accent 与微动效可以变化；导航、排版与操作保持一致。</p>
        </header>
        <div className="world-card-grid world-card-grid--index">
          {(Object.values(WORLDS) as World[]).map((world, index) => (
            <WorldCard
              accent={world.accent}
              description={world.description}
              eyebrow={`WORLD 0${index + 1}`}
              featured={world.id === 'sanguo'}
              image={world.image}
              imageAlt={world.imageAlt}
              key={world.id}
              meta={`${world.questionCount} · ${world.duration} · ${world.status}`}
              onClick={() => onWorld(world.id)}
              title={world.title}
            />
          ))}
        </div>
      </main>
    </div>
  );
}

function WorldTransition({ world }: { world: World }) {
  return (
    <div
      aria-label={`正在进入${world.title}`}
      aria-live="polite"
      className="world-transition"
      role="status"
    >
      <div className="world-transition__image" style={{ backgroundImage: `url(${world.image})` }} />
      <div className="world-transition__door world-transition__door--left" />
      <div className="world-transition__door world-transition__door--right" />
      <div className="world-transition__copy">
        <span>ENTER WORLD</span>
        <strong>{world.title}</strong>
      </div>
    </div>
  );
}

export default function Prototype({
  initialPath = '/',
  initialMotion = 'system',
}: {
  initialPath?: string;
  initialMotion?: MotionMode;
}) {
  const [path, setPath] = useState(initialPath);
  const [worldId, setWorldId] = useState<WorldId>(() => worldFromPath(initialPath));
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Array<number | null>>(() => QUESTIONS.map(() => null));
  const [saved, setSaved] = useState(false);
  const [recordOpen, setRecordOpen] = useState(false);
  const [liveMessage, setLiveMessage] = useState('');
  const [reducedMotion, setReducedMotion] = useState(initialMotion === 'reduced');
  const [transitionWorld, setTransitionWorld] = useState<World | null>(null);
  const transitionTimer = useRef<number | null>(null);

  const screen = screenFromPath(path);
  const world = WORLDS[worldId];
  const archive = isArchiveScreen(screen);

  useEffect(() => {
    if (initialMotion !== 'system') {
      return;
    }

    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReducedMotion(media.matches);
    syncMotion();
    media.addEventListener('change', syncMotion);
    return () => media.removeEventListener('change', syncMotion);
  }, [initialMotion]);

  useEffect(() => {
    const handlePopState = () => {
      const nextPath = window.location.pathname;
      setPath(nextPath);
      setWorldId(worldFromPath(nextPath));
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(
    () => () => {
      if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
    },
    [],
  );

  const commitNavigation = useCallback((nextPath: string) => {
    window.history.pushState({}, '', nextPath);
    setPath(nextPath);
    setWorldId(worldFromPath(nextPath));
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const navigate = useCallback(
    (nextPath: string, withWorldTransition = false) => {
      if (!withWorldTransition) {
        commitNavigation(nextPath);
        return;
      }

      const nextWorld = WORLDS[worldFromPath(nextPath)];
      setTransitionWorld(nextWorld);
      const duration = reducedMotion ? 120 : 920;
      transitionTimer.current = window.setTimeout(() => {
        commitNavigation(nextPath);
        setTransitionWorld(null);
      }, duration);
    },
    [commitNavigation, reducedMotion],
  );

  const navigateWorld = useCallback(
    (nextWorld: WorldId) => {
      setWorldId(nextWorld);
      navigate(WORLDS[nextWorld].path, true);
    },
    [navigate],
  );

  const navigateBottom = (id: NavigationId) => {
    const paths: Record<NavigationId, string> = {
      explore: '/',
      discover: '/worlds',
      collection: '/collection',
      mine: '/my-mystery',
    };
    navigate(paths[id]);
  };

  const activeNavigation: NavigationId = useMemo(() => {
    if (screen === 'mystery') return 'mine';
    if (screen === 'collection') return 'collection';
    if (screen === 'worlds' || screen === 'world') return 'discover';
    return 'explore';
  }, [screen]);

  const selectAnswer = (choice: number) => {
    setAnswers((current) =>
      current.map((answer, index) => (index === questionIndex ? choice : answer)),
    );
  };

  const nextQuestion = () => {
    if (answers[questionIndex] === null) return;
    if (questionIndex < QUESTIONS.length - 1) {
      setQuestionIndex((current) => current + 1);
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    navigate('/result/reveal');
  };

  const previousQuestion = () => {
    if (questionIndex > 0) setQuestionIndex((current) => current - 1);
  };

  const goToResult = useCallback(() => commitNavigation('/result'), [commitNavigation]);

  const saveResult = () => {
    setSaved(true);
    setLiveMessage('诸葛亮身份已保存到我的秘境。');
    navigate('/my-mystery');
  };

  const downloadShareImage = () => {
    const link = document.createElement('a');
    link.href = `${ASSET_ROOT}/share-result-optimized.png`;
    link.download = 'answer-mystery-zhuge-liang-87.png';
    link.click();
    setLiveMessage('分享图片已开始保存。');
  };

  let content;
  if (screen === 'home') {
    content = <HomeScreen onNavigate={navigate} onWorld={navigateWorld} />;
  } else if (screen === 'world') {
    content = (
      <WorldEntryScreen
        onBack={() => navigate('/worlds')}
        onHome={() => navigate('/')}
        onStart={() => navigate('/test/intro')}
        onUnavailable={() => {
          setLiveMessage(`${world.title}使用同一套 Client Core；本 Gate 仅开放三国演示题。`);
          navigate('/worlds');
        }}
        world={world}
      />
    );
  } else if (screen === 'intro') {
    content = (
      <TestIntroScreen
        onBack={() => navigate(WORLDS.sanguo.path)}
        onHome={() => navigate('/')}
        onStart={() => {
          setWorldId('sanguo');
          setQuestionIndex(0);
          navigate('/test/question/1');
        }}
      />
    );
  } else if (screen === 'question') {
    content = (
      <QuestionScreen
        index={questionIndex}
        onBack={() => navigate(WORLDS.sanguo.path)}
        onNext={nextQuestion}
        onPrevious={previousQuestion}
        onSelect={selectAnswer}
        selected={answers[questionIndex]}
      />
    );
  } else if (screen === 'reveal') {
    content = <ResultRevealScreen onComplete={goToResult} reducedMotion={reducedMotion} />;
  } else if (screen === 'result') {
    content = (
      <ResultScreen
        answers={answers}
        onHome={() => navigate('/')}
        onSave={saveResult}
        onShare={() => navigate('/result/share')}
        onToggleRecord={() => setRecordOpen((current) => !current)}
        recordOpen={recordOpen}
      />
    );
  } else if (screen === 'share') {
    content = (
      <ShareScreen
        onBack={() => navigate('/result')}
        onDownload={downloadShareImage}
        onHome={() => navigate('/')}
        onSharePlaceholder={() =>
          setLiveMessage('真实微信分享将在后续 Gate 接入；本 Prototype 不请求权限。')
        }
      />
    );
  } else if (screen === 'mystery') {
    content = (
      <MysteryScreen
        onHome={() => navigate('/')}
        onWorlds={() => navigate('/worlds')}
        saved={saved}
      />
    );
  } else if (screen === 'collection') {
    content = (
      <CollectionScreen onHome={() => navigate('/')} onWorlds={() => navigate('/worlds')} />
    );
  } else {
    content = <WorldsScreen onHome={() => navigate('/')} onWorld={navigateWorld} />;
  }

  const showBottomNavigation = ![
    'world',
    'intro',
    'question',
    'reveal',
    'result',
    'share',
  ].includes(screen);

  return (
    <div
      className={`prototype-shell ${archive ? 'theme-archive' : 'theme-immersive'} ${world.className} motion-${initialMotion}`}
    >
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      {content}
      {showBottomNavigation ? (
        <BottomNavigation active={activeNavigation} onNavigate={navigateBottom} />
      ) : null}
      {transitionWorld ? <WorldTransition world={transitionWorld} /> : null}
      <p aria-live="polite" className="sr-only">
        {liveMessage}
      </p>
    </div>
  );
}

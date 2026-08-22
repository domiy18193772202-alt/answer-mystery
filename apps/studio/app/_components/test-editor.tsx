'use client';

import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import threeKingdomsImage from '../../../client/public/assets/gate-1b/world-three-kingdoms-threshold.png';
import { DimensionSlider, EditorTabs, PageHeader, SegmentedControl, StatusChip } from './studio-ui';

type EditorTab = 'edit' | 'scoring' | 'settings';
type PreviewDevice = 'mobile' | 'desktop';

type DimensionImpact = {
  label: string;
  value: number;
};

type PrototypeQuestion = {
  id: string;
  code: string;
  title: string;
  prompt: string;
  type: string;
  choices: string[];
  impacts: DimensionImpact[];
};

const seedQuestions: PrototypeQuestion[] = [
  {
    id: 'q1',
    code: 'Q1',
    title: '城门外的军队',
    prompt: '城门外突然出现一支来路不明的军队，你只有半个时辰决定下一步。',
    type: '情境单选',
    choices: ['先确认情报', '稳住城中人心', '主动出城交涉', '布置退路再观察'],
    impacts: [
      { label: '探索倾向', value: 18 },
      { label: '行动秩序', value: 32 },
      { label: '风险姿态', value: -24 },
      { label: '主导倾向', value: 8 },
    ],
  },
  {
    id: 'q2',
    code: 'Q2',
    title: '主公的错误决定',
    prompt: '主公已经做出明显错误的决定，而所有人都在等你先开口。',
    type: '情境单选',
    choices: ['当面陈明利害', '先执行再寻找补救', '私下联合可信的人', '承担责任并提出替代方案'],
    impacts: [
      { label: '决策温度', value: -12 },
      { label: '行动秩序', value: 24 },
      { label: '原则弹性', value: 30 },
      { label: '主导倾向', value: 22 },
    ],
  },
  {
    id: 'q3',
    code: 'Q3',
    title: '联盟破裂',
    prompt: '盟友临阵改变条件，继续合作会损失主动权，离开则意味着独自承压。',
    type: '情境单选',
    choices: ['重谈边界', '立即离开联盟', '暂时接受以换取时间', '公开共同风险'],
    impacts: [
      { label: '社交动能', value: 14 },
      { label: '风险姿态', value: 20 },
      { label: '原则弹性', value: -18 },
      { label: '压力节奏', value: 10 },
    ],
  },
  {
    id: 'q4',
    code: 'Q4',
    title: '粮草不足',
    prompt: '剩余粮草只能支持七天，你必须在军心、速度与长期补给之间作出取舍。',
    type: '情境单选',
    choices: ['压缩所有人的配给', '分兵寻找补给', '主动缩短战线', '公开现状共同决策'],
    impacts: [
      { label: '决策温度', value: 16 },
      { label: '行动秩序', value: 28 },
      { label: '风险姿态', value: -10 },
      { label: '压力节奏', value: 34 },
    ],
  },
];

const editorTabOptions: Array<{ label: string; value: EditorTab }> = [
  { label: '编辑', value: 'edit' },
  { label: '计分', value: 'scoring' },
  { label: '设置', value: 'settings' },
];

const previewOptions: Array<{ label: string; value: PreviewDevice }> = [
  { label: 'Mobile', value: 'mobile' },
  { label: 'Desktop', value: 'desktop' },
];

export function TestEditor() {
  const [questions, setQuestions] = useState(seedQuestions);
  const [selectedId, setSelectedId] = useState('q1');
  const [activeTab, setActiveTab] = useState<EditorTab>('edit');
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>('mobile');
  const [draftStatus, setDraftStatus] = useState('本地草稿 · 尚未保存');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1179px)');
    const syncViewport = () => setIsCompactViewport(query.matches);
    syncViewport();
    query.addEventListener('change', syncViewport);
    return () => query.removeEventListener('change', syncViewport);
  }, []);

  const selectedQuestion = useMemo(
    () => questions.find((question) => question.id === selectedId) ?? questions[0],
    [questions, selectedId],
  );

  const updateQuestion = (update: Partial<PrototypeQuestion>) => {
    setQuestions((current) =>
      current.map((question) =>
        question.id === selectedQuestion.id ? { ...question, ...update } : question,
      ),
    );
    setDraftStatus('本地草稿 · 有未保存调整');
  };

  const updateChoice = (index: number, value: string) => {
    const nextChoices = selectedQuestion.choices.map((choice, choiceIndex) =>
      choiceIndex === index ? value : choice,
    );
    updateQuestion({ choices: nextChoices });
  };

  const updateImpact = (index: number, value: number) => {
    const nextImpacts = selectedQuestion.impacts.map((impact, impactIndex) =>
      impactIndex === index ? { ...impact, value } : impact,
    );
    updateQuestion({ impacts: nextImpacts });
  };

  const saveDraft = () => {
    const timestamp = new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
    setDraftStatus(`本地草稿已记录 · ${timestamp} · 不写入数据库`);
  };

  return (
    <div className="studio-page editor-page">
      <PageHeader
        eyebrow="测试 / 三国秘境 / v0.1"
        title="题目结构与模型权重"
        description="左侧选择测试节点，中间检查实际 Client 比例，右侧编辑内容与答案对人格维度的局部影响。"
        actions={
          <>
            <StatusChip tone="warning">Draft Model</StatusChip>
            <button
              className="studio-button"
              onClick={() => setDraftStatus('预览状态已刷新 · 未发布')}
              type="button"
            >
              预览
            </button>
            <button
              aria-expanded={isCompactViewport ? inspectorOpen : true}
              className="studio-button property-toggle-button"
              onClick={() => setInspectorOpen((current) => !current)}
              type="button"
            >
              {inspectorOpen ? '关闭属性' : '检查属性'}
            </button>
            <button
              className="studio-button studio-button--primary"
              onClick={saveDraft}
              type="button"
            >
              保存草稿（Prototype）
            </button>
          </>
        }
      />

      <div className="editor-status-line" role="status">
        <span>当前节点：{selectedQuestion.code}</span>
        <strong>{draftStatus}</strong>
      </div>

      <section aria-label="三国秘境测试编辑器" className="editor-workbench">
        <aside className="editor-tree-panel">
          <div className="workbench-panel-heading">
            <div>
              <span>STRUCTURE</span>
              <h2>测试结构树</h2>
            </div>
            <small>4 / 12 代表题</small>
          </div>

          <div className="tree-identity">
            <strong>三国秘境</strong>
            <span>你在三国会是谁？</span>
          </div>

          <div className="structure-tree">
            <div className="structure-tree__static">
              <span>封面</span>
              <small>Ready</small>
            </div>
            <div className="structure-tree__static">
              <span>引导</span>
              <small>Ready</small>
            </div>
            <div className="structure-tree__group">
              <p>QUESTIONS</p>
              {questions.map((question) => (
                <button
                  aria-pressed={selectedId === question.id}
                  className={selectedId === question.id ? 'is-selected' : undefined}
                  key={question.id}
                  onClick={() => setSelectedId(question.id)}
                  type="button"
                >
                  <span>{question.code}</span>
                  <strong>{question.title}</strong>
                  {selectedId === question.id ? <small>当前</small> : null}
                </button>
              ))}
            </div>
            {['结果', '付费报告', '分享卡'].map((item) => (
              <div className="structure-tree__static" key={item}>
                <span>{item}</span>
                <small>Prototype</small>
              </div>
            ))}
          </div>
        </aside>

        <section className="preview-panel">
          <div className="workbench-panel-heading workbench-panel-heading--row">
            <div>
              <span>CLIENT PREVIEW</span>
              <h2>实时预览</h2>
            </div>
            <SegmentedControl
              label="预览设备"
              onChange={setPreviewDevice}
              options={previewOptions}
              value={previewDevice}
            />
          </div>

          <div className={`preview-canvas preview-canvas--${previewDevice}`}>
            <article className="client-preview" aria-label={`${previewDevice} Client Preview`}>
              <div className="client-preview__visual">
                <Image
                  alt="三国秘境山河与城门视觉"
                  fill
                  priority
                  sizes={previewDevice === 'mobile' ? '360px' : '720px'}
                  src={threeKingdomsImage}
                />
                <div className="client-preview__visual-copy">
                  <span>三国秘境 / {selectedQuestion.code}</span>
                  <strong>半个时辰，决定下一步</strong>
                </div>
              </div>
              <div className="client-preview__body">
                <div className="client-preview__progress">
                  <span>{selectedQuestion.code} / 12</span>
                  <span>本地预览</span>
                </div>
                <h3>{selectedQuestion.prompt}</h3>
                <div className="client-preview__choices">
                  {selectedQuestion.choices.map((choice, index) => (
                    <button key={`${selectedQuestion.id}-${choice}`} type="button">
                      <span>{String.fromCharCode(65 + index)}</span>
                      <strong>{choice}</strong>
                    </button>
                  ))}
                </div>
              </div>
            </article>
          </div>
        </section>

        {isCompactViewport && inspectorOpen ? (
          <button
            aria-label="关闭属性检查器"
            className="property-panel-scrim"
            onClick={() => setInspectorOpen(false)}
            type="button"
          />
        ) : null}

        <aside
          aria-hidden={isCompactViewport && !inspectorOpen}
          className={`property-panel ${inspectorOpen ? 'is-open' : ''}`}
          {...(isCompactViewport && !inspectorOpen ? { inert: true } : {})}
        >
          <div className="workbench-panel-heading">
            <div>
              <span>PROPERTY PANEL</span>
              <h2>{selectedQuestion.code} 属性</h2>
            </div>
            <div className="property-panel__heading-actions">
              <StatusChip tone="accent">Local state</StatusChip>
              <button
                aria-label="关闭属性检查器"
                className="property-panel__close"
                onClick={() => setInspectorOpen(false)}
                type="button"
              >
                关闭
              </button>
            </div>
          </div>

          <EditorTabs onChange={setActiveTab} options={editorTabOptions} value={activeTab} />

          {activeTab === 'edit' ? (
            <div aria-label="题目编辑属性" className="property-section" role="tabpanel">
              <label className="studio-field">
                <span>Question</span>
                <textarea
                  onChange={(event) => updateQuestion({ prompt: event.currentTarget.value })}
                  rows={4}
                  value={selectedQuestion.prompt}
                />
              </label>
              <label className="studio-field">
                <span>Type</span>
                <select
                  onChange={(event) => updateQuestion({ type: event.currentTarget.value })}
                  value={selectedQuestion.type}
                >
                  <option>情境单选</option>
                  <option>二选一</option>
                  <option>轻量滑杆</option>
                </select>
              </label>
              <fieldset className="option-editor">
                <legend>Options</legend>
                {selectedQuestion.choices.map((choice, index) => (
                  <label key={`${selectedQuestion.id}-option-${index}`}>
                    <span>{String.fromCharCode(65 + index)}</span>
                    <input
                      onChange={(event) => updateChoice(index, event.currentTarget.value)}
                      type="text"
                      value={choice}
                    />
                  </label>
                ))}
              </fieldset>
            </div>
          ) : null}

          {activeTab === 'scoring' ? (
            <div
              aria-label="人格维度计分"
              className="property-section property-section--scoring"
              role="tabpanel"
            >
              <div className="property-explainer">
                <strong>Dimension Impact</strong>
                <p>每个值表示这个答案方向对局部人格信号的影响；当前仅保存在页面状态中。</p>
              </div>
              {selectedQuestion.impacts.map((impact, index) => (
                <DimensionSlider
                  key={`${selectedQuestion.id}-${impact.label}`}
                  label={impact.label}
                  max={50}
                  min={-50}
                  onChange={(value) => updateImpact(index, value)}
                  signed
                  value={impact.value}
                />
              ))}
            </div>
          ) : null}

          {activeTab === 'settings' ? (
            <div aria-label="题目原型设置" className="property-section" role="tabpanel">
              <dl className="settings-list">
                <div>
                  <dt>可见状态</dt>
                  <dd>内部预览</dd>
                </div>
                <div>
                  <dt>题目版本</dt>
                  <dd>v0.1 Prototype</dd>
                </div>
                <div>
                  <dt>预计作答</dt>
                  <dd>20–35 秒</dd>
                </div>
                <div>
                  <dt>真实发布</dt>
                  <dd>未接入</dd>
                </div>
              </dl>
              <p className="prototype-boundary">NO REAL CRUD · NO PUBLISH PIPELINE</p>
            </div>
          ) : null}
        </aside>
      </section>
    </div>
  );
}

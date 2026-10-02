'use client';

import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { useMemo, useState } from 'react';
import { hasPermission } from '@answer-mystery/domain/studio-authoring';
import type {
  OptionDraft,
  QuestionDraft,
  ResultTemplateDraft,
  TestDraft,
} from '@answer-mystery/domain/studio-authoring';
import { useStudioLive } from './studio-live-context';
import { FormField, PageHeader, StatusChip, StudioDialog } from './studio-ui';
import { WorldExperienceEditor } from './world-experience-fields';
import { PLAYABLE_QUESTION_TYPES } from '@answer-mystery/domain';
import { questionPresentationSchema } from '@answer-mystery/schemas';

type Selection = {
  readonly kind: 'test' | 'question' | 'result' | 'commercial' | 'share';
  readonly id?: string;
};
type WeightRow = { readonly dimensionId: string; readonly weight: number };
const swallow = (promise: Promise<unknown>) => void promise.catch(() => undefined);

function assetUrl(
  assetId: string | null,
  assets: readonly { readonly id: string; readonly url: string }[],
): string | null {
  return assets.find((asset) => asset.id === assetId)?.url ?? null;
}

function TestInspector({ test }: { readonly test: TestDraft }) {
  const { command } = useStudioLive();
  const [name, setName] = useState(test.name);
  const [subtitle, setSubtitle] = useState(test.subtitle);
  const [description, setDescription] = useState(test.description);
  const save = () =>
    swallow(
      command({
        action: 'updateTest',
        id: test.id,
        expectedRevision: test.revision,
        value: {
          slug: test.slug,
          name,
          subtitle,
          description,
          testType: test.testType,
          estimatedMinutes: test.estimatedMinutes,
          coverAsset: test.coverAsset,
          heroAsset: test.heroAsset,
          locale: test.locale,
          algorithmVersion: 'answer-mystery-weighted-rms-v1',
        },
      }),
    );
  return (
    <div className="inspector-form">
      <div className="inspector-section-title">
        <span>TEST METADATA</span>
        <StatusChip>R{test.revision}</StatusChip>
      </div>
      <FormField label="测试名称">
        <input value={name} onChange={(event) => setName(event.target.value)} />
      </FormField>
      <FormField label="副标题">
        <input value={subtitle} onChange={(event) => setSubtitle(event.target.value)} />
      </FormField>
      <FormField label="介绍">
        <textarea
          rows={6}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </FormField>
      <dl className="inspector-facts">
        <div>
          <dt>Slug</dt>
          <dd>{test.slug}</dd>
        </div>
        <div>
          <dt>算法</dt>
          <dd>{test.algorithmVersion}</dd>
        </div>
      </dl>
      <button className="studio-button studio-button--primary" onClick={save} type="button">
        保存测试信息
      </button>
      <WorldExperienceEditor key={`${test.id}-${test.revision}`} test={test} />
    </div>
  );
}

function QuestionInspector({
  question,
  options,
  selectedOptionId,
  onSelectOption,
}: {
  readonly question: QuestionDraft;
  readonly options: readonly OptionDraft[];
  readonly selectedOptionId: string | null;
  readonly onSelectOption: (id: string | null) => void;
}) {
  const { data, command, status } = useStudioLive();
  const [prompt, setPrompt] = useState(question.prompt);
  const [context, setContext] = useState(question.context);
  const [helperText, setHelperText] = useState(question.helperText);
  const [required, setRequired] = useState(question.required);
  const [stableKey, setStableKey] = useState(question.stableKey);
  const [type, setType] = useState(question.type);
  const [presentation, setPresentation] = useState(
    JSON.stringify(question.presentation ?? null, null, 2),
  );
  const [configError, setConfigError] = useState('');
  const save = () =>
    swallow(
      command({
        action: 'updateQuestion',
        id: question.id,
        expectedRevision: question.revision,
        value: {
          stableKey,
          sortOrder: question.sortOrder,
          type,
          ...(presentation.trim() && presentation.trim() !== 'null'
            ? { presentation: questionPresentationSchema.parse(JSON.parse(presentation)) }
            : {}),
          prompt,
          context,
          helperText,
          required,
          questionWeight: question.questionWeight,
        },
      }),
    );
  const addOption = () =>
    swallow(
      command({
        action: 'createOption',
        questionId: question.id,
        value: {
          stableKey: `${question.stableKey}-option-${options.length + 1}`,
          sortOrder: options.length,
          label: `新选项 ${options.length + 1}`,
          description: '',
          asset: null,
        },
      }),
    );
  const selected = options.find((option) => option.id === selectedOptionId) ?? null;
  return (
    <div className="inspector-form">
      <div className="inspector-section-title">
        <span>QUESTION INSPECTOR</span>
        <StatusChip
          tone={
            status.state === 'conflict'
              ? 'warning'
              : status.state === 'saved'
                ? 'success'
                : 'neutral'
          }
        >
          {status.state === 'saving'
            ? 'Saving'
            : status.state === 'saved'
              ? 'Saved'
              : status.state === 'conflict'
                ? 'Conflict'
                : 'Unsaved'}
        </StatusChip>
      </div>
      {status.state === 'conflict' ? (
        <div className="conflict-banner" role="alert">
          <strong>编辑冲突</strong>
          <p>{status.message}</p>
        </div>
      ) : null}
      <FormField label="Prompt">
        <textarea
          aria-describedby="prompt-hint"
          rows={3}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
        />
        <small id="prompt-hint">结果会按 React 结构化文本安全渲染。</small>
      </FormField>
      <FormField label="Context">
        <textarea rows={4} value={context} onChange={(event) => setContext(event.target.value)} />
      </FormField>
      <FormField label="Helper text">
        <input value={helperText} onChange={(event) => setHelperText(event.target.value)} />
      </FormField>
      <FormField label="Question type">
        <select
          value={type}
          onChange={(event) => setType(event.target.value as QuestionDraft['type'])}
        >
          {PLAYABLE_QUESTION_TYPES.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
      </FormField>
      <FormField
        label="题型配置与分支条件"
        hint="slider 的两个锚点、ranking 的 multipliers、allocation 的 total/step/unit、branch 的 conditions/effects 都是发布内容。"
      >
        <textarea
          rows={16}
          aria-label="题型配置与分支条件"
          value={presentation}
          onChange={(event) => setPresentation(event.target.value)}
        />
      </FormField>
      {configError ? <p role="alert">{configError}</p> : null}
      <FormField label="Stable key">
        <input value={stableKey} onChange={(event) => setStableKey(event.target.value)} />
      </FormField>
      <label className="studio-checkbox">
        <input
          checked={required}
          onChange={(event) => setRequired(event.target.checked)}
          type="checkbox"
        />
        <span>Required question</span>
      </label>
      <button
        className="studio-button studio-button--primary"
        onClick={() => {
          try {
            save();
            setConfigError('');
          } catch (error) {
            setConfigError(error instanceof Error ? error.message : '配置无效');
          }
        }}
        type="button"
      >
        保存题目
      </button>
      <div className="option-inspector-list">
        <div className="inspector-section-title">
          <span>OPTIONS / {options.length}</span>
          <button className="text-button" onClick={addOption} type="button">
            添加选项
          </button>
        </div>
        {options.map((option) => (
          <button
            className={selected?.id === option.id ? 'is-selected' : ''}
            key={option.id}
            onClick={() => onSelectOption(option.id)}
            type="button"
          >
            <span>{String.fromCharCode(65 + option.sortOrder)}</span>
            <strong>{option.label}</strong>
            <small>R{option.revision}</small>
          </button>
        ))}
      </div>
      {selected && data ? (
        <OptionInspector
          key={`${selected.id}-${selected.revision}`}
          option={selected}
          testId={question.testId}
        />
      ) : (
        <p className="inspector-placeholder">选择一个选项以编辑文案和人格权重。</p>
      )}
    </div>
  );
}

function OptionInspector({
  option,
  testId,
}: {
  readonly option: OptionDraft;
  readonly testId: string;
}) {
  const { data, command } = useStudioLive();
  const [label, setLabel] = useState(option.label);
  const [description, setDescription] = useState(option.description);
  const sourceWeights = useMemo(
    () => data?.snapshot.optionWeights.filter((weight) => weight.optionId === option.id) ?? [],
    [data?.snapshot.optionWeights, option.id],
  );
  const localDimensionById = useMemo(
    () =>
      new Map(
        data?.snapshot.localDimensions
          .filter((dimension) => dimension.testId === testId)
          .map((dimension) => [dimension.id, dimension.stableKey]) ?? [],
      ),
    [data?.snapshot.localDimensions, testId],
  );
  const [weights, setWeights] = useState<WeightRow[]>(
    sourceWeights.map((weight) => ({
      dimensionId: localDimensionById.get(weight.dimensionId) ?? weight.dimensionId,
      weight: weight.weight,
    })),
  );
  const [newDimension, setNewDimension] = useState('');
  if (!data) return null;
  const dimensions = [
    ...data.snapshot.globalDimensions.map((dimension) => ({
      id: dimension.id,
      label: dimension.label,
    })),
    ...data.snapshot.localDimensions
      .filter((dimension) => dimension.testId === testId)
      .map((dimension) => ({ id: dimension.stableKey, label: dimension.label })),
  ];
  const saveCopy = async () => {
    await command({
      action: 'updateOption',
      id: option.id,
      expectedRevision: option.revision,
      value: {
        stableKey: option.stableKey,
        sortOrder: option.sortOrder,
        label,
        description,
        asset: option.asset,
      },
    });
  };
  const saveWeights = () =>
    swallow(
      command({
        action: 'replaceOptionWeights',
        optionId: option.id,
        expectedRevision: option.revision,
        weights,
      }),
    );
  const addWeight = () => {
    if (newDimension && !weights.some((weight) => weight.dimensionId === newDimension))
      setWeights((current) => [...current, { dimensionId: newDimension, weight: 0 }]);
    setNewDimension('');
  };
  return (
    <div className="option-detail">
      <FormField label="选项文案">
        <textarea rows={3} value={label} onChange={(event) => setLabel(event.target.value)} />
      </FormField>
      <FormField label="说明">
        <input value={description} onChange={(event) => setDescription(event.target.value)} />
      </FormField>
      <button className="studio-button" onClick={() => swallow(saveCopy())} type="button">
        保存选项文案
      </button>
      <div className="weight-editor">
        <div className="inspector-section-title">
          <span>OPTION WEIGHTS</span>
          <StatusChip>{weights.length}</StatusChip>
        </div>
        {weights.map((row, index) => (
          <div className="weight-row" key={row.dimensionId}>
            <label>
              <span>
                {dimensions.find((dimension) => dimension.id === row.dimensionId)?.label ??
                  row.dimensionId}
              </span>
              <input
                aria-label={`${row.dimensionId} 权重`}
                max={100}
                min={-100}
                onChange={(event) =>
                  setWeights((current) =>
                    current.map((entry, rowIndex) =>
                      rowIndex === index ? { ...entry, weight: Number(event.target.value) } : entry,
                    ),
                  )
                }
                type="number"
                value={row.weight}
              />
            </label>
            <button
              aria-label={`移除 ${row.dimensionId}`}
              onClick={() =>
                setWeights((current) => current.filter((_, rowIndex) => rowIndex !== index))
              }
              type="button"
            >
              移除
            </button>
          </div>
        ))}
        <div className="weight-add">
          <select
            aria-label="选择要添加的维度"
            value={newDimension}
            onChange={(event) => setNewDimension(event.target.value)}
          >
            <option value="">选择维度…</option>
            {dimensions
              .filter((dimension) => !weights.some((weight) => weight.dimensionId === dimension.id))
              .map((dimension) => (
                <option key={dimension.id} value={dimension.id}>
                  {dimension.label}
                </option>
              ))}
          </select>
          <button
            className="studio-button"
            disabled={!newDimension}
            onClick={addWeight}
            type="button"
          >
            添加
          </button>
        </div>
        <button
          className="studio-button studio-button--primary"
          onClick={saveWeights}
          type="button"
        >
          保存权重
        </button>
      </div>
    </div>
  );
}

function ResultInspector({ testId }: { readonly testId: string }) {
  const { data, command } = useStudioLive();
  const characters =
    data?.snapshot.testCharacters
      .filter((link) => link.testId === testId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((link) =>
        data.snapshot.characters.find((character) => character.id === link.characterId),
      )
      .filter((value): value is NonNullable<typeof value> => Boolean(value)) ?? [];
  const [characterId, setCharacterId] = useState(characters[0]?.id ?? '');
  const template =
    data?.snapshot.resultTemplates.find(
      (candidate) => candidate.characterId === characterId && candidate.locale === 'zh-CN',
    ) ?? null;
  return (
    <div className="inspector-form">
      <div className="inspector-section-title">
        <span>RESULT TEMPLATE</span>
        <StatusChip>{characters.length}</StatusChip>
      </div>
      <FormField label="角色">
        <select value={characterId} onChange={(event) => setCharacterId(event.target.value)}>
          {characters.map((character) => (
            <option key={character.id} value={character.id}>
              {character.name}
            </option>
          ))}
        </select>
      </FormField>
      {characterId ? (
        <ResultTemplateFields
          characterId={characterId}
          key={`${characterId}-${template?.revision ?? 0}`}
          template={template}
          command={command}
        />
      ) : (
        <p className="inspector-placeholder">先为测试创建角色。</p>
      )}
    </div>
  );
}

function ResultTemplateFields({
  characterId,
  template,
  command,
}: {
  readonly characterId: string;
  readonly template: ResultTemplateDraft | null;
  readonly command: ReturnType<typeof useStudioLive>['command'];
}) {
  const [headline, setHeadline] = useState(template?.headline ?? '你的答案更接近…');
  const [tagline, setTagline] = useState(template?.tagline ?? '');
  const [freeSummary, setFreeSummary] = useState(template?.freeSummary ?? '');
  const [deepReportPreview, setDeepReportPreview] = useState(template?.deepReportPreview ?? '');
  const [shareLine, setShareLine] = useState(template?.shareLine ?? '');
  const save = () =>
    swallow(
      command({
        action: 'upsertResultTemplate',
        characterId,
        locale: 'zh-CN',
        expectedRevision: template?.revision ?? 0,
        value: {
          headline,
          tagline,
          keywords: template?.keywords ? [...template.keywords] : ['待完善'],
          whyLines: template?.whyLines ? [...template.whyLines] : ['依据当前选择生成。'],
          freeSummary,
          deepReportPreview,
          shareLine,
        },
      }),
    );
  return (
    <>
      <FormField label="Headline">
        <input value={headline} onChange={(event) => setHeadline(event.target.value)} />
      </FormField>
      <FormField label="Tagline">
        <textarea rows={3} value={tagline} onChange={(event) => setTagline(event.target.value)} />
      </FormField>
      <FormField label="Free summary">
        <textarea
          rows={4}
          value={freeSummary}
          onChange={(event) => setFreeSummary(event.target.value)}
        />
      </FormField>
      <FormField label="Deep report preview">
        <textarea
          rows={5}
          value={deepReportPreview}
          onChange={(event) => setDeepReportPreview(event.target.value)}
        />
      </FormField>
      <FormField label="Share line">
        <input value={shareLine} onChange={(event) => setShareLine(event.target.value)} />
      </FormField>
      <button className="studio-button studio-button--primary" onClick={save} type="button">
        保存结果模板
      </button>
    </>
  );
}

function CommercialInspector({ testId }: { readonly testId: string }) {
  const { data, command } = useStudioLive();
  const config =
    data?.snapshot.commercialConfigs.find((candidate) => candidate.testId === testId) ?? null;
  const [free, setFree] = useState(config?.freeResultEnabled ?? true);
  const [deep, setDeep] = useState(config?.deepReportEnabled ?? false);
  const [price, setPrice] = useState(config?.displayPrice ?? 990);
  const [title, setTitle] = useState(config?.paywallTitle ?? '解锁深度报告');
  const [description, setDescription] = useState(
    config?.paywallDescription ?? '查看完整的维度解释。',
  );
  const save = () =>
    swallow(
      command({
        action: 'upsertCommercialConfig',
        testId,
        expectedRevision: config?.revision ?? 0,
        value: {
          freeResultEnabled: free,
          deepReportEnabled: deep,
          displayPrice: price,
          currency: 'CNY',
          paywallTitle: title,
          paywallDescription: description,
        },
      }),
    );
  return (
    <div className="inspector-form">
      <div className="inspector-section-title">
        <span>COMMERCIAL DISPLAY</span>
        <StatusChip tone="accent">非支付</StatusChip>
      </div>
      <label className="studio-checkbox">
        <input checked={free} onChange={(event) => setFree(event.target.checked)} type="checkbox" />
        <span>显示免费结果</span>
      </label>
      <label className="studio-checkbox">
        <input checked={deep} onChange={(event) => setDeep(event.target.checked)} type="checkbox" />
        <span>显示深度报告入口</span>
      </label>
      <FormField label="展示价格（分）" hint={`${price} = ¥${(price / 100).toFixed(2)}`}>
        <input
          id="price"
          min={0}
          onChange={(event) => setPrice(Number(event.target.value))}
          step={1}
          type="number"
          value={price}
        />
      </FormField>
      <FormField label="Paywall 标题">
        <input value={title} onChange={(event) => setTitle(event.target.value)} />
      </FormField>
      <FormField label="Paywall 说明">
        <textarea
          rows={5}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </FormField>
      <p className="commercial-boundary">
        仅为发布内容展示配置；未创建订单、支付、退款或会员能力。
      </p>
      <button className="studio-button studio-button--primary" onClick={save} type="button">
        保存展示配置
      </button>
    </div>
  );
}

export function TestEditorView({ routeSlug }: { readonly routeSlug: string }) {
  const search = useSearchParams();
  return <TestEditorBody key={`${routeSlug}:${search.toString()}`} routeSlug={routeSlug} />;
}

function TestEditorBody({ routeSlug }: { readonly routeSlug: string }) {
  const { data, command, status } = useStudioLive();
  const search = useSearchParams();
  const test = data?.snapshot.tests.find(
    (candidate) => candidate.slug === routeSlug || candidate.id === routeSlug,
  );
  const questions = useMemo(
    () =>
      data && test
        ? data.snapshot.questions
            .filter((question) => question.testId === test.id)
            .sort((a, b) => a.sortOrder - b.sortOrder)
        : [],
    [data, test],
  );
  const initialQuestion = search.get('question');
  const initialSection = search.get('section') === 'commercial' ? 'commercial' : 'test';
  const [selection, setSelection] = useState<Selection>({
    kind:
      initialQuestion && questions.some((question) => question.id === initialQuestion)
        ? 'question'
        : initialSection,
    id: initialQuestion ?? undefined,
  });
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [previewWidth, setPreviewWidth] = useState<'375' | '1440'>('375');
  const [previewAnswer, setPreviewAnswer] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(!!initialQuestion || search.has('section'));
  const [deleteQuestion, setDeleteQuestion] = useState<QuestionDraft | null>(null);
  if (!data || !test)
    return (
      <div className="studio-page">
        <PageHeader
          eyebrow="CONTENT / TEST EDITOR"
          title="没有可编辑测试"
          description="请先创建或导入测试。"
        />
      </div>
    );
  const selectedQuestion =
    selection.kind === 'question'
      ? questions.find((question) => question.id === selection.id)
      : null;
  const options = selectedQuestion
    ? data.snapshot.options
        .filter((option) => option.questionId === selectedQuestion.id)
        .sort((a, b) => a.sortOrder - b.sortOrder)
    : [];
  if (!hasPermission(data.actor, 'TEST', 'UPDATE'))
    return (
      <div className="studio-page">
        <PageHeader
          eyebrow="内容 / 只读"
          title={test.name}
          description="当前角色只能查看内容，不能编辑。"
        />
        <p>{test.description}</p>
        <p>草稿修订 R{test.revision}</p>
        <section className="studio-panel">
          <h2>
            {selectedQuestion
              ? '当前定位题目'
              : initialSection === 'commercial'
                ? '商业展示配置'
                : '测试内容'}
          </h2>
          {selectedQuestion ? (
            <>
              <p>{selectedQuestion.prompt}</p>
              <ul>
                {options.map((option) => (
                  <li key={option.id}>{option.label}</li>
                ))}
              </ul>
            </>
          ) : initialSection === 'commercial' ? (
            <pre>
              {JSON.stringify(
                data.snapshot.commercialConfigs.find((entry) => entry.testId === test.id) ?? null,
                null,
                2,
              )}
            </pre>
          ) : (
            <ul>
              {questions.map((question) => (
                <li key={question.id}>{question.prompt}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  const canPublish = hasPermission(data.actor, 'PUBLICATION', 'PUBLISH');
  const firstCharacterLink = data.snapshot.testCharacters
    .filter((link) => link.testId === test.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)[0];
  const firstCharacter = data.snapshot.characters.find(
    (character) => character.id === firstCharacterLink?.characterId,
  );
  const firstTemplate = data.snapshot.resultTemplates.find(
    (template) => template.characterId === firstCharacter?.id,
  );
  const commercial = data.snapshot.commercialConfigs.find(
    (candidate) => candidate.testId === test.id,
  );
  const image = assetUrl(firstCharacter?.portraitAsset ?? test.coverAsset, data.snapshot.assets);
  const addQuestion = () =>
    swallow(
      command({
        action: 'createQuestion',
        testId: test.id,
        value: {
          stableKey: `${test.slug}-q${questions.length + 1}`,
          sortOrder: questions.length,
          type: 'single-choice',
          prompt: `新题目 ${questions.length + 1}`,
          context: '补充这道题的情境。',
          helperText: '',
          required: true,
          questionWeight: 1,
        },
      }),
    );
  const move = (question: QuestionDraft, delta: number) => {
    const index = questions.findIndex((candidate) => candidate.id === question.id);
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const ids = questions.map((candidate) => candidate.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    swallow(command({ action: 'reorderQuestions', testId: test.id, orderedQuestionIds: ids }));
  };
  return (
    <div className="studio-page test-editor-page">
      <PageHeader
        eyebrow={`CONTENT / TEST / R${test.revision}`}
        title={test.name}
        description={`${questions.length} 道题 · ${data.snapshot.testCharacters.filter((link) => link.testId === test.id).length} 个角色 · 草稿与已发布内容分别保存`}
        actions={
          <>
            <StatusChip
              tone={
                data.snapshot.currentPublications.some((pointer) => pointer.testId === test.id)
                  ? 'success'
                  : 'neutral'
              }
            >
              {test.status}
            </StatusChip>
            <button
              className="studio-button property-toggle-button"
              onClick={() => setInspectorOpen(true)}
              type="button"
            >
              打开属性
            </button>
            <a
              className="studio-button"
              href={
                canPublish ? '/validation' : `/content/${encodeURIComponent(test.slug)}/publish`
              }
            >
              {canPublish ? '发布验证' : '发布准备'}
            </a>
          </>
        }
      />
      <div className="editor-save-strip" aria-live="polite" data-state={status.state}>
        <span>{status.state.toUpperCase()}</span>
        <strong>{status.message || '选择内容开始编辑'}</strong>
        <small>草稿修订 R{test.revision}</small>
      </div>
      <section className="editor-workbench live-editor-workbench">
        <aside className="editor-tree-panel">
          <div className="workbench-panel-heading">
            <div>
              <span>STRUCTURE TREE</span>
              <h2>测试结构</h2>
            </div>
            <small>{questions.length} Q</small>
          </div>
          <div className="structure-tree">
            <button
              className={selection.kind === 'test' ? 'is-selected' : ''}
              onClick={() => setSelection({ kind: 'test' })}
              type="button"
            >
              <span>00</span>
              <strong>Cover / Intro</strong>
            </button>
            {questions.map((question, index) => (
              <div className="structure-question" key={question.id}>
                <button
                  className={
                    selection.kind === 'question' && selectedQuestion?.id === question.id
                      ? 'is-selected'
                      : ''
                  }
                  onClick={() => {
                    setSelection({ kind: 'question', id: question.id });
                    setSelectedOptionId(null);
                    setPreviewAnswer(null);
                  }}
                  type="button"
                >
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <strong>{question.prompt}</strong>
                  <small>
                    {
                      data.snapshot.options.filter((option) => option.questionId === question.id)
                        .length
                    }
                  </small>
                </button>
                <div>
                  <button
                    aria-label="上移题目"
                    disabled={index === 0}
                    onClick={() => move(question, -1)}
                    type="button"
                  >
                    上移
                  </button>
                  <button
                    aria-label="下移题目"
                    disabled={index === questions.length - 1}
                    onClick={() => move(question, 1)}
                    type="button"
                  >
                    下移
                  </button>
                  <button
                    aria-label="复制题目"
                    onClick={() =>
                      swallow(
                        command({
                          action: 'duplicateQuestion',
                          id: question.id,
                          expectedRevision: question.revision,
                        }),
                      )
                    }
                    type="button"
                  >
                    复制
                  </button>
                  <button
                    aria-label="删除题目"
                    onClick={() => setDeleteQuestion(question)}
                    type="button"
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
            <button className="structure-add" onClick={addQuestion} type="button">
              添加题目
            </button>
            <button
              className={selection.kind === 'result' ? 'is-selected' : ''}
              onClick={() => setSelection({ kind: 'result' })}
              type="button"
            >
              <span>R</span>
              <strong>结果</strong>
            </button>
            <button
              className={selection.kind === 'commercial' ? 'is-selected' : ''}
              onClick={() => setSelection({ kind: 'commercial' })}
              type="button"
            >
              <span>¥</span>
              <strong>商业展示</strong>
            </button>
            <button
              className={selection.kind === 'share' ? 'is-selected' : ''}
              onClick={() => setSelection({ kind: 'share' })}
              type="button"
            >
              <span>S</span>
              <strong>分享</strong>
            </button>
          </div>
        </aside>
        <div className="preview-panel">
          <div className="workbench-panel-heading">
            <div>
              <span>当前草稿预览</span>
              <h2>页面预览</h2>
            </div>
            <div className="preview-size-control">
              <button
                className={previewWidth === '375' ? 'is-selected' : ''}
                onClick={() => setPreviewWidth('375')}
                type="button"
              >
                375 × 812
              </button>
              <button
                className={previewWidth === '1440' ? 'is-selected' : ''}
                onClick={() => setPreviewWidth('1440')}
                type="button"
              >
                1440 × 900
              </button>
            </div>
          </div>
          <div className={`client-draft-frame client-draft-frame--${previewWidth}`}>
            {selection.kind === 'test' ? (
              <div
                className="draft-client-screen draft-client-intro"
                style={
                  image
                    ? {
                        backgroundImage: `linear-gradient(180deg, rgba(17,20,23,.08), rgba(17,20,23,.84)), url(${image})`,
                      }
                    : undefined
                }
              >
                <span>
                  答案秘境 · {data.snapshot.worlds.find((world) => world.id === test.worldId)?.name}
                </span>
                <div>
                  <small>
                    {questions.length} 次选择 · 约 {test.estimatedMinutes} 分钟
                  </small>
                  <h2>{test.name}</h2>
                  <p>{test.description}</p>
                  <button type="button">进入秘境</button>
                </div>
              </div>
            ) : selectedQuestion ? (
              <div className="draft-client-screen draft-client-question">
                <header>
                  <span>
                    第 {selectedQuestion.sortOrder + 1} 题 / 共 {questions.length} 题
                  </span>
                  <progress
                    max={Math.max(1, questions.length)}
                    value={selectedQuestion.sortOrder + 1}
                  />
                </header>
                <div>
                  <small>{selectedQuestion.context}</small>
                  <h2>{selectedQuestion.prompt}</h2>
                  <div className="draft-choices">
                    {options.map((option) => (
                      <button
                        aria-pressed={previewAnswer === option.id}
                        className={previewAnswer === option.id ? 'is-selected' : ''}
                        key={option.id}
                        onClick={() => setPreviewAnswer(option.id)}
                        type="button"
                      >
                        <span>{String.fromCharCode(65 + option.sortOrder)}</span>
                        <strong>{option.label}</strong>
                      </button>
                    ))}
                  </div>
                  <p>{selectedQuestion.helperText}</p>
                </div>
              </div>
            ) : selection.kind === 'commercial' ? (
              <div className="draft-client-screen draft-client-paywall">
                <span>深度报告</span>
                <h2>{commercial?.paywallTitle ?? '尚未配置'}</h2>
                <p>{commercial?.paywallDescription ?? '请在右侧配置展示内容。'}</p>
                <strong>
                  {commercial ? `¥${(commercial.displayPrice / 100).toFixed(2)}` : '—'}
                </strong>
                <button type="button">仅展示 · 未接支付</button>
              </div>
            ) : (
              <div className="draft-client-screen draft-client-result">
                {image ? (
                  <Image
                    alt={firstCharacter?.name ?? '结果角色'}
                    height={750}
                    loading="eager"
                    src={image}
                    unoptimized
                    width={600}
                  />
                ) : null}
                <span>{selection.kind === 'share' ? '分享预览' : '结果预览'}</span>
                <h2>{firstTemplate?.headline ?? '结果模板尚未配置'}</h2>
                <p>
                  {selection.kind === 'share'
                    ? firstTemplate?.shareLine
                    : firstTemplate?.freeSummary}
                </p>
                <div>
                  {firstTemplate?.keywords.map((keyword) => (
                    <b key={keyword}>{keyword}</b>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <aside className={`property-panel ${inspectorOpen ? 'is-open' : ''}`}>
          <div className="workbench-panel-heading">
            <div>
              <span>编辑内容</span>
              <h2>
                {selection.kind === 'question'
                  ? '题目与权重'
                  : selection.kind === 'test'
                    ? '测试信息'
                    : selection.kind === 'commercial'
                      ? '商业展示'
                      : '结果模板'}
              </h2>
            </div>
            <button
              className="property-panel__close"
              onClick={() => setInspectorOpen(false)}
              type="button"
            >
              关闭
            </button>
          </div>
          {selection.kind === 'test' ? (
            <TestInspector key={`${test.id}-${test.revision}`} test={test} />
          ) : selectedQuestion ? (
            <QuestionInspector
              key={`${selectedQuestion.id}-${selectedQuestion.revision}`}
              question={selectedQuestion}
              options={options}
              selectedOptionId={selectedOptionId}
              onSelectOption={setSelectedOptionId}
            />
          ) : selection.kind === 'commercial' ? (
            <CommercialInspector key={`${test.id}-${commercial?.revision ?? 0}`} testId={test.id} />
          ) : (
            <ResultInspector testId={test.id} />
          )}
        </aside>
      </section>
      {inspectorOpen ? (
        <button
          aria-label="关闭属性面板"
          className="property-panel-scrim"
          onClick={() => setInspectorOpen(false)}
          type="button"
        />
      ) : null}
      <StudioDialog
        open={Boolean(deleteQuestion)}
        onClose={() => setDeleteQuestion(null)}
        title="删除草稿题目"
        description="只删除当前草稿的题目、选项与权重；已发布历史不会受到影响。"
      >
        <div className="danger-dialog">
          <p>确认删除“{deleteQuestion?.prompt}”？该操作会写入审计日志。</p>
          <div className="dialog-actions">
            <button className="studio-button" onClick={() => setDeleteQuestion(null)} type="button">
              取消
            </button>
            <button
              className="studio-button studio-button--danger"
              onClick={() => {
                if (deleteQuestion)
                  swallow(
                    command({
                      action: 'deleteQuestion',
                      id: deleteQuestion.id,
                      expectedRevision: deleteQuestion.revision,
                      reason: 'Delete draft question from Studio editor.',
                    }).then(() => {
                      setDeleteQuestion(null);
                      setSelection({ kind: 'test' });
                    }),
                  );
              }}
              type="button"
            >
              删除草稿题目
            </button>
          </div>
        </div>
      </StudioDialog>
    </div>
  );
}

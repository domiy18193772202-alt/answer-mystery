'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { hasPermission, TEST_STATUSES } from '@answer-mystery/domain/studio-authoring';
import {
  filterStudioContent,
  findingDestination,
  type ContentFilters,
} from './studio-content-operations';
import type {
  PublicationValidationReport,
  StudioAuthoringSnapshot,
} from '@answer-mystery/domain/studio-authoring';
import { useStudioLive } from './studio-live-context';
import { EmptyState, PageHeader, StatusChip } from './studio-ui';
import {
  QUESTION_TYPE_LABELS,
  TEST_STATUS_LABELS,
  VALIDATION_SEVERITY_LABELS,
  formatStudioDate,
} from './product-language';
import { WorldExperiencePreview } from './world-experience-preview';

const WORKFLOW_STEPS = [
  { id: 'basics', label: '基本信息' },
  { id: 'questions', label: '题目' },
  { id: 'characters', label: '人物' },
  { id: 'mapping', label: '结果映射' },
  { id: 'assets', label: '素材' },
  { id: 'preview', label: '预览' },
  { id: 'publish', label: '发布准备' },
] as const;

type WorkflowStep = (typeof WORKFLOW_STEPS)[number]['id'];

function currentVersion(snapshot: StudioAuthoringSnapshot, testId: string): number | null {
  const pointer = snapshot.currentPublications.find((entry) => entry.testId === testId);
  if (!pointer) return null;
  return (
    snapshot.publications.find((entry) => entry.id === pointer.publicationId)?.versionNumber ?? null
  );
}

function testContext(snapshot: StudioAuthoringSnapshot, testId: string) {
  const test = snapshot.tests.find((entry) => entry.id === testId);
  if (!test) return null;
  const world = snapshot.worlds.find((entry) => entry.id === test.worldId);
  const questions = snapshot.questions.filter((entry) => entry.testId === test.id);
  const questionIds = new Set(questions.map((entry) => entry.id));
  const options = snapshot.options.filter((entry) => questionIds.has(entry.questionId));
  const characterLinks = snapshot.testCharacters.filter((entry) => entry.testId === test.id);
  const characterIds = new Set(characterLinks.map((entry) => entry.characterId));
  const characters = snapshot.characters.filter((entry) => characterIds.has(entry.id));
  const templates = snapshot.resultTemplates.filter((entry) => characterIds.has(entry.characterId));
  const vectors = snapshot.characterVectors.filter((entry) => characterIds.has(entry.characterId));
  const assets = snapshot.assets;
  const resolveAsset = (reference: string | null) =>
    reference
      ? (assets.find((entry) => entry.id === reference || entry.stableKey === reference) ?? null)
      : null;
  const requiredAssets = [
    { label: '秘境封面', reference: test.coverAsset },
    { label: '秘境主视觉', reference: test.heroAsset },
    ...characters.map((character) => ({
      label: `${character.name}人物图`,
      reference: character.portraitAsset,
    })),
  ];
  return {
    test,
    world,
    questions,
    options,
    characters,
    templates,
    vectors,
    resolveAsset,
    requiredAssets,
  };
}

function workflowHealth(
  context: NonNullable<ReturnType<typeof testContext>>,
  valid: boolean,
  validationIssueCount: number,
) {
  const { test, world, questions, options, characters, templates, vectors, requiredAssets } =
    context;
  const questionComplete =
    questions.length > 0 &&
    questions.every(
      (question) =>
        question.prompt.trim().length > 0 &&
        options.some((option) => option.questionId === question.id),
    );
  const characterComplete =
    characters.length > 0 &&
    characters.every((character) => character.name && character.summary && character.shortTitle);
  const mappingComplete =
    characters.length > 0 &&
    characters.every(
      (character) =>
        templates.some((template) => template.characterId === character.id) &&
        vectors.some((vector) => vector.characterId === character.id),
    );
  const missingAssets = requiredAssets.filter(
    (entry) => !entry.reference || !context.resolveAsset(entry.reference),
  ).length;
  return {
    basics: {
      complete: Boolean(world && test.name && test.description && test.estimatedMinutes),
      issues: world ? 0 : 1,
    },
    questions: {
      complete: questionComplete,
      issues: questions.length === 0 ? 1 : questions.filter((question) => !question.prompt).length,
    },
    characters: {
      complete: characterComplete,
      issues: characters.filter((character) => !character.summary || !character.shortTitle).length,
    },
    mapping: {
      complete: mappingComplete,
      issues: characters.filter(
        (character) =>
          !templates.some((template) => template.characterId === character.id) ||
          !vectors.some((vector) => vector.characterId === character.id),
      ).length,
    },
    assets: { complete: missingAssets === 0, issues: missingAssets },
    preview: { complete: Boolean(test.experience), issues: test.experience ? 0 : 1 },
    publish: { complete: valid, issues: validationIssueCount },
  } satisfies Readonly<Record<WorkflowStep, { complete: boolean; issues: number }>>;
}

export function ContentCenterView() {
  const { data } = useStudioLive();
  const [filters, setFilters] = useState<ContentFilters>({
    query: '',
    worldId: '',
    status: '',
    problem: 'ALL',
  });
  if (!data) return null;
  const canEdit = hasPermission(data.actor, 'TEST', 'UPDATE');
  const tests = filterStudioContent(data.snapshot.tests, data.validations, filters);
  return (
    <div className="studio-page content-center-page">
      <PageHeader
        eyebrow="内容生产"
        title="秘境内容中心"
        description="从一个秘境出发，连续完成题目、人物、结果、素材、预览和发布检查。日常编辑不需要理解底层数据表。"
        actions={
          canEdit ? (
            <Link className="studio-button" href="/system/content-import">
              导入已有内容
            </Link>
          ) : null
        }
      />
      <form
        className="user-directory-filters"
        role="search"
        onSubmit={(event) => event.preventDefault()}
      >
        <label>
          <span>名称搜索</span>
          <input
            value={filters.query}
            onChange={(event) => setFilters({ ...filters, query: event.target.value })}
          />
        </label>
        <label>
          <span>世界</span>
          <select
            value={filters.worldId}
            onChange={(event) => setFilters({ ...filters, worldId: event.target.value })}
          >
            <option value="">全部世界</option>
            {data.snapshot.worlds.map((world) => (
              <option key={world.id} value={world.id}>
                {world.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>状态</span>
          <select
            value={filters.status}
            onChange={(event) => setFilters({ ...filters, status: event.target.value })}
          >
            <option value="">全部状态</option>
            {TEST_STATUSES.map((value) => (
              <option key={value} value={value}>
                {TEST_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>校验问题</span>
          <select
            value={filters.problem}
            onChange={(event) =>
              setFilters({ ...filters, problem: event.target.value as ContentFilters['problem'] })
            }
          >
            <option value="ALL">全部内容</option>
            <option value="BLOCKER">存在阻断项</option>
            <option value="PROBLEM">存在阻断或质量提示</option>
          </select>
        </label>
      </form>
      <p role="status">
        当前显示 {tests.length} / {data.snapshot.tests.length} 项内容。
      </p>
      {data.snapshot.tests.length === 0 ? (
        <EmptyState
          title="还没有秘境内容"
          description="可以从高级工具导入经过验证的内容，或在基础信息页新建内容。导入后仍需人工检查，不会自动上线。"
          action={
            canEdit ? (
              <Link className="studio-button studio-button--primary" href="/system/content-import">
                前往高级工具
              </Link>
            ) : undefined
          }
        />
      ) : tests.length === 0 ? (
        <EmptyState title="没有匹配的内容" description="请调整名称、世界、状态或校验问题筛选。" />
      ) : (
        <div className="content-product-grid">
          {tests.map((test) => {
            const context = testContext(data.snapshot, test.id)!;
            const validation = data.validations[test.id];
            const health = workflowHealth(
              context,
              validation?.valid ?? false,
              (validation?.blockers.length ?? 0) + (validation?.warnings.length ?? 0),
            );
            const completeSteps = Object.values(health).filter((entry) => entry.complete).length;
            const version = currentVersion(data.snapshot, test.id);
            const cover = context.resolveAsset(test.coverAsset);
            return (
              <article className="content-product-card" key={test.id}>
                <div className="content-product-card__visual">
                  {cover ? (
                    <Image
                      alt={cover.alt || `${test.name}封面`}
                      fill
                      sizes="(max-width: 899px) 100vw, 420px"
                      src={cover.url}
                      unoptimized
                    />
                  ) : (
                    <span aria-hidden="true">秘</span>
                  )}
                  <StatusChip tone={version ? 'success' : 'neutral'}>
                    {version ? `线上 V${version}` : '尚未上线'}
                  </StatusChip>
                </div>
                <div className="content-product-card__body">
                  <div>
                    <span className="section-kicker">{context.world?.name ?? '未关联世界'}</span>
                    <h2>{test.name}</h2>
                    <p>{test.description || '还没有填写秘境介绍。'}</p>
                  </div>
                  <dl className="content-product-stats">
                    <div>
                      <dt>状态</dt>
                      <dd>{TEST_STATUS_LABELS[test.status]}</dd>
                    </div>
                    <div>
                      <dt>题目</dt>
                      <dd>{context.questions.length}</dd>
                    </div>
                    <div>
                      <dt>人物</dt>
                      <dd>{context.characters.length}</dd>
                    </div>
                    <div>
                      <dt>准备度</dt>
                      <dd>{completeSteps}/7</dd>
                    </div>
                  </dl>
                  <div className="content-product-health" aria-label={`${test.name}内容准备状态`}>
                    <span data-complete={health.assets.complete}>素材</span>
                    <span data-complete={health.mapping.complete}>结果映射</span>
                    <span data-complete={health.publish.complete}>发布检查</span>
                  </div>
                  <div className="content-product-card__footer">
                    <span>更新于 {formatStudioDate(test.updatedAt)}</span>
                    <Link
                      className="studio-button studio-button--primary"
                      href={`/content/${encodeURIComponent(test.slug)}/basics`}
                    >
                      {canEdit ? '继续编辑' : '查看内容'}
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ContentWorkflowView({
  routeSlug,
  routeStep,
}: {
  readonly routeSlug: string;
  readonly routeStep?: string;
}) {
  const { data } = useStudioLive();
  if (!data) return null;
  const test = data.snapshot.tests.find((entry) => entry.slug === routeSlug);
  const step: WorkflowStep = WORKFLOW_STEPS.some((entry) => entry.id === routeStep)
    ? (routeStep as WorkflowStep)
    : 'basics';
  if (!test) {
    return (
      <div className="studio-page">
        <EmptyState title="没有找到这个秘境" description="它可能已改名或不在当前工作空间。" />
      </div>
    );
  }
  const context = testContext(data.snapshot, test.id)!;
  const validation = data.validations[test.id];
  const health = workflowHealth(
    context,
    validation?.valid ?? false,
    (validation?.blockers.length ?? 0) + (validation?.warnings.length ?? 0),
  );
  const current = WORKFLOW_STEPS.find((entry) => entry.id === step)!;
  const stepIndex = WORKFLOW_STEPS.findIndex((entry) => entry.id === step);
  const previous = WORKFLOW_STEPS[stepIndex - 1];
  const next = WORKFLOW_STEPS[stepIndex + 1];

  return (
    <div className="studio-page content-workflow-page">
      <PageHeader
        eyebrow={`${context.world?.name ?? '秘境'} / 内容工作流`}
        title={test.name}
        description={`当前步骤：${current.label}。七个步骤共用同一份内容草稿，并沿用既有发布流程。`}
        actions={
          <Link className="studio-button" href="/content">
            返回内容中心
          </Link>
        }
      />
      <nav className="workflow-stepper" aria-label={`${test.name}编辑步骤`}>
        {WORKFLOW_STEPS.map((entry, index) => (
          <Link
            aria-current={entry.id === step ? 'step' : undefined}
            className={entry.id === step ? 'is-current' : undefined}
            href={`/content/${encodeURIComponent(test.slug)}/${entry.id}`}
            key={entry.id}
          >
            <span>{index + 1}</span>
            <strong>{entry.label}</strong>
            <small data-complete={health[entry.id].complete}>
              {health[entry.id].complete
                ? '已准备'
                : `${Math.max(1, health[entry.id].issues)} 项待处理`}
            </small>
          </Link>
        ))}
      </nav>
      <section className="workflow-stage" aria-labelledby="workflow-stage-title">
        <div className="workflow-stage__heading">
          <div>
            <span className="section-kicker">步骤 {stepIndex + 1} / 7</span>
            <h2 id="workflow-stage-title">{current.label}</h2>
          </div>
          <StatusChip tone={health[step].complete ? 'success' : 'warning'}>
            {health[step].complete ? '本步骤已准备' : '需要继续完善'}
          </StatusChip>
        </div>
        {step === 'basics' ? <BasicsStage context={context} /> : null}
        {step === 'questions' ? <QuestionsStage context={context} /> : null}
        {step === 'characters' ? <CharactersStage context={context} /> : null}
        {step === 'mapping' ? <MappingStage context={context} /> : null}
        {step === 'assets' ? <AssetsStage context={context} /> : null}
        {step === 'preview' ? <WorldExperiencePreview /> : null}
        {step === 'publish' ? (
          <PublishStage
            validation={validation}
            testSlug={test.slug}
            version={currentVersion(data.snapshot, test.id)}
          />
        ) : null}
      </section>
      <div className="workflow-pagination" aria-label="工作流前后步骤">
        {previous ? (
          <Link className="studio-button" href={`/content/${test.slug}/${previous.id}`}>
            上一步：{previous.label}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link
            className="studio-button studio-button--primary"
            href={`/content/${test.slug}/${next.id}`}
          >
            下一步：{next.label}
          </Link>
        ) : (
          <Link className="studio-button" href="/content">
            完成并返回内容中心
          </Link>
        )}
      </div>
    </div>
  );
}

type Context = NonNullable<ReturnType<typeof testContext>>;

function BasicsStage({ context }: { readonly context: Context }) {
  return (
    <div className="workflow-summary-grid">
      <article>
        <span>秘境名称</span>
        <strong>{context.world?.name ?? '尚未关联'}</strong>
        <p>{context.world?.shortDescription || '还没有填写世界简介。'}</p>
      </article>
      <article>
        <span>测试名称</span>
        <strong>{context.test.name}</strong>
        <p>{context.test.subtitle || context.test.description || '还没有填写引导文案。'}</p>
      </article>
      <article>
        <span>预计体验</span>
        <strong>{context.test.estimatedMinutes} 分钟</strong>
        <p>
          {context.questions.length} 道题 · {TEST_STATUS_LABELS[context.test.status]}
        </p>
      </article>
      <article className="workflow-summary-grid__action">
        <h3>需要修改文字或设置？</h3>
        <p>打开基础信息编辑页，保存后会继续使用这份内容。</p>
        <Link className="studio-button studio-button--primary" href={`/tests/${context.test.slug}`}>
          编辑基本信息
        </Link>
        <details>
          <summary>高级信息</summary>
          <dl>
            <div>
              <dt>秘境内部标识</dt>
              <dd>{context.world?.id ?? '—'}</dd>
            </div>
            <div>
              <dt>测试内部标识</dt>
              <dd>{context.test.id}</dd>
            </div>
            <div>
              <dt>草稿修订</dt>
              <dd>{context.test.revision}</dd>
            </div>
          </dl>
        </details>
      </article>
    </div>
  );
}

function QuestionsStage({ context }: { readonly context: Context }) {
  return context.questions.length === 0 ? (
    <EmptyState title="还没有题目" description="先添加第一道题，再继续人物与结果映射。" />
  ) : (
    <>
      <div className="workflow-table-wrap">
        <table>
          <caption>{context.test.name}题目列表</caption>
          <thead>
            <tr>
              <th>题号</th>
              <th>题目正文</th>
              <th>提问方式</th>
              <th>选项</th>
              <th>完整性</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {[...context.questions]
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((question, index) => {
                const optionCount = context.options.filter(
                  (entry) => entry.questionId === question.id,
                ).length;
                const complete = Boolean(question.prompt && optionCount > 0);
                return (
                  <tr key={question.id}>
                    <td>{index + 1}</td>
                    <th scope="row">{question.prompt || '未填写题目正文'}</th>
                    <td>{QUESTION_TYPE_LABELS[question.type]}</td>
                    <td>{optionCount} 个</td>
                    <td>
                      <StatusChip tone={complete ? 'success' : 'warning'}>
                        {complete ? '完整' : '待补充'}
                      </StatusChip>
                    </td>
                    <td>
                      <Link className="text-link" href={`/tests/${context.test.slug}`}>
                        进入编辑
                      </Link>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      <p className="workflow-help">
        条件分支和维度关联会在编辑器的对应题目中显示；默认列表只呈现内容生产需要的信息。
      </p>
    </>
  );
}

function CharactersStage({ context }: { readonly context: Context }) {
  return context.characters.length === 0 ? (
    <EmptyState title="还没有人物" description="人物是用户最终得到的结果，需要先建立人物内容。" />
  ) : (
    <div className="workflow-character-grid">
      {context.characters.map((character) => {
        const portrait = context.resolveAsset(character.portraitAsset);
        const template = context.templates.find((entry) => entry.characterId === character.id);
        return (
          <article key={character.id}>
            <div className="workflow-character-grid__portrait">
              {portrait ? (
                <Image
                  alt={portrait.alt || character.name}
                  fill
                  sizes="180px"
                  src={portrait.url}
                  unoptimized
                />
              ) : (
                <span>{character.name.slice(0, 1)}</span>
              )}
            </div>
            <div>
              <span>{character.shortTitle || '一句定位待补充'}</span>
              <h3>{character.name}</h3>
              <p>{character.summary || '人物特点待补充。'}</p>
              <StatusChip tone={template ? 'success' : 'warning'}>
                {template ? '结果文案已配置' : '结果文案待补充'}
              </StatusChip>
              <Link className="text-link" href={`/characters/${encodeURIComponent(character.id)}`}>
                编辑人物
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function MappingStage({ context }: { readonly context: Context }) {
  const rows = context.characters.map((character) => ({
    character,
    hasVector: context.vectors.some((entry) => entry.characterId === character.id),
    hasTemplate: context.templates.some((entry) => entry.characterId === character.id),
  }));
  const complete = rows.filter((entry) => entry.hasVector && entry.hasTemplate).length;
  return (
    <div className="mapping-stage">
      <div className="mapping-stage__intro">
        <span className="section-kicker">人物结果覆盖</span>
        <h3>
          {complete} / {rows.length} 个人物已完成基础映射
        </h3>
        <p>结果映射决定不同答题倾向更容易匹配到哪些人物。详细的倾向设置可在高级工具中查看。</p>
        <div>
          <Link className="studio-button studio-button--primary" href="/matrix">
            调整结果映射
          </Link>
          <Link className="studio-button" href="/simulator">
            检查结果覆盖
          </Link>
        </div>
      </div>
      <div className="mapping-coverage-list">
        {rows.map(({ character, hasVector, hasTemplate }) => (
          <article key={character.id}>
            <strong>{character.name}</strong>
            <span data-complete={hasVector}>{hasVector ? '匹配倾向已配置' : '匹配倾向待配置'}</span>
            <span data-complete={hasTemplate}>
              {hasTemplate ? '结果文案已完成' : '结果文案待完成'}
            </span>
          </article>
        ))}
      </div>
    </div>
  );
}

function AssetsStage({ context }: { readonly context: Context }) {
  return (
    <div className="workflow-assets-grid">
      {context.requiredAssets.map((required) => {
        const asset = context.resolveAsset(required.reference);
        return (
          <article key={required.label}>
            <div>
              {asset ? (
                <Image
                  alt={asset.alt || required.label}
                  fill
                  sizes="280px"
                  src={asset.url}
                  unoptimized
                />
              ) : (
                <span aria-hidden="true">＋</span>
              )}
            </div>
            <strong>{required.label}</strong>
            <StatusChip tone={asset ? 'success' : 'warning'}>
              {asset ? '已配置' : '缺少素材'}
            </StatusChip>
            {asset ? <small>使用位置：{asset.usage}</small> : <small>发布前需要补充</small>}
          </article>
        );
      })}
      <Link className="studio-button" href="/assets">
        打开公共素材库
      </Link>
    </div>
  );
}

function PublishStage({
  validation,
  testSlug,
  version,
}: {
  readonly validation: PublicationValidationReport | undefined;
  readonly testSlug: string;
  readonly version: number | null;
}) {
  const { data } = useStudioLive();
  const test = data?.snapshot.tests.find((entry) => entry.slug === testSlug);
  const canPublish = !!data && hasPermission(data.actor, 'PUBLICATION', 'PUBLISH');
  const findings = [...(validation?.blockers ?? []), ...(validation?.warnings ?? [])];
  return (
    <div className="publish-readiness">
      <article className="publish-readiness__summary" data-ready={validation?.valid ?? false}>
        <span>{validation?.valid ? '发布检查已通过' : '尚未达到发布条件'}</span>
        <strong>
          {validation?.valid
            ? '内容可以进入本地审阅发布'
            : `${validation?.blockers.length ?? 0} 项必须处理`}
        </strong>
        <p>
          当前版本：{version ? `V${version}` : '尚无已发布版本'}
          。完成发布准备后会生成新的内容版本。本地审核不会直接发布到正式环境。
        </p>
      </article>
      <div className="publish-readiness__list">
        {findings.length === 0 ? (
          <p role="status">内容完整性、人物、结果覆盖和素材检查均未发现问题。</p>
        ) : (
          findings.map((finding) => (
            <article key={`${finding.code}:${finding.path}`}>
              <StatusChip tone="warning">{VALIDATION_SEVERITY_LABELS[finding.severity]}</StatusChip>
              <strong>{finding.message}</strong>
              <small>{finding.path}</small>
              {data && test ? (
                <Link href={findingDestination(data.snapshot, test.id, finding)}>定位内容</Link>
              ) : null}
            </article>
          ))
        )}
      </div>
      <div className="publish-readiness__actions">
        <Link className="studio-button" href={`/tests/${testSlug}`}>
          返回修改内容
        </Link>
        {canPublish ? (
          <Link className="studio-button studio-button--primary" href="/validation">
            打开发布审阅
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function SystemHubView() {
  const { data } = useStudioLive();
  const groups = [
    {
      title: '管理员与权限',
      description: '查看后台账号、分配岗位角色，追溯每次权限和管理员变更。',
      links: [
        ['管理员', '/system/admins'],
        ['权限管理', '/system/roles'],
        ['操作日志', '/audit'],
      ],
    },
    {
      title: '内容配置工具',
      description: '适合内容规则维护与专项复核，日常运营无需进入。',
      links: [
        ['内容包管理', '/content-packs'],
        ['世界设置', '/worlds'],
        ['人物倾向设置', '/dimensions'],
        ['结果匹配查看', '/matrix'],
        ['结果模拟', '/simulator'],
        ['发布检查', '/validation'],
      ],
    },
    {
      title: '发布与记录',
      description: '查看每次发布生成的内容版本和管理员操作记录。',
      links: [
        ['发布记录', '/publications'],
        ['操作记录', '/audit'],
        ['内容统计', '/system/content-data'],
        ['阶段档案检查', '/profiles'],
      ],
    },
    {
      title: '独立内容资源',
      description: '需要跨秘境维护时再使用这些公共资源入口。',
      links: [
        ['公共素材库', '/assets'],
        ['完整题库', '/questions'],
        ['完整人物库', '/characters'],
        ['体验预览工具', '/experience-preview'],
        ['内容展示配置', '/commercial'],
      ],
    },
  ] as const;
  return (
    <div className="studio-page system-hub-page">
      <PageHeader
        eyebrow="系统 / 治理"
        title="系统治理"
        description="管理后台访问权限与操作记录，内容配置工具按权限开放。"
      />
      <div className="system-hub-grid">
        {groups.map((group) => (
          <section className="studio-panel" key={group.title}>
            <h2>{group.title}</h2>
            <p>{group.description}</p>
            <nav aria-label={group.title}>
              {group.links.map(([label, href]) => (
                <Link href={href} key={href}>
                  {label}
                  <span aria-hidden="true">→</span>
                </Link>
              ))}
            </nav>
          </section>
        ))}
      </div>
      <section className="system-runtime-note" role="note">
        <strong>
          {data?.environment === 'production' ? '生产运营空间' : '当前是隔离人工审阅环境'}
        </strong>
        <p>管理员访问已验证，工作台数据已读取。正式支付尚未开通，客户产品健康监测尚未接入。</p>
        <p>
          {data?.environment === 'production'
            ? '生产配置与数据库准入在服务端验证；操作按岗位授权并记录。'
            : '当前只连接本地隔离数据；审阅完成后仍需负责人确认正式配置与上线流程。'}
        </p>
      </section>
    </div>
  );
}

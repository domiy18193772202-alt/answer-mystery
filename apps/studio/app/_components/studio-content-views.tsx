'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { assetSourceMetadataSchema } from '@answer-mystery/schemas';
import { useStudioLive } from './studio-live-context';
import { EmptyState, FormField, PageHeader, StatusChip, StudioDialog } from './studio-ui';

const swallow = (promise: Promise<unknown>) => void promise.catch(() => undefined);

export function OverviewView() {
  const { data, command } = useStudioLive();
  if (!data) return null;
  const { dashboard, snapshot } = data;
  const canonical = snapshot.tests.find((test) => test.id === 'three-kingdoms-who-are-you');
  const cards = [
    ['世界', dashboard.worldCount],
    ['测试', dashboard.testCount],
    ['草稿测试', dashboard.draftTests],
    ['当前发布', dashboard.publishedTests],
    ['角色', dashboard.characterCount],
    ['题目', dashboard.questionCount],
    ['验证警告', dashboard.validationWarnings],
    [
      '最后发布',
      dashboard.latestPublication ? `V${dashboard.latestPublication.versionNumber}` : '—',
    ],
  ] as const;
  return (
    <div className="studio-page live-overview-page">
      <PageHeader
        eyebrow="WORKSPACE / LIVE DATABASE"
        title="Studio 总览"
        description="这里的数字全部从当前 PostgreSQL authoring 与 publication 表计算；空库显示 0，不使用演示收入、用户或测试量。"
        actions={
          canonical ? (
            <Link className="studio-button studio-button--primary" href="/tests/three-kingdoms">
              继续编辑三国测试
            </Link>
          ) : (
            <button
              className="studio-button studio-button--primary"
              onClick={() => swallow(command({ action: 'importThreeKingdoms' }))}
              type="button"
            >
              导入正式三国内容
            </button>
          )
        }
      />
      <section className="metric-grid" aria-label="真实 Studio 统计">
        {cards.map(([label, value]) => (
          <article className="metric-card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </section>
      {snapshot.tests.length === 0 ? (
        <EmptyState
          title="数据库里还没有测试"
          description="可以从零创建世界和测试，或用受控 Canonical Importer 导入 Gate 3A 锁定的三国内容。"
          action={
            <div className="empty-actions">
              <Link className="studio-button" href="/worlds">
                从零创建世界
              </Link>
              <button
                className="studio-button studio-button--primary"
                onClick={() => swallow(command({ action: 'importThreeKingdoms' }))}
                type="button"
              >
                导入 12 / 48 / 12 正式内容
              </button>
            </div>
          }
        />
      ) : (
        <section className="studio-panel live-current-work">
          <div className="panel-heading">
            <div>
              <div className="section-kicker">CURRENT AUTHORING</div>
              <h2>正在编辑</h2>
            </div>
            <span>{snapshot.tests.length} 个测试</span>
          </div>
          <div className="live-table" role="table" aria-label="当前测试">
            {snapshot.tests.map((test) => {
              const questionCount = snapshot.questions.filter(
                (question) => question.testId === test.id,
              ).length;
              const current = snapshot.currentPublications.some(
                (pointer) => pointer.testId === test.id,
              );
              return (
                <div className="live-table__row" key={test.id} role="row">
                  <div role="cell">
                    <strong>{test.name}</strong>
                    <small>{test.slug}</small>
                  </div>
                  <span role="cell">{questionCount} 题</span>
                  <StatusChip
                    tone={current ? 'success' : test.status === 'offline' ? 'warning' : 'neutral'}
                  >
                    {current ? '已发布' : test.status}
                  </StatusChip>
                  <Link className="text-link" href={`/tests/${test.slug}`}>
                    打开工作台
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

export function WorldsView() {
  const { data, command } = useStudioLive();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('山海经秘境');
  const [slug, setSlug] = useState('shanhai-mystery');
  if (!data) return null;
  const submit = () => {
    swallow(
      command({
        action: 'createWorld',
        value: {
          slug,
          name,
          shortDescription: '一个可继续创作的新世界。',
          longDescription: '从 Studio 的关系型内容工作台建立。',
          status: 'draft',
          themeKey: 'echo-threshold',
          coverAsset: null,
          heroAsset: null,
          sortOrder: data.snapshot.worlds.length,
        },
      }).then(() => setOpen(false)),
    );
  };
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="CONTENT / WORLDS"
        title="世界"
        description="世界是测试、角色与视觉主题的上层边界；被引用后不会 destructive cascade。"
        actions={
          <button
            className="studio-button studio-button--primary"
            onClick={() => setOpen(true)}
            type="button"
          >
            新建世界
          </button>
        }
      />
      {data.snapshot.worlds.length === 0 ? (
        <EmptyState
          title="还没有世界"
          description="创建第一个世界后，即可在其中建立测试与角色库。"
          action={
            <button
              className="studio-button studio-button--primary"
              onClick={() => setOpen(true)}
              type="button"
            >
              创建世界
            </button>
          }
        />
      ) : (
        <div className="entity-card-grid">
          {data.snapshot.worlds.map((world) => (
            <article className="entity-card" key={world.id}>
              <div>
                <span>WORLD · R{world.revision}</span>
                <StatusChip tone={world.status === 'active' ? 'success' : 'neutral'}>
                  {world.status}
                </StatusChip>
              </div>
              <h2>{world.name}</h2>
              <p>{world.shortDescription}</p>
              <dl>
                <div>
                  <dt>Slug</dt>
                  <dd>{world.slug}</dd>
                </div>
                <div>
                  <dt>测试</dt>
                  <dd>{data.snapshot.tests.filter((test) => test.worldId === world.id).length}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
      <StudioDialog
        open={open}
        onClose={() => setOpen(false)}
        title="新建世界"
        description="Slug 保存后仍可通过带 revision 的编辑更新。"
      >
        <div className="dialog-form">
          <FormField label="世界名称">
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </FormField>
          <FormField label="Slug" hint="小写字母、数字与连字符">
            <input value={slug} onChange={(event) => setSlug(event.target.value)} />
          </FormField>
          <div className="dialog-actions">
            <button className="studio-button" onClick={() => setOpen(false)} type="button">
              取消
            </button>
            <button className="studio-button studio-button--primary" onClick={submit} type="button">
              创建世界
            </button>
          </div>
        </div>
      </StudioDialog>
    </div>
  );
}

export function TestsView() {
  const { data, command } = useStudioLive();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [worldId, setWorldId] = useState('');
  const [name, setName] = useState('山海经角色测试');
  const [slug, setSlug] = useState('shanhai-roles');
  if (!data) return null;
  const actualWorld = worldId || data.snapshot.worlds[0]?.id || '';
  const tests = data.snapshot.tests.filter((test) =>
    `${test.name} ${test.slug}`.toLowerCase().includes(query.toLowerCase()),
  );
  const submit = () =>
    swallow(
      command({
        action: 'createTest',
        value: {
          worldId: actualWorld,
          slug,
          name,
          subtitle: '新测试草稿',
          description: '从 Studio 建立的关系型测试。',
          testType: 'mainline',
          estimatedMinutes: 4,
          coverAsset: null,
          heroAsset: null,
          locale: 'zh-CN',
          algorithmVersion: 'answer-mystery-weighted-rms-v1',
        },
      }).then(() => setOpen(false)),
    );
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="CONTENT / TESTS"
        title="测试"
        description="搜索、创建、复制并打开关系型测试草稿；发布版本独立保留。"
        actions={
          <button
            className="studio-button studio-button--primary"
            disabled={data.snapshot.worlds.length === 0}
            onClick={() => setOpen(true)}
            type="button"
          >
            新建测试
          </button>
        }
      />
      <div className="list-toolbar">
        <label>
          <span>搜索测试</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="名称或 slug"
          />
        </label>
        <span>
          {tests.length} / {data.snapshot.tests.length}
        </span>
      </div>
      {data.snapshot.worlds.length === 0 ? (
        <EmptyState
          title="先创建一个世界"
          description="测试必须属于一个已存在的世界。"
          action={
            <Link className="studio-button studio-button--primary" href="/worlds">
              前往世界
            </Link>
          }
        />
      ) : tests.length === 0 ? (
        <EmptyState title="没有匹配的测试" description="调整搜索条件或建立一个新的测试草稿。" />
      ) : (
        <div className="live-table" role="table" aria-label="测试列表">
          {tests.map((test) => (
            <div className="live-table__row live-table__row--wide" key={test.id} role="row">
              <div role="cell">
                <strong>{test.name}</strong>
                <small>
                  {test.slug} · R{test.revision}
                </small>
              </div>
              <span role="cell">{test.testType}</span>
              <span role="cell">
                {data.snapshot.questions.filter((question) => question.testId === test.id).length}{' '}
                题
              </span>
              <StatusChip
                tone={
                  data.snapshot.currentPublications.some((pointer) => pointer.testId === test.id)
                    ? 'success'
                    : 'neutral'
                }
              >
                {test.status}
              </StatusChip>
              <Link className="studio-button" href={`/tests/${test.slug}`}>
                编辑
              </Link>
            </div>
          ))}
        </div>
      )}
      <StudioDialog open={open} onClose={() => setOpen(false)} title="新建测试">
        <div className="dialog-form">
          <FormField label="所属世界">
            <select value={actualWorld} onChange={(event) => setWorldId(event.target.value)}>
              {data.snapshot.worlds.map((world) => (
                <option key={world.id} value={world.id}>
                  {world.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="测试名称">
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </FormField>
          <FormField label="Slug">
            <input value={slug} onChange={(event) => setSlug(event.target.value)} />
          </FormField>
          <div className="dialog-actions">
            <button className="studio-button" onClick={() => setOpen(false)} type="button">
              取消
            </button>
            <button className="studio-button studio-button--primary" onClick={submit} type="button">
              创建测试
            </button>
          </div>
        </div>
      </StudioDialog>
    </div>
  );
}

export function QuestionsView() {
  const { data } = useStudioLive();
  const [query, setQuery] = useState('');
  if (!data) return null;
  const rows = data.snapshot.questions.filter((question) =>
    `${question.prompt} ${question.stableKey}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="CONTENT / QUESTION LIBRARY"
        title="题库"
        description="题目按测试归属存储；当前真正可发布的题型为 single-choice。"
      />
      <div className="list-toolbar">
        <label>
          <span>搜索题目</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <span>{rows.length} 题</span>
      </div>
      <div className="live-table" role="table" aria-label="题库">
        {rows.map((question) => {
          const test = data.snapshot.tests.find((candidate) => candidate.id === question.testId);
          return (
            <div
              className="live-table__row live-table__row--questions"
              key={question.id}
              role="row"
            >
              <span role="cell">Q{question.sortOrder + 1}</span>
              <div role="cell">
                <strong>{question.prompt}</strong>
                <small>{question.stableKey}</small>
              </div>
              <span role="cell">{question.type}</span>
              <span role="cell">
                {data.snapshot.options.filter((option) => option.questionId === question.id).length}{' '}
                选项
              </span>
              <Link
                className="text-link"
                href={`/tests/${test?.slug ?? test?.id}?question=${question.id}`}
              >
                编辑
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AssetsView() {
  const { data, command } = useStudioLive();
  const [open, setOpen] = useState(false);
  const [stableKey, setStableKey] = useState('shanhai-cover');
  const [url, setUrl] = useState('/assets/gate-1b/world-three-kingdoms-threshold.png');
  const [alt, setAlt] = useState('');
  const [source, setSource] = useState(
    JSON.stringify(
      {
        sourceUrl: null,
        sourceReference: '',
        sourceOwner: '',
        assetName: '',
        usageScope: '',
        retrievedAt: new Date().toISOString(),
        versionOrDate: '',
        notes: '',
        assetMode: 'original-generated',
        reviewStatus: 'pending-human-review',
        commercialUseApproved: false,
      },
      null,
      2,
    ),
  );
  const [sourceError, setSourceError] = useState('');
  if (!data) return null;
  const submit = () => {
    let sourceMetadata;
    try {
      sourceMetadata = assetSourceMetadataSchema.parse(JSON.parse(source));
      setSourceError('');
    } catch (error) {
      setSourceError(error instanceof Error ? error.message : '来源登记无效');
      return;
    }
    swallow(
      command({
        action: 'createAsset',
        value: {
          stableKey,
          kind: 'image',
          url,
          alt,
          sourceMetadata,
          width: null,
          height: null,
          usage: sourceMetadata.usageScope.slice(0, 512),
        },
      }).then(() => setOpen(false)),
    );
  };
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="CONTENT / ASSETS"
        title="素材"
        description="本 Gate 仅管理安全的素材元数据；服务端不会抓取用户输入的远程 URL。"
        actions={
          <button
            className="studio-button studio-button--primary"
            onClick={() => setOpen(true)}
            type="button"
          >
            登记素材
          </button>
        }
      />
      <div className="asset-grid">
        {data.snapshot.assets.map((asset) => (
          <article className="asset-card" key={asset.id}>
            {asset.kind === 'image' && asset.url.startsWith('/assets/') ? (
              <Image
                alt={asset.alt}
                height={asset.height ?? 360}
                loading="lazy"
                src={
                  asset.url.startsWith('/assets/gate-7/')
                    ? `${data.clientOrigin}${asset.url}`
                    : asset.url
                }
                unoptimized
                width={asset.width ?? 640}
              />
            ) : (
              <div className="asset-card__file">{asset.kind.toUpperCase()}</div>
            )}
            <div>
              <span>{asset.stableKey}</span>
              <strong>{asset.alt || '无替代文本'}</strong>
              <small>{asset.url}</small>
              {asset.sourceMetadata ? (
                <details>
                  <summary>来源 / 用途 / 版本登记</summary>
                  <dl>
                    <dt>素材模式</dt>
                    <dd>{asset.sourceMetadata.assetMode}</dd>
                    <dt>权利人</dt>
                    <dd>{asset.sourceMetadata.sourceOwner}</dd>
                    <dt>来源页面</dt>
                    <dd>{asset.sourceMetadata.sourceReference}</dd>
                    <dt>源图 URL</dt>
                    <dd>{asset.sourceMetadata.sourceUrl ?? '独立生成，无外部图片 URL'}</dd>
                    <dt>版本 / 采集</dt>
                    <dd>
                      {asset.sourceMetadata.versionOrDate} / {asset.sourceMetadata.retrievedAt}
                    </dd>
                    <dt>允许用途</dt>
                    <dd>{asset.sourceMetadata.usageScope}</dd>
                    <dt>备注</dt>
                    <dd>{asset.sourceMetadata.notes}</dd>
                    <dt>商业使用确认</dt>
                    <dd>
                      {asset.sourceMetadata.commercialUseApproved
                        ? '已在登记中确认'
                        : '未确认；不得据此认定可商用'}
                    </dd>
                  </dl>
                  <button
                    type="button"
                    className="studio-button"
                    onClick={() => {
                      setStableKey(`${asset.stableKey}-v2`);
                      setUrl(asset.url);
                      setAlt(asset.alt);
                      setSource(JSON.stringify(asset.sourceMetadata, null, 2));
                      setOpen(true);
                    }}
                  >
                    以此为基础登记新版本
                  </button>
                </details>
              ) : (
                <small>历史素材：尚无 Gate 7 来源登记</small>
              )}
            </div>
          </article>
        ))}
      </div>
      <StudioDialog open={open} onClose={() => setOpen(false)} title="登记素材元数据">
        <div className="dialog-form">
          <FormField label="Stable key">
            <input value={stableKey} onChange={(event) => setStableKey(event.target.value)} />
          </FormField>
          <FormField label="安全 URL" hint="仅 /assets/、http、https；不会自动抓取">
            <input value={url} onChange={(event) => setUrl(event.target.value)} />
          </FormField>
          <FormField label="可访问的替代文本">
            <input value={alt} onChange={(event) => setAlt(event.target.value)} />
          </FormField>
          <FormField
            label="素材来源、用途与版本"
            hint="新版本追加登记，不覆盖已发布素材；商业确认不得自动勾选。"
          >
            <textarea
              aria-label="素材来源、用途与版本"
              rows={18}
              value={source}
              onChange={(event) => setSource(event.target.value)}
            />
          </FormField>
          {sourceError ? <p role="alert">{sourceError}</p> : null}
          <div className="dialog-actions">
            <button className="studio-button" onClick={() => setOpen(false)} type="button">
              取消
            </button>
            <button className="studio-button studio-button--primary" onClick={submit} type="button">
              登记
            </button>
          </div>
        </div>
      </StudioDialog>
    </div>
  );
}

export function DimensionsView() {
  const { data, command } = useStudioLive();
  const [open, setOpen] = useState(false);
  const test = data?.snapshot.tests[0];
  if (!data) return null;
  const add = () =>
    test &&
    swallow(
      command({
        action: 'createLocalDimension',
        testId: test.id,
        value: {
          stableKey: `local-${data.snapshot.localDimensions.length + 1}`,
          label: '新局部维度',
          lowLabel: '低',
          highLabel: '高',
          modelWeight: 1,
          sortOrder: data.snapshot.localDimensions.filter(
            (dimension) => dimension.testId === test.id,
          ).length,
        },
      }).then(() => setOpen(false)),
    );
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="ENGINE / DIMENSIONS"
        title="维度注册表"
        description="正式八维沿用 Gate 2 registry 并保持只读；局部维度属于单个测试，可由 Studio 创作。"
        actions={
          <button
            className="studio-button"
            disabled={!test}
            onClick={() => setOpen(true)}
            type="button"
          >
            添加局部维度
          </button>
        }
      />
      <section className="dimension-registry">
        <div className="panel-heading">
          <div>
            <div className="section-kicker">GLOBAL / READ ONLY</div>
            <h2>全局八维</h2>
          </div>
          <StatusChip tone="accent">锁定</StatusChip>
        </div>
        <div className="dimension-registry__grid">
          {data.snapshot.globalDimensions.map((dimension) => (
            <article key={dimension.id}>
              <span>{String(dimension.sortOrder + 1).padStart(2, '0')}</span>
              <strong>{dimension.label}</strong>
              <small>
                {dimension.lowLabel} ↔ {dimension.highLabel}
              </small>
              <code>{dimension.id}</code>
            </article>
          ))}
        </div>
      </section>
      <section className="studio-panel local-dimensions">
        <div className="panel-heading">
          <div>
            <div className="section-kicker">LOCAL / AUTHORABLE</div>
            <h2>测试局部维度</h2>
          </div>
          <span>{data.snapshot.localDimensions.length}</span>
        </div>
        {data.snapshot.localDimensions.map((dimension) => (
          <div className="local-dimension-row" key={dimension.id}>
            <strong>{dimension.label}</strong>
            <code>{dimension.stableKey}</code>
            <span>
              {dimension.lowLabel} ↔ {dimension.highLabel}
            </span>
            <output>{dimension.modelWeight}</output>
          </div>
        ))}
      </section>
      <StudioDialog
        open={open}
        onClose={() => setOpen(false)}
        title="添加局部维度"
        description="示例操作会向当前第一个测试新增一项局部维度。"
      >
        <div className="dialog-actions">
          <button className="studio-button" onClick={() => setOpen(false)} type="button">
            取消
          </button>
          <button className="studio-button studio-button--primary" onClick={add} type="button">
            确认添加
          </button>
        </div>
      </StudioDialog>
    </div>
  );
}

export function DataView() {
  const { data } = useStudioLive();
  if (!data) return null;
  const rows = Object.entries(data.dashboard);
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="DATA / COMPUTED ONLY"
        title="真实可计算统计"
        description="没有生产流量时不展示选择率、跳失率或收入；这些数据当前明确为空。"
      />
      <section className="metric-grid">
        {rows.map(([key, value]) => (
          <article className="metric-card" key={key}>
            <span>{key}</span>
            <strong>
              {typeof value === 'object' ? (value ? `V${value.versionNumber}` : '—') : value}
            </strong>
          </article>
        ))}
      </section>
      <div className="no-behavior-data">
        <span>BEHAVIOR DATA</span>
        <strong>暂无真实行为数据</strong>
        <p>选择率、跳失率、完成率与真实收入均未采集，也未生成模拟替代值。</p>
      </div>
    </div>
  );
}

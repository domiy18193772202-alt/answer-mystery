'use client';

import Link from 'next/link';
import Image from 'next/image';
import {
  hasPermission,
  isEditableStudioWorld,
  type WorldDraft,
} from '@answer-mystery/domain/studio-authoring';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { assetSourceMetadataSchema } from '@answer-mystery/schemas';
import { useStudioLive } from './studio-live-context';
import { EmptyState, FormField, PageHeader, StatusChip, StudioDialog } from './studio-ui';

const swallow = (promise: Promise<unknown>) => void promise.catch(() => undefined);

export function OverviewView() {
  const { data, command } = useStudioLive();
  if (!data) return null;
  const { dashboard, snapshot } = data;
  if (data.actor.role === 'support')
    return (
      <div className="studio-page live-overview-page">
        <PageHeader
          eyebrow="用户支持"
          title="用户支持工作台"
          description="查找用户并查看基础账号信息、允许的生命周期和使用权益。"
          actions={
            <Link className="studio-button studio-button--primary" href="/users">
              查找用户
            </Link>
          }
        />
        <p className="privacy-boundary" role="note">
          当前角色不可查看内容管理、测评、画像、余额、订单和系统治理；未展示不代表没有记录。
        </p>
        <section className="metric-grid" aria-label="用户支持统计">
          <article className="metric-card">
            <span>注册用户</span>
            <strong>{dashboard.registeredUsers ?? '—'}</strong>
          </article>
          <article className="metric-card">
            <span>游客</span>
            <strong>{dashboard.guestUsers ?? '—'}</strong>
          </article>
        </section>
      </div>
    );
  if (!hasPermission(data.actor, 'TEST', 'READ'))
    return (
      <div className="studio-page live-overview-page">
        <PageHeader
          eyebrow="商业运营"
          title="商品与订单工作台"
          description="查看商品、订单和运营数据。"
        />
        <Link className="studio-button" href="/commerce">
          查看商品与订单
        </Link>
        <Link className="studio-button" href="/data">
          查看运营数据
        </Link>
      </div>
    );
  const canEditContent = hasPermission(data.actor, 'TEST', 'UPDATE');
  const nextDraft = snapshot.tests.find((test) => test.status !== 'published') ?? snapshot.tests[0];
  const cards = [
    ['在线秘境', dashboard.publishedTests, '当前已发布并可探索'],
    ['草稿内容', dashboard.draftTests, '等待继续完善'],
    ['今日开始', dashboard.todayStarted ?? '—', '本地测试开始次数'],
    ['今日完成', dashboard.todayCompleted ?? '—', '本地测试完成次数'],
    ['今日保存档案', dashboard.todaySaved ?? '—', '游客记录归档到账户'],
    ['注册用户', dashboard.registeredUsers ?? '—', '当前本地测试账户'],
    ['今日回访', dashboard.returningUsers ?? '—', '今天再次回来的用户'],
    ['订单', dashboard.orderCount ?? '—', '当前本地演练订单'],
  ] as const;
  return (
    <div className="studio-page live-overview-page">
      <PageHeader
        eyebrow="运营总览"
        title="今天先处理什么"
        description="内容、用户和转化数字来自当前本地复审数据。没有数据就显示 0，也不会拿虚构指标填充。"
        actions={
          nextDraft ? (
            <Link
              className="studio-button studio-button--primary"
              href={`/content/${nextDraft.slug}/basics`}
            >
              {canEditContent ? '继续编辑' : '查看内容'}
              {nextDraft.name}
            </Link>
          ) : canEditContent ? (
            <button
              className="studio-button studio-button--primary"
              onClick={() => swallow(command({ action: 'importThreeKingdoms' }))}
              type="button"
            >
              导入正式三国内容
            </button>
          ) : null
        }
      />
      <section className="metric-grid overview-business-metrics" aria-label="当前本地运营统计">
        {cards.map(([label, value, note]) => (
          <article className="metric-card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{note}</small>
          </article>
        ))}
      </section>
      {snapshot.tests.length === 0 ? (
        <EmptyState
          title="当前还没有测试内容"
          description="可以创建第一份秘境内容，或从系统设置导入经过检查的内容。导入后仍需人工确认，不会自动上线。"
          action={
            <div className="empty-actions">
              {canEditContent ? (
                <Link className="studio-button" href="/content-packs">
                  查看创建与导入工具
                </Link>
              ) : null}
              {canEditContent ? (
                <button
                  className="studio-button studio-button--primary"
                  onClick={() => swallow(command({ action: 'importThreeKingdoms' }))}
                  type="button"
                >
                  导入已有三国内容
                </button>
              ) : null}
            </div>
          }
        />
      ) : (
        <section className="overview-action-grid" aria-label="运营快捷行动">
          <article className="studio-panel overview-action-card overview-action-card--attention">
            <span className="section-kicker">发布准备</span>
            <h2>
              {dashboard.validationBlockers
                ? `${dashboard.validationBlockers} 项内容必须处理`
                : '没有阻止发布的问题'}
            </h2>
            <p>
              {dashboard.validationWarnings
                ? `另有 ${dashboard.validationWarnings} 项建议检查。`
                : '当前发布检查没有额外警告。'}
            </p>
            <Link
              className="text-link"
              href={nextDraft ? `/content/${nextDraft.slug}/publish` : '/content'}
            >
              查看发布准备
            </Link>
          </article>
          <article className="studio-panel overview-action-card">
            <span className="section-kicker">最近发布</span>
            <h2>
              {dashboard.latestPublication
                ? `版本 V${dashboard.latestPublication.versionNumber}`
                : '还没有发布记录'}
            </h2>
            <p>
              {dashboard.latestPublication
                ? `发布于 ${new Date(dashboard.latestPublication.publishedAt).toLocaleString('zh-CN')}`
                : '内容完成并通过检查后，发布记录会出现在这里。'}
            </p>
            <Link className="text-link" href="/publications">
              查看发布记录
            </Link>
          </article>
          {hasPermission(data.actor, 'USER', 'READ', 'SUPPORT') && (
            <article className="studio-panel overview-action-card">
              <span className="section-kicker">最近用户</span>
              <h2>
                {dashboard.registeredUsers === 0
                  ? '暂时还没有注册用户'
                  : `${dashboard.registeredUsers ?? '—'} 位注册用户`}
              </h2>
              <p>
                {dashboard.guestUsers
                  ? `另有 ${dashboard.guestUsers} 位游客尚未注册。`
                  : '游客和注册用户会按真实身份状态区分。'}
              </p>
              <Link className="text-link" href="/users">
                查看用户中心
              </Link>
            </article>
          )}
          {hasPermission(data.actor, 'GROWTH', 'READ') && (
            <article className="studio-panel overview-action-card">
              <span className="section-kicker">今日数据</span>
              <h2>
                {dashboard.todayCompleted
                  ? `${dashboard.todayCompleted} 次探索完成`
                  : '今天还没有完成记录'}
              </h2>
              <p>查看开始、完成、保存、回访和热门秘境的真实趋势。</p>
              <Link className="text-link" href="/data">
                查看数据
              </Link>
            </article>
          )}
        </section>
      )}
    </div>
  );
}

export function WorldsView() {
  const { data, command } = useStudioLive();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('山海经秘境');
  const [slug, setSlug] = useState('shanhai-mystery');
  if (!data) return null;
  const canCreate = hasPermission(data.actor, 'WORLD', 'CREATE');
  const selectedWorld = data.snapshot.worlds.find((world) => world.id === search.get('world'));
  const submit = () => {
    swallow(
      command({
        action: 'createWorld',
        value: {
          slug,
          name,
          shortDescription: '一个可继续创作的新世界。',
          longDescription: '从运营后台建立。',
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
        description="每个世界集中管理自己的测试、人物和视觉主题。已经使用的世界会保留相关内容，不会被误删。"
        actions={
          canCreate ? (
            <button
              className="studio-button studio-button--primary"
              onClick={() => setOpen(true)}
              type="button"
            >
              新建世界
            </button>
          ) : null
        }
      />
      {search.get('world') && !selectedWorld ? (
        <p role="alert">找不到指定世界，请返回世界列表。</p>
      ) : null}
      {selectedWorld ? (
        <WorldBasicsEditor
          key={`${selectedWorld.id}-${selectedWorld.revision}`}
          world={selectedWorld}
        />
      ) : null}
      {data.snapshot.worlds.length === 0 ? (
        <EmptyState
          title="还没有世界"
          description="创建第一个世界后，即可在其中建立测试与角色库。"
          action={
            canCreate ? (
              <button
                className="studio-button studio-button--primary"
                onClick={() => setOpen(true)}
                type="button"
              >
                创建世界
              </button>
            ) : undefined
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
              <Link
                className="studio-button"
                href={`/worlds?world=${encodeURIComponent(world.id)}`}
              >
                {hasPermission(data.actor, 'WORLD', 'UPDATE') && isEditableStudioWorld(world)
                  ? '编辑基础信息'
                  : '查看基础信息'}
              </Link>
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
      {canCreate ? (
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
              <button
                className="studio-button studio-button--primary"
                onClick={submit}
                type="button"
              >
                创建世界
              </button>
            </div>
          </div>
        </StudioDialog>
      ) : null}
    </div>
  );
}

export function WorldBasicsEditor({ world }: { readonly world: WorldDraft }) {
  const { data, command, status } = useStudioLive();
  const [name, setName] = useState(world.name);
  const [shortDescription, setShortDescription] = useState(world.shortDescription);
  const [longDescription, setLongDescription] = useState(world.longDescription);
  const [themeKey, setThemeKey] = useState(world.themeKey);
  const [coverAsset, setCoverAsset] = useState(world.coverAsset ?? '');
  const [heroAsset, setHeroAsset] = useState(world.heroAsset ?? '');
  const canEdit =
    !!data && hasPermission(data.actor, 'WORLD', 'UPDATE') && isEditableStudioWorld(world);
  if (!canEdit)
    return (
      <section className="studio-panel">
        <h2>{world.name} · 基础信息</h2>
        <p>
          {isEditableStudioWorld(world)
            ? '当前角色只能查看世界信息。'
            : '此世界为冻结内容或非草稿，仅可查看。'}
        </p>
        <dl>
          <dt>简介</dt>
          <dd>{world.shortDescription}</dd>
          <dt>详细简介</dt>
          <dd>{world.longDescription}</dd>
          <dt>主题</dt>
          <dd>{world.themeKey}</dd>
          <dt>封面素材</dt>
          <dd>{world.coverAsset ?? '未设置'}</dd>
          <dt>主视觉素材</dt>
          <dd>{world.heroAsset ?? '未设置'}</dd>
        </dl>
      </section>
    );
  const save = () =>
    swallow(
      command({
        action: 'updateWorld',
        id: world.id,
        expectedRevision: world.revision,
        value: {
          slug: world.slug,
          name,
          shortDescription,
          longDescription,
          status: 'draft',
          themeKey,
          coverAsset: coverAsset || null,
          heroAsset: heroAsset || null,
          sortOrder: world.sortOrder,
        },
      }),
    );
  const assetSelect = (value: string, setValue: (value: string) => void) => (
    <select value={value} onChange={(event) => setValue(event.target.value)}>
      <option value="">未设置</option>
      {value && !data.snapshot.assets.some((asset) => asset.id === value) ? (
        <option value={value}>{value}</option>
      ) : null}
      {data.snapshot.assets.map((asset) => (
        <option key={asset.id} value={asset.id}>
          {asset.alt || asset.stableKey}
        </option>
      ))}
    </select>
  );
  return (
    <section className="studio-panel">
      <h2>{world.name} · 草稿基础信息</h2>
      <p>草稿修订 R{world.revision}。保存使用现有世界更新命令，不改变状态、Slug 或排序。</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <FormField label="世界名称">
          <input required value={name} onChange={(event) => setName(event.target.value)} />
        </FormField>
        <FormField label="简介">
          <textarea
            value={shortDescription}
            onChange={(event) => setShortDescription(event.target.value)}
          />
        </FormField>
        <FormField label="详细简介">
          <textarea
            value={longDescription}
            onChange={(event) => setLongDescription(event.target.value)}
          />
        </FormField>
        <FormField label="主题">
          <input required value={themeKey} onChange={(event) => setThemeKey(event.target.value)} />
        </FormField>
        <FormField label="封面素材引用">{assetSelect(coverAsset, setCoverAsset)}</FormField>
        <FormField label="主视觉素材引用">{assetSelect(heroAsset, setHeroAsset)}</FormField>
        <button
          className="studio-button studio-button--primary"
          disabled={status.state === 'saving'}
          type="submit"
        >
          保存世界基础信息
        </button>
        {status.state === 'error' || status.state === 'conflict' ? (
          <p role="alert">{status.message}</p>
        ) : null}
      </form>
    </section>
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
  const canCreate = hasPermission(data.actor, 'TEST', 'CREATE');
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
          description: '从运营后台建立的测试。',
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
        description="搜索、创建和复制测试内容；已经发布的版本会单独保留。"
        actions={
          canCreate ? (
            <button
              className="studio-button studio-button--primary"
              disabled={data.snapshot.worlds.length === 0}
              onClick={() => setOpen(true)}
              type="button"
            >
              新建测试
            </button>
          ) : null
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
                {hasPermission(data.actor, 'TEST', 'UPDATE') ? '编辑' : '查看'}
              </Link>
            </div>
          ))}
        </div>
      )}
      {canCreate && (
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
              <button
                className="studio-button studio-button--primary"
                onClick={submit}
                type="button"
              >
                创建测试
              </button>
            </div>
          </div>
        </StudioDialog>
      )}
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
  const search = useSearchParams();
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
        eyebrow="内容 / 素材"
        title="素材"
        description="这里管理素材信息；系统不会自动抓取用户输入的远程链接。"
        actions={
          hasPermission(data.actor, 'TEST', 'CREATE') ? (
            <button
              className="studio-button studio-button--primary"
              onClick={() => setOpen(true)}
              type="button"
            >
              登记素材
            </button>
          ) : null
        }
      />
      {search.get('asset') &&
      !data.snapshot.assets.some((asset) => asset.id === search.get('asset')) ? (
        <p role="alert">找不到指定素材，请查看素材列表。</p>
      ) : null}
      <div className="asset-grid">
        {data.snapshot.assets.map((asset) => (
          <article className="asset-card" key={asset.id} id={`asset-${asset.id}`}>
            {search.get('asset') === asset.id ? (
              <p role="status">当前定位素材：{asset.stableKey}</p>
            ) : null}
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
                  {hasPermission(data.actor, 'TEST', 'CREATE') ? (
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
                  ) : null}
                </details>
              ) : (
                <small>历史素材：尚无来源登记</small>
              )}
            </div>
          </article>
        ))}
      </div>
      {hasPermission(data.actor, 'TEST', 'CREATE') ? (
        <StudioDialog open={open} onClose={() => setOpen(false)} title="登记素材元数据">
          <div className="dialog-form">
            <FormField label="素材标识">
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
              <button
                className="studio-button studio-button--primary"
                onClick={submit}
                type="button"
              >
                登记
              </button>
            </div>
          </div>
        </StudioDialog>
      ) : null}
    </div>
  );
}

export function DimensionsView() {
  const { data, command } = useStudioLive();
  const [open, setOpen] = useState(false);
  const test = data?.snapshot.tests[0];
  if (!data) return null;
  const canCreate = hasPermission(data.actor, 'MODEL', 'CREATE');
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
        eyebrow="内容 / 人物倾向"
        title="人物倾向设置"
        description="八项通用倾向保持只读；每个测试还可以补充自己的专属倾向。"
        actions={
          canCreate ? (
            <button
              className="studio-button"
              disabled={!test}
              onClick={() => setOpen(true)}
              type="button"
            >
              添加局部维度
            </button>
          ) : null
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
      {canCreate && (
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
      )}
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

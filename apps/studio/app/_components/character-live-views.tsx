'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { hasPermission } from '@answer-mystery/domain/studio-authoring';
import { useState, type CSSProperties } from 'react';
import type { CharacterDraft, ResultTemplateDraft } from '@answer-mystery/domain/studio-authoring';
import { useStudioLive } from './studio-live-context';
import { CharacterProfileEditor } from './world-experience-fields';
import {
  DimensionSlider,
  EmptyState,
  FormField,
  PageHeader,
  StatusChip,
  StudioDialog,
} from './studio-ui';

const swallow = (promise: Promise<unknown>) => void promise.catch(() => undefined);

export function CharactersView({ selectedId }: { readonly selectedId?: string }) {
  const { data, command, status } = useStudioLive();
  const search = useSearchParams();
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('新角色');
  const [testId, setTestId] = useState('');
  if (!data) return null;
  const routeCharacter = data.snapshot.characters.find(
    (character) => character.id === selectedId || character.stableKey === selectedId,
  );
  const routeTestId = data.snapshot.testCharacters.find(
    (link) => link.characterId === routeCharacter?.id,
  )?.testId;
  const test =
    data.snapshot.tests.find((candidate) => candidate.id === testId) ??
    data.snapshot.tests.find(
      (candidate) =>
        candidate.id === search.get('test') &&
        data.snapshot.testCharacters.some(
          (link) => link.testId === candidate.id && link.characterId === routeCharacter?.id,
        ),
    ) ??
    data.snapshot.tests.find((candidate) => candidate.id === routeTestId) ??
    data.snapshot.tests[0];
  const world = data.snapshot.worlds.find((candidate) => candidate.id === test?.worldId);
  const linkedCharacterIds = new Set(
    data.snapshot.testCharacters
      .filter((link) => link.testId === test?.id)
      .map((link) => link.characterId),
  );
  const filtered = data.snapshot.characters.filter(
    (character) =>
      linkedCharacterIds.has(character.id) &&
      `${character.name} ${character.stableKey} ${character.keywords.join(' ')}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const selected =
    filtered.find(
      (character) => character.id === selectedId || character.stableKey === selectedId,
    ) ?? filtered[0];
  if (selectedId && !routeCharacter)
    return <EmptyState title="找不到指定角色" description="请返回角色库选择当前测试的角色。" />;
  if (!hasPermission(data.actor, 'CHARACTER', 'UPDATE'))
    return (
      <div className="studio-page">
        <PageHeader
          eyebrow="内容 / 只读"
          title="角色库"
          description="当前角色只能查看角色，不能编辑。"
        />
        {filtered.map((character) => (
          <section className="studio-panel" key={character.id}>
            <h2>{character.name}</h2>
            <p>{character.summary}</p>
            <p>{character.freeExplanation}</p>
            <p>{character.keywords.join(' / ')}</p>
          </section>
        ))}
      </div>
    );
  const create = () => {
    if (!test || !world) return;
    swallow(
      command({
        action: 'createCharacter',
        testId: test.id,
        value: {
          worldId: world.id,
          stableKey: `character-${data.snapshot.characters.length + 1}`,
          name,
          shortTitle: '待完善角色',
          summary: '请补充角色摘要。',
          keywords: ['待完善'],
          freeExplanation: '',
          portraitAsset: world.coverAsset,
          shareAsset: world.coverAsset,
          status: 'draft',
        },
      }).then(() => setCreateOpen(false)),
    );
  };
  return (
    <div className="studio-page character-library-page">
      <PageHeader
        eyebrow="内容 / 人物库"
        title="角色库"
        description="集中维护人物介绍、匹配倾向、结果文案和素材。保存前会检查是否有他人同时修改。"
        actions={
          <>
            <label className="header-select">
              <span>编辑测试</span>
              <select
                aria-label="编辑测试"
                value={test?.id ?? ''}
                onChange={(event) => setTestId(event.target.value)}
              >
                {data.snapshot.tests.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </label>
            <Link className="studio-button" href="/matrix">
              打开角色矩阵
            </Link>
            <button
              className="studio-button studio-button--primary"
              disabled={!test || !world}
              onClick={() => setCreateOpen(true)}
              type="button"
            >
              新建角色
            </button>
          </>
        }
      />
      {filtered.length === 0 ? (
        <EmptyState
          title="这个测试还没有角色"
          description="新建至少两个人物，再补全人物倾向和结果文案。"
        />
      ) : (
        <section className="character-workbench live-character-workbench">
          <aside className="identity-inspector">
            <div className="workbench-panel-heading">
              <div>
                <span>CHARACTERS</span>
                <h2>角色</h2>
              </div>
              <small>{filtered.length}</small>
            </div>
            <label className="compact-search">
              <span>搜索</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <div className="character-list">
              {filtered.map((character) => (
                <Link
                  className={selected?.id === character.id ? 'is-selected' : ''}
                  href={`/characters/${character.stableKey}`}
                  key={character.id}
                >
                  <span>{character.name.slice(0, 1)}</span>
                  <div>
                    <strong>{character.name}</strong>
                    <small>{character.shortTitle || character.stableKey}</small>
                  </div>
                  <StatusChip tone={character.status === 'active' ? 'success' : 'neutral'}>
                    {character.status}
                  </StatusChip>
                </Link>
              ))}
            </div>
          </aside>
          {selected ? (
            <CharacterEditor
              key={`${selected.id}:${test?.id}:${search.get('tab')}`}
              character={selected}
              testId={test?.id ?? ''}
            />
          ) : null}
        </section>
      )}
      <div className="save-floating" aria-live="polite" data-state={status.state}>
        <strong>{status.state}</strong>
        <span>{status.message}</span>
      </div>
      <StudioDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新建角色"
        description="人物会关联到所选测试；人物倾向和结果文案需随后补全。"
      >
        <div className="dialog-form">
          <FormField label="关联测试">
            <select value={test?.id ?? ''} onChange={(event) => setTestId(event.target.value)}>
              {data.snapshot.tests.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="角色名称">
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </FormField>
          <div className="dialog-actions">
            <button className="studio-button" onClick={() => setCreateOpen(false)} type="button">
              取消
            </button>
            <button className="studio-button studio-button--primary" onClick={create} type="button">
              创建角色
            </button>
          </div>
        </div>
      </StudioDialog>
    </div>
  );
}

function CharacterEditor({
  character,
  testId,
}: {
  readonly character: CharacterDraft;
  readonly testId: string;
}) {
  const { data } = useStudioLive();
  const search = useSearchParams();
  const initialTab = search.get('tab');
  const [tab, setTab] = useState<'identity' | 'vector' | 'result'>(
    initialTab === 'identity' || initialTab === 'result' ? initialTab : 'vector',
  );
  if (!data) return null;
  const global = data.snapshot.globalDimensions;
  const local = data.snapshot.localDimensions.filter((dimension) => dimension.testId === testId);
  const globalValues = Object.fromEntries(
    global.map((dimension) => [
      dimension.id,
      data.snapshot.characterVectors.find(
        (vector) => vector.characterId === character.id && vector.dimensionId === dimension.id,
      )?.value ?? 50,
    ]),
  );
  const localValues = Object.fromEntries(
    local.map((dimension) => [
      dimension.stableKey,
      data.snapshot.localCharacterVectors.find(
        (vector) =>
          vector.characterId === character.id &&
          vector.dimensionId === dimension.id &&
          vector.testId === testId,
      )?.value ?? 50,
    ]),
  );
  const template =
    data.snapshot.resultTemplates.find(
      (candidate) => candidate.characterId === character.id && candidate.locale === 'zh-CN',
    ) ?? null;
  return (
    <>
      <div className="vector-editor character-live-editor">
        <div className="character-editor-header">
          <div>
            <span>CHARACTER / R{character.revision}</span>
            <h2>{character.name}</h2>
            <p>{character.summary}</p>
          </div>
          <div className="editor-tabs" role="tablist" aria-label="角色编辑区">
            <button
              className={tab === 'identity' ? 'is-selected' : ''}
              onClick={() => setTab('identity')}
              role="tab"
              type="button"
            >
              身份
            </button>
            <button
              className={tab === 'vector' ? 'is-selected' : ''}
              onClick={() => setTab('vector')}
              role="tab"
              type="button"
            >
              匹配倾向
            </button>
            <button
              className={tab === 'result' ? 'is-selected' : ''}
              onClick={() => setTab('result')}
              role="tab"
              type="button"
            >
              结果
            </button>
          </div>
        </div>
        {tab === 'identity' ? (
          <CharacterIdentityFields
            character={character}
            key={`identity-${character.id}-${character.revision}`}
          />
        ) : tab === 'result' ? (
          <CharacterResultFields
            character={character}
            key={`result-${character.id}-${character.revision}-${template?.revision ?? 0}`}
            template={template}
          />
        ) : (
          <CharacterVectorFields
            character={character}
            key={`vector-${character.id}-${character.revision}`}
            testId={testId}
            global={global}
            local={local}
            initialGlobal={globalValues}
            initialLocal={localValues}
          />
        )}
      </div>
      <aside className="model-inspection-panel">
        <div className="workbench-panel-heading">
          <div>
            <span>人物资料</span>
            <h2>人物资料概览</h2>
          </div>
        </div>
        <dl className="model-prototype-summary">
          <div>
            <dt>修订</dt>
            <dd>草稿</dd>
            <strong>R{character.revision}</strong>
          </div>
          <div>
            <dt>全局维度</dt>
            <dd>完整度</dd>
            <strong>{Object.keys(globalValues).length}/8</strong>
          </div>
          <div>
            <dt>局部维度</dt>
            <dd>测试专属</dd>
            <strong>{Object.keys(localValues).length}</strong>
          </div>
        </dl>
        <div className="vector-emphasis">
          <span>最高维度</span>
          <ol>
            {Object.entries(globalValues)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 3)
              .map(([id, value]) => (
                <li key={id}>
                  <div>
                    <strong>{global.find((dimension) => dimension.id === id)?.label}</strong>
                    <small>{value}</small>
                  </div>
                </li>
              ))}
          </ol>
        </div>
        <p className="commercial-boundary">人物倾向仅用于本地结果模拟和发布检查。</p>
      </aside>
    </>
  );
}

function CharacterIdentityFields({ character }: { readonly character: CharacterDraft }) {
  const { command } = useStudioLive();
  const [name, setName] = useState(character.name);
  const [shortTitle, setShortTitle] = useState(character.shortTitle);
  const [summary, setSummary] = useState(character.summary);
  const [keywords, setKeywords] = useState(character.keywords.join('、'));
  const [freeExplanation, setFreeExplanation] = useState(character.freeExplanation);
  const save = () =>
    swallow(
      command({
        action: 'updateCharacter',
        id: character.id,
        expectedRevision: character.revision,
        value: {
          stableKey: character.stableKey,
          name,
          shortTitle,
          summary,
          keywords: keywords
            .split(/[、,]/)
            .map((value) => value.trim())
            .filter(Boolean),
          freeExplanation,
          portraitAsset: character.portraitAsset,
          shareAsset: character.shareAsset,
          status: character.status,
        },
      }),
    );
  return (
    <div className="character-form-grid">
      <FormField label="角色名称">
        <input value={name} onChange={(event) => setName(event.target.value)} />
      </FormField>
      <FormField label="短标题">
        <input value={shortTitle} onChange={(event) => setShortTitle(event.target.value)} />
      </FormField>
      <FormField label="关键词" hint="使用顿号或逗号分隔">
        <input value={keywords} onChange={(event) => setKeywords(event.target.value)} />
      </FormField>
      <FormField label="摘要">
        <textarea rows={4} value={summary} onChange={(event) => setSummary(event.target.value)} />
      </FormField>
      <FormField label="免费解释">
        <textarea
          rows={7}
          value={freeExplanation}
          onChange={(event) => setFreeExplanation(event.target.value)}
        />
      </FormField>
      <button className="studio-button studio-button--primary" onClick={save} type="button">
        保存角色身份
      </button>
      <CharacterProfileEditor key={`${character.id}-${character.revision}`} character={character} />
    </div>
  );
}

function CharacterVectorFields({
  character,
  testId,
  global,
  local,
  initialGlobal,
  initialLocal,
}: {
  readonly character: CharacterDraft;
  readonly testId: string;
  readonly global: readonly {
    readonly id: string;
    readonly label: string;
    readonly lowLabel: string;
    readonly highLabel: string;
  }[];
  readonly local: readonly {
    readonly id: string;
    readonly stableKey: string;
    readonly label: string;
    readonly lowLabel: string;
    readonly highLabel: string;
  }[];
  readonly initialGlobal: Record<string, number>;
  readonly initialLocal: Record<string, number>;
}) {
  const { command } = useStudioLive();
  const [values, setValues] = useState<Record<string, number>>({
    ...initialGlobal,
    ...initialLocal,
  });
  const change = (id: string, value: number) =>
    setValues((current) => ({ ...current, [id]: Math.max(0, Math.min(100, value)) }));
  const save = () =>
    swallow(
      command({
        action: 'replaceCharacterVectors',
        characterId: character.id,
        testId,
        expectedRevision: character.revision,
        globalVectors: global.map((dimension) => ({
          dimensionId: dimension.id,
          value: values[dimension.id],
        })),
        localVectors: local.map((dimension) => ({
          dimensionId: dimension.stableKey,
          value: values[dimension.stableKey],
        })),
      }),
    );
  return (
    <div className="live-vector-grid">
      <div className="vector-section-heading">
        <span>GLOBAL 8D / READ-ONLY REGISTRY</span>
        <strong>滑块与数值双向同步</strong>
      </div>
      {global.map((dimension) => (
        <div className="vector-paired-control" key={dimension.id}>
          <DimensionSlider
            label={dimension.label}
            description={`${dimension.lowLabel} ↔ ${dimension.highLabel}`}
            value={values[dimension.id]}
            onChange={(value) => change(dimension.id, value)}
          />
          <input
            aria-label={`${dimension.label} 数值`}
            max={100}
            min={0}
            onChange={(event) => change(dimension.id, Number(event.target.value))}
            type="number"
            value={values[dimension.id]}
          />
        </div>
      ))}
      {local.length > 0 ? (
        <>
          <div className="vector-section-heading">
            <span>LOCAL DIMENSIONS</span>
            <strong>{local.length}</strong>
          </div>
          {local.map((dimension) => (
            <div className="vector-paired-control" key={dimension.id}>
              <DimensionSlider
                label={dimension.label}
                description={`${dimension.lowLabel} ↔ ${dimension.highLabel}`}
                value={values[dimension.stableKey]}
                onChange={(value) => change(dimension.stableKey, value)}
              />
              <input
                aria-label={`${dimension.label} 数值`}
                max={100}
                min={0}
                onChange={(event) => change(dimension.stableKey, Number(event.target.value))}
                type="number"
                value={values[dimension.stableKey]}
              />
            </div>
          ))}
        </>
      ) : null}
      <button
        className="studio-button studio-button--primary vector-save"
        onClick={save}
        type="button"
      >
        保存人物倾向
      </button>
    </div>
  );
}

function CharacterResultFields({
  character,
  template,
}: {
  readonly character: CharacterDraft;
  readonly template: ResultTemplateDraft | null;
}) {
  const { command } = useStudioLive();
  const [headline, setHeadline] = useState(template?.headline ?? `你更接近${character.name}`);
  const [tagline, setTagline] = useState(template?.tagline ?? '');
  const [keywords, setKeywords] = useState(
    template?.keywords.join('、') ?? character.keywords.join('、'),
  );
  const [reasons, setReasons] = useState(template?.whyLines.join('\n') ?? '依据当前选择生成。');
  const [summary, setSummary] = useState(template?.freeSummary ?? character.summary);
  const [deep, setDeep] = useState(template?.deepReportPreview ?? '');
  const [share, setShare] = useState(template?.shareLine ?? `我的结果更接近${character.name}。`);
  const save = () =>
    swallow(
      command({
        action: 'upsertResultTemplate',
        characterId: character.id,
        locale: 'zh-CN',
        expectedRevision: template?.revision ?? 0,
        value: {
          headline,
          tagline,
          keywords: keywords
            .split(/[、,]/)
            .map((value) => value.trim())
            .filter(Boolean),
          whyLines: reasons
            .split('\n')
            .map((value) => value.trim())
            .filter(Boolean),
          freeSummary: summary,
          deepReportPreview: deep,
          shareLine: share,
        },
      }),
    );
  return (
    <div className="character-form-grid">
      <FormField label="Headline">
        <input value={headline} onChange={(event) => setHeadline(event.target.value)} />
      </FormField>
      <FormField label="Tagline">
        <textarea rows={3} value={tagline} onChange={(event) => setTagline(event.target.value)} />
      </FormField>
      <FormField label="Keywords">
        <input value={keywords} onChange={(event) => setKeywords(event.target.value)} />
      </FormField>
      <FormField label="Why lines" hint="每行一条">
        <textarea rows={5} value={reasons} onChange={(event) => setReasons(event.target.value)} />
      </FormField>
      <FormField label="Free summary">
        <textarea rows={4} value={summary} onChange={(event) => setSummary(event.target.value)} />
      </FormField>
      <FormField label="Deep report preview">
        <textarea rows={6} value={deep} onChange={(event) => setDeep(event.target.value)} />
      </FormField>
      <FormField label="Share line">
        <input value={share} onChange={(event) => setShare(event.target.value)} />
      </FormField>
      <button className="studio-button studio-button--primary" onClick={save} type="button">
        保存结果模板
      </button>
    </div>
  );
}

export function CharacterMatrixView() {
  const { data } = useStudioLive();
  if (!data) return null;
  const dimensions = data.snapshot.globalDimensions;
  const vector = (characterId: string, dimensionId: string) =>
    data.snapshot.characterVectors.find(
      (entry) => entry.characterId === characterId && entry.dimensionId === dimensionId,
    )?.value ?? 0;
  const pairs = [] as { a: string; b: string; distance: number }[];
  for (let a = 0; a < data.snapshot.characters.length; a += 1)
    for (let b = a + 1; b < data.snapshot.characters.length; b += 1) {
      const left = data.snapshot.characters[a];
      const right = data.snapshot.characters[b];
      const distance = Math.sqrt(
        dimensions.reduce(
          (sum, dimension) =>
            sum + (vector(left.id, dimension.id) - vector(right.id, dimension.id)) ** 2,
          0,
        ) / Math.max(1, dimensions.length),
      );
      pairs.push({ a: left.name, b: right.name, distance });
    }
  const closest = pairs.sort((a, b) => a.distance - b.distance).slice(0, 5);
  return (
    <div className="studio-page matrix-page">
      <PageHeader
        eyebrow="内容 / 人物倾向"
        title="人物倾向总览"
        description="集中查看人物倾向设置、极端值和相近人物；最终结果仍由已确认的匹配规则计算。"
      />
      <div className="matrix-layout">
        <div className="matrix-scroll">
          <table className="character-matrix">
            <caption>当前草稿的八项通用倾向</caption>
            <thead>
              <tr>
                <th scope="col">角色</th>
                {dimensions.map((dimension) => (
                  <th scope="col" key={dimension.id}>
                    {dimension.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.snapshot.characters.map((character) => (
                <tr key={character.id}>
                  <th scope="row">
                    <Link href={`/characters/${character.stableKey}`}>{character.name}</Link>
                  </th>
                  {dimensions.map((dimension) => {
                    const value = vector(character.id, dimension.id);
                    return (
                      <td
                        className={value >= 80 || value <= 20 ? 'is-extreme' : ''}
                        key={dimension.id}
                      >
                        <span style={{ '--cell-intensity': `${value}%` } as CSSProperties}>
                          {value}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <aside className="studio-panel similarity-panel">
          <div className="panel-heading">
            <div>
              <div className="section-kicker">相近人物</div>
              <h2>最相近的人物</h2>
            </div>
          </div>
          <ol>
            {closest.map((pair) => (
              <li key={`${pair.a}-${pair.b}`}>
                <div>
                  <strong>
                    {pair.a} / {pair.b}
                  </strong>
                  <small>倾向差异</small>
                </div>
                <output>{pair.distance.toFixed(2)}</output>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}

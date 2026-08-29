'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SimulationResult } from '@answer-mystery/personality-engine';
import type { StudioSimulationResult } from '@answer-mystery/application';
import type { AuditLogRecord } from '@answer-mystery/domain/studio-authoring';
import { useStudioLive } from './studio-live-context';
import { EmptyState, FormField, PageHeader, StatusChip, StudioDialog } from './studio-ui';

const swallow = (promise: Promise<unknown>) => void promise.catch(() => undefined);

function isSimulation(value: unknown): value is StudioSimulationResult {
  return (
    typeof value === 'object' && value !== null && 'distribution' in value && 'sampleCount' in value
  );
}

export function SimulatorView() {
  const { data, command, lastResult, status } = useStudioLive();
  const [testId, setTestId] = useState(data?.snapshot.tests[0]?.id ?? '');
  const [sampleCount, setSampleCount] = useState<100 | 1000 | 10000>(1000);
  const [seed, setSeed] = useState(42);
  const [strategy, setStrategy] = useState<'random_uniform' | 'structured_profiles'>(
    'structured_profiles',
  );
  if (!data) return null;
  const selectedTest =
    data.snapshot.tests.find((test) => test.id === testId) ?? data.snapshot.tests[0];
  const result =
    isSimulation(lastResult) && lastResult.testId === selectedTest?.id ? lastResult : null;
  const run = () =>
    selectedTest &&
    swallow(command({ action: 'simulate', testId: selectedTest.id, sampleCount, seed, strategy }));
  return (
    <div className="studio-page simulator-page">
      <PageHeader
        eyebrow="ENGINE / MODEL SIMULATOR"
        title="模型模拟器"
        description="调用正式 Personality Engine，以 seeded PRNG 运行可重复的 Draft 模拟；没有生产行为数据时不会生成伪指标。"
        actions={
          <button
            className="studio-button studio-button--primary"
            disabled={!selectedTest || status.state === 'saving'}
            onClick={run}
            type="button"
          >
            {status.state === 'saving' ? '运行中…' : '运行模拟'}
          </button>
        }
      />
      {!selectedTest ? (
        <EmptyState
          title="没有可模拟测试"
          description="创建并补全测试、问题、选项、权重与角色模型后再运行。"
        />
      ) : (
        <>
          <div className="simulation-run-strip">
            <div>
              <span>RUN STATUS</span>
              <strong>
                {status.state === 'saving' ? '正式引擎计算中' : result ? '计算完成' : '等待运行'}
              </strong>
            </div>
            <ol>
              <li className={result || status.state === 'saving' ? 'is-reached' : ''}>
                读取 Draft
              </li>
              <li className={result ? 'is-reached' : ''}>正式引擎</li>
              <li className={result ? 'is-reached' : ''}>诊断输出</li>
            </ol>
            <div>
              <span>DETERMINISM</span>
              <strong>{result ? `${result.seed} / ${result.sampleCount}` : 'Seeded'}</strong>
            </div>
          </div>
          <section className="simulator-workbench live-simulator-workbench">
            <aside className="simulation-config-panel">
              <div className="workbench-panel-heading">
                <div>
                  <span>RUN CONFIG</span>
                  <h2>模拟参数</h2>
                </div>
              </div>
              <FormField label="测试">
                <select value={selectedTest.id} onChange={(event) => setTestId(event.target.value)}>
                  {data.snapshot.tests.map((test) => (
                    <option key={test.id} value={test.id}>
                      {test.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Seed">
                <input
                  min={0}
                  max={4294967295}
                  onChange={(event) => setSeed(Number(event.target.value))}
                  type="number"
                  value={seed}
                />
              </FormField>
              <FormField label="样本数">
                <select
                  value={sampleCount}
                  onChange={(event) =>
                    setSampleCount(Number(event.target.value) as typeof sampleCount)
                  }
                >
                  <option value={100}>100</option>
                  <option value={1000}>1,000</option>
                  <option value={10000}>10,000</option>
                </select>
              </FormField>
              <FormField label="策略">
                <select
                  value={strategy}
                  onChange={(event) => setStrategy(event.target.value as typeof strategy)}
                >
                  <option value="random_uniform">random_uniform</option>
                  <option value="structured_profiles">structured_profiles</option>
                </select>
              </FormField>
              <button
                className="studio-button studio-button--primary simulation-config-panel__run"
                disabled={status.state === 'saving'}
                onClick={run}
                type="button"
              >
                运行正式模拟
              </button>
              <dl className="simulation-facts">
                <div>
                  <dt>算法</dt>
                  <dd>{selectedTest.algorithmVersion}</dd>
                </div>
                <div>
                  <dt>真实行为数据</dt>
                  <dd>暂无真实行为数据</dd>
                </div>
              </dl>
            </aside>
            <div className="distribution-panel">
              <div className="workbench-panel-heading">
                <div>
                  <span>CHARACTER DISTRIBUTION</span>
                  <h2>角色命中分布</h2>
                </div>
                {result ? (
                  <StatusChip tone="success">{result.durationMs.toFixed(2)} ms</StatusChip>
                ) : null}
              </div>
              {result ? (
                <Distribution
                  result={result}
                  names={
                    new Map(
                      data.snapshot.characters.map((character) => [character.id, character.name]),
                    )
                  }
                />
              ) : (
                <EmptyState title="等待模拟" description="选择确定性策略、Seed 与样本数后运行。" />
              )}
            </div>
            <aside className="warning-panel">
              <div className="workbench-panel-heading">
                <div>
                  <span>WARNING LIST</span>
                  <h2>模型提示</h2>
                </div>
                <small>{result?.diagnostics.length ?? 0}</small>
              </div>
              {result ? (
                <>
                  <ol>
                    {result.diagnostics.length === 0 ? (
                      <li>
                        <div className="clean-diagnostic">
                          <strong>未发现命中率或重叠警告</strong>
                          <p>请继续结合贡献诊断与人工内容审查。</p>
                        </div>
                      </li>
                    ) : (
                      result.diagnostics.map((diagnostic, index) => (
                        <li key={`${diagnostic.code}-${index}`}>
                          <div className="diagnostic-card">
                            <span>{diagnostic.code}</span>
                            <strong>
                              {diagnostic.characterIds
                                .map(
                                  (id) =>
                                    data.snapshot.characters.find(
                                      (character) => character.id === id,
                                    )?.name ?? id,
                                )
                                .join(' / ')}
                            </strong>
                            <p>
                              值 {diagnostic.value.toFixed(4)} · 阈值 {diagnostic.threshold}
                            </p>
                          </div>
                        </li>
                      ))
                    )}
                  </ol>
                  <div className="warning-panel__note">
                    <strong>{result.realBehaviorDataStatus}</strong>
                    <p>模拟分布用于模型质量观察，不代表真实用户选择率、完成率或心理测量结论。</p>
                  </div>
                </>
              ) : null}
            </aside>
          </section>
          {result?.worldExperience ? (
            <section className="studio-panel">
              <h2>真实题型与分支诊断</h2>
              <p>{result.worldExperience.samplingPolicy}</p>
              <p>
                原始排名保持：{result.worldExperience.rawRankingPreserved ? '是' : '否'}
                。零命中只表示本次样本未观测，不证明数学上不可达。
              </p>
              <div className="preference-distribution-table">
                <table>
                  <caption>同一批回答在三种显式偏好下的展示分布</caption>
                  <thead>
                    <tr>
                      <th>人物</th>
                      <th>不限</th>
                      <th>优先男性</th>
                      <th>优先女性</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.keys(result.worldExperience.preferenceDistributions.unrestricted).map(
                      (id) => (
                        <tr key={id}>
                          <th>{data.snapshot.characters.find((c) => c.id === id)?.name ?? id}</th>
                          {(['unrestricted', 'preferMale', 'preferFemale'] as const).map((pref) => (
                            <td key={pref}>
                              {result.worldExperience!.preferenceDistributions[pref][id]}
                            </td>
                          ))}
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
              <details>
                <summary>分支路径覆盖</summary>
                {Object.entries(result.worldExperience.branchVariantVisits).map(([id, count]) => (
                  <p key={id}>
                    {id}：{count}
                  </p>
                ))}
                <p>
                  未访问变体：{result.worldExperience.unvisitedBranchVariants.join('；') || '无'}
                </p>
              </details>
            </section>
          ) : null}
          <section className="studio-panel">
            <h2>跨世界模板化检查</h2>
            <p>机械检查用于发现疑似模板、低贡献和向量重叠，不能代替内容与视觉总审。</p>
            {data.templateFindings.length ? (
              <ol>
                {data.templateFindings.map((finding, index) => (
                  <li key={`${finding.code}-${index}`}>
                    <strong>{finding.code}</strong> · {finding.path}
                    <p>{finding.message}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p>未命中当前规则；仍需人工比较题目与人物画面。</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Distribution({
  result,
  names,
}: {
  readonly result: StudioSimulationResult;
  readonly names: ReadonlyMap<string, string>;
}) {
  const topPairs = [...result.characterPairDistances]
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 5);
  return (
    <div className="simulation-output">
      <div className="distribution-bars" aria-label="角色命中分布">
        {result.distribution.map((entry, index) => (
          <div
            className={`distribution-row ${entry.count === 0 ? 'is-highlighted' : ''}`}
            key={entry.characterId}
          >
            <span>{String(index + 1).padStart(2, '0')}</span>
            <strong>{names.get(entry.characterId) ?? entry.characterId}</strong>
            <progress max={1} value={entry.rate} />
            <output>{(entry.rate * 100).toFixed(1)}%</output>
            <small>{entry.count}</small>
          </div>
        ))}
      </div>
      <div className="simulation-detail-grid">
        <section>
          <div className="inspector-section-title">
            <span>TOP PAIR SIMILARITIES</span>
            <strong>{topPairs.length}</strong>
          </div>
          {topPairs.map((pair) => (
            <div className="sim-detail-row" key={`${pair.characterA}-${pair.characterB}`}>
              <span>
                {names.get(pair.characterA) ?? pair.characterA} /{' '}
                {names.get(pair.characterB) ?? pair.characterB}
              </span>
              <output>{pair.similarity.toFixed(2)}%</output>
            </div>
          ))}
        </section>
        <section>
          <div className="inspector-section-title">
            <span>DIMENSION COVERAGE</span>
            <strong>{result.dimensionCoverage.length}</strong>
          </div>
          {result.dimensionCoverage.map((coverage) => (
            <div className="sim-detail-row" key={coverage.dimensionId}>
              <span>{coverage.dimensionId}</span>
              <output>
                {coverage.questionCount}Q / {coverage.optionCount}O
              </output>
            </div>
          ))}
        </section>
        <section>
          <div className="inspector-section-title">
            <span>QUESTION CONTRIBUTION</span>
            <strong>{result.questionContribution.length}</strong>
          </div>
          {result.questionContribution.length === 0 ? (
            <p className="clean-line">未发现零贡献题目或选项。</p>
          ) : (
            result.questionContribution.map((entry) => (
              <div
                className="contribution-warning"
                key={`${entry.questionId}-${entry.optionId ?? entry.code}`}
              >
                <strong>{entry.code}</strong>
                <p>{entry.message}</p>
              </div>
            ))
          )}
        </section>
        <section>
          <div className="inspector-section-title">
            <span>OPTION USAGE</span>
            <strong>Seed {result.seed}</strong>
          </div>
          {Object.entries(result.optionSelectionCounts)
            .slice(0, 4)
            .map(([questionId, options]) => (
              <div className="option-usage" key={questionId}>
                <strong>{questionId}</strong>
                <span>{Object.values(options).join(' / ')}</span>
              </div>
            ))}
        </section>
      </div>
    </div>
  );
}

export function ValidationView() {
  const { data, command, status } = useStudioLive();
  const [testId, setTestId] = useState(data?.snapshot.tests[0]?.id ?? '');
  const [notes, setNotes] = useState('Gate 4 Studio validated publication.');
  const [publishStatus, setPublishStatus] = useState<'internal' | 'published'>('published');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [offlineOpen, setOfflineOpen] = useState(false);
  if (!data) return null;
  const test =
    data.snapshot.tests.find((candidate) => candidate.id === testId) ?? data.snapshot.tests[0];
  const report = test ? data.validations[test.id] : undefined;
  const publications = test
    ? data.snapshot.publications
        .filter((publication) => publication.testId === test.id)
        .sort((a, b) => b.versionNumber - a.versionNumber)
    : [];
  const publish = () => {
    if (!test) return;
    const key = `studio-${test.id}-r${test.revision}-${Date.now()}`;
    swallow(
      command({
        action: 'publishTest',
        testId: test.id,
        expectedRevision: test.revision,
        idempotencyKey: key,
        notes,
        status: publishStatus,
      }).then(() => setConfirmOpen(false)),
    );
  };
  const offline = () =>
    test &&
    swallow(
      command({
        action: 'offlineTest',
        testId: test.id,
        expectedRevision: test.revision,
        reason: 'Offline from Studio publication panel after confirmation.',
      }).then(() => setOfflineOpen(false)),
    );
  return (
    <div className="studio-page validation-page">
      <PageHeader
        eyebrow="ENGINE / PUBLICATION VALIDATION"
        title="发布验证"
        description="锁定 Draft、验证 authoring graph 与模型、原子生成三类不可变版本，再切换 current pointer。"
      />
      {!test || !report ? (
        <EmptyState
          title="没有可验证测试"
          description="创建测试后，发布面板会显示 blocker 与 warning。"
        />
      ) : (
        <div className="publication-layout">
          <section className="studio-panel validation-report">
            <div className="panel-heading">
              <div>
                <div className="section-kicker">VALIDATION REPORT</div>
                <h2>{test.name}</h2>
              </div>
              <StatusChip tone={report.valid ? 'success' : 'warning'}>
                {report.valid ? 'READY' : `${report.blockers.length} BLOCKERS`}
              </StatusChip>
            </div>
            <label className="test-select">
              <span>测试</span>
              <select value={test.id} onChange={(event) => setTestId(event.target.value)}>
                {data.snapshot.tests.map((candidate) => (
                  <option value={candidate.id} key={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="validation-summary">
              <div>
                <span>Draft Revision</span>
                <strong>R{report.draftRevision}</strong>
              </div>
              <div>
                <span>Blocking errors</span>
                <strong>{report.blockers.length}</strong>
              </div>
              <div>
                <span>Warnings</span>
                <strong>{report.warnings.length}</strong>
              </div>
              <div>
                <span>Last published</span>
                <strong>{publications[0] ? `V${publications[0].versionNumber}` : '—'}</strong>
              </div>
            </div>
            <FindingList
              title="必须修正"
              tone="blocker"
              findings={report.blockers}
              empty="没有发布阻断项。"
            />
            <FindingList
              title="质量提示"
              tone="warning"
              findings={report.warnings}
              empty="没有质量提示。"
            />
          </section>
          <aside className="studio-panel publish-panel">
            <div className="workbench-panel-heading">
              <div>
                <span>PUBLISH PANEL</span>
                <h2>创建不可变版本</h2>
              </div>
            </div>
            <FormField label="发布状态">
              <select
                value={publishStatus}
                onChange={(event) => setPublishStatus(event.target.value as typeof publishStatus)}
              >
                <option value="published">published · 切换 current</option>
                <option value="internal">internal · 不公开</option>
              </select>
            </FormField>
            <FormField label="发布说明">
              <textarea rows={5} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </FormField>
            <div className="publish-tuple">
              <div>
                <span>TestVersion</span>
                <strong>V{(publications[0]?.versionNumber ?? 0) + 1}</strong>
              </div>
              <div>
                <span>ModelVersion</span>
                <strong>V{(publications[0]?.versionNumber ?? 0) + 1}</strong>
              </div>
              <div>
                <span>ResultTemplateVersion</span>
                <strong>V{(publications[0]?.versionNumber ?? 0) + 1}</strong>
              </div>
            </div>
            <button
              className="studio-button studio-button--primary"
              disabled={!report.valid || status.state === 'saving'}
              onClick={() => setConfirmOpen(true)}
              type="button"
            >
              {report.valid ? '发布新版本' : `仍有 ${report.blockers.length} 项阻断`}
            </button>
            {data.snapshot.currentPublications.some((pointer) => pointer.testId === test.id) ? (
              <button
                className="studio-button studio-button--danger"
                onClick={() => setOfflineOpen(true)}
                type="button"
              >
                下线当前版本
              </button>
            ) : null}
            <p className="commercial-boundary">发布失败会回滚全部版本与指针；Draft 内容保留。</p>
          </aside>
        </div>
      )}
      <StudioDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="确认原子发布"
        description="将创建三类不可变快照，并在同一 PostgreSQL transaction 中写入发布记录与审计。"
      >
        <div className="danger-dialog">
          <p>草稿修订：R{test?.revision}。发布后历史版本不可修改或删除；修正需创建下一版本。</p>
          <div className="dialog-actions">
            <button className="studio-button" onClick={() => setConfirmOpen(false)} type="button">
              返回检查
            </button>
            <button
              className="studio-button studio-button--primary"
              onClick={publish}
              type="button"
            >
              确认发布
            </button>
          </div>
        </div>
      </StudioDialog>
      <StudioDialog
        open={offlineOpen}
        onClose={() => setOfflineOpen(false)}
        title="下线当前发布"
        description="下线只会阻止新测试读取 current pointer；历史版本与历史答题结果继续可读。"
      >
        <div className="dialog-actions">
          <button className="studio-button" onClick={() => setOfflineOpen(false)} type="button">
            取消
          </button>
          <button className="studio-button studio-button--danger" onClick={offline} type="button">
            确认下线
          </button>
        </div>
      </StudioDialog>
    </div>
  );
}

function FindingList({
  title,
  findings,
  tone,
  empty,
}: {
  readonly title: string;
  readonly findings: readonly {
    readonly code: string;
    readonly path: string;
    readonly message: string;
  }[];
  readonly tone: 'blocker' | 'warning';
  readonly empty: string;
}) {
  return (
    <section className={`finding-list finding-list--${tone}`}>
      <div className="inspector-section-title">
        <span>{title}</span>
        <strong>{findings.length}</strong>
      </div>
      {findings.length === 0 ? (
        <p className="clean-line">{empty}</p>
      ) : (
        <ol>
          {findings.map((finding, index) => (
            <li key={`${finding.code}-${finding.path}-${index}`}>
              <span>{finding.code}</span>
              <strong>{finding.message}</strong>
              <code>{finding.path}</code>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function PublicationsView() {
  const { data } = useStudioLive();
  if (!data) return null;
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="SYSTEM / PUBLICATION HISTORY"
        title="发布记录"
        description="版本三元组和发布记录为追加写；每个历史版本都可通过 version number 读取。"
      />
      {data.snapshot.publications.length === 0 ? (
        <EmptyState
          title="还没有发布记录"
          description="完成发布验证后会在这里看到不可变版本历史。"
        />
      ) : (
        <div className="history-table-wrap">
          <table className="history-table">
            <caption>Studio publication history</caption>
            <thead>
              <tr>
                <th>Version</th>
                <th>Published At</th>
                <th>Published By</th>
                <th>TestVersion</th>
                <th>ModelVersion</th>
                <th>ResultTemplateVersion</th>
                <th>Status</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {[...data.snapshot.publications]
                .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
                .map((publication) => (
                  <tr key={publication.id}>
                    <th scope="row">V{publication.versionNumber}</th>
                    <td>{new Date(publication.publishedAt).toLocaleString('zh-CN')}</td>
                    <td>{publication.publishedBy}</td>
                    <td>
                      <code>{publication.testVersionId}</code>
                    </td>
                    <td>
                      <code>{publication.modelVersionId}</code>
                    </td>
                    <td>
                      <code>{publication.resultTemplateVersionId}</code>
                    </td>
                    <td>
                      <StatusChip tone={publication.status === 'published' ? 'success' : 'accent'}>
                        {publication.status}
                      </StatusChip>
                    </td>
                    <td>{publication.notes || '—'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AuditView() {
  const { data } = useStudioLive();
  const [action, setAction] = useState('ALL');
  const [additionalRows, setAdditionalRows] = useState<readonly AuditLogRecord[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  if (!data) return null;
  const allRows = [...data.audit, ...additionalRows];
  const rows = action === 'ALL' ? allRows : allRows.filter((entry) => entry.action === action);
  const actions = [...new Set(allRows.map((entry) => entry.action))];
  const loadMore = async () => {
    const cursor = allRows.at(-1)?.createdAt;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const response = await fetch(
        `/api/studio/audit?before=${encodeURIComponent(cursor)}&limit=50`,
        { cache: 'no-store' },
      );
      const payload = (await response.json()) as {
        readonly rows?: readonly AuditLogRecord[];
        readonly nextCursor?: string | null;
      };
      if (!response.ok || !payload.rows) throw new Error('无法加载更多审计记录。');
      setAdditionalRows((current) => [...current, ...payload.rows!]);
      setHasMore(Boolean(payload.nextCursor));
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="SYSTEM / AUDIT LOG"
        title="审计日志"
        description="每次最多读取 50 条追加写记录；before / after 已移除 token、secret、credential 与数据库地址字段。"
      />
      <div className="list-toolbar">
        <label>
          <span>动作筛选</span>
          <select value={action} onChange={(event) => setAction(event.target.value)}>
            <option value="ALL">全部动作</option>
            {actions.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <span>已载入 {allRows.length} 条 · Cursor boundary 50</span>
      </div>
      <div className="audit-timeline">
        {rows.map((entry) => (
          <article key={entry.id}>
            <div>
              <span>{entry.action}</span>
              <time>{new Date(entry.createdAt).toLocaleString('zh-CN')}</time>
            </div>
            <h2>
              {entry.entityType} / {entry.entityId}
            </h2>
            <p>{entry.reason}</p>
            <details>
              <summary>查看 sanitized before / after</summary>
              <pre>{JSON.stringify({ before: entry.before, after: entry.after }, null, 2)}</pre>
            </details>
            <small>Actor · {entry.actorId}</small>
          </article>
        ))}
      </div>
      {data.audit.length === 50 && hasMore ? (
        <button
          className="studio-button audit-load-more"
          disabled={loadingMore}
          onClick={() => void loadMore()}
          type="button"
        >
          {loadingMore ? '正在加载…' : '加载更早记录'}
        </button>
      ) : (
        <p className="clean-line">已到当前审计记录末尾。</p>
      )}
    </div>
  );
}

export function CommercialView() {
  const { data } = useStudioLive();
  if (!data) return null;
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="COMMERCIAL / DISPLAY CONFIG"
        title="商业展示配置"
        description="只管理发布内容中的 free result、deep report 与整数分价格；不接订单或支付。"
      />
      {data.snapshot.commercialConfigs.length === 0 ? (
        <EmptyState
          title="没有商业展示配置"
          description="在测试三栏编辑器的 Paywall 节点创建配置。"
        />
      ) : (
        <div className="entity-card-grid">
          {data.snapshot.commercialConfigs.map((config) => {
            const test = data.snapshot.tests.find((candidate) => candidate.id === config.testId);
            return (
              <article className="entity-card commercial-card" id="price" key={config.testId}>
                <div>
                  <span>DISPLAY ONLY · R{config.revision}</span>
                  <StatusChip tone="accent">非支付</StatusChip>
                </div>
                <h2>{test?.name ?? config.testId}</h2>
                <strong className="price-display">¥{(config.displayPrice / 100).toFixed(2)}</strong>
                <p>{config.paywallTitle}</p>
                <dl>
                  <div>
                    <dt>Free result</dt>
                    <dd>{config.freeResultEnabled ? '显示' : '隐藏'}</dd>
                  </div>
                  <div>
                    <dt>Deep report</dt>
                    <dd>{config.deepReportEnabled ? '显示' : '隐藏'}</dd>
                  </div>
                </dl>
                <Link className="studio-button" href={`/tests/${test?.slug ?? test?.id}`}>
                  在编辑器中修改
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function normalizeSimulationForComparison(result: SimulationResult): unknown {
  return Object.fromEntries(
    Object.entries(result).filter(([key]) => key !== 'deferredDiagnostics'),
  );
}

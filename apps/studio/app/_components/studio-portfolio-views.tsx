'use client';

import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { contentPackSchema, type ContentPack } from '@answer-mystery/schemas';
import { hasPermission } from '@answer-mystery/domain/studio-authoring';
import { useStudioLive } from './studio-live-context';
import { EmptyState, FormField, PageHeader, StatusChip } from './studio-ui';

const swallow = (promise: Promise<unknown>) => void promise.catch(() => undefined);

function currentVersion(
  testId: string,
  publications: readonly { readonly testId: string; readonly versionNumber: number }[],
): number | null {
  const versions = publications
    .filter((publication) => publication.testId === testId)
    .map((publication) => publication.versionNumber);
  return versions.length > 0 ? Math.max(...versions) : null;
}

export function PortfolioView() {
  const { data, command, status } = useStudioLive();
  const [batchProgress, setBatchProgress] = useState('');
  const [running, setRunning] = useState(false);
  if (!data) return null;

  const runPortfolioQa = async () => {
    setRunning(true);
    try {
      for (const [index, test] of data.snapshot.tests.entries()) {
        setBatchProgress(`正在验证 ${index + 1}/${data.snapshot.tests.length}：${test.name}`);
        await command({ action: 'validateTest', testId: test.id });
        setBatchProgress(`正在快速模拟 ${index + 1}/${data.snapshot.tests.length}：${test.name}`);
        await command({
          action: 'simulate',
          testId: test.id,
          sampleCount: 100,
          seed: 42,
          strategy: 'structured_profiles',
        });
      }
      setBatchProgress(
        `组合 QA 已完成：${data.snapshot.tests.length} 个测试全部验证并完成 100 样本快速模拟。`,
      );
    } catch {
      setBatchProgress('组合 QA 在当前项目停止；错误详情已显示在顶部状态栏。');
    } finally {
      setRunning(false);
    }
  };

  const totalOptions = data.snapshot.options.length;
  const totals = [
    ['世界', data.snapshot.worlds.length],
    ['测试', data.snapshot.tests.length],
    ['题目', data.snapshot.questions.length],
    ['选项', totalOptions],
    ['身份', data.snapshot.characters.length],
    ['当前发布', data.snapshot.currentPublications.length],
  ] as const;

  return (
    <div className="studio-page portfolio-page">
      <PageHeader
        eyebrow="内容 / 整体检查"
        title="内容组合"
        description="集中查看所有秘境的内容规模、检查结果和当前版本；没有真实数据时不会展示虚构运营指标。"
        actions={
          <button
            className="studio-button studio-button--primary"
            disabled={running || status.state === 'saving' || data.snapshot.tests.length === 0}
            onClick={() => swallow(runPortfolioQa())}
            type="button"
          >
            {running ? '正在运行组合 QA…' : '运行全部验证 + 100 样本 QA'}
          </button>
        }
      />
      <section aria-label="内容组合规模" className="metric-grid portfolio-metrics">
        {totals.map(([label, value]) => (
          <article className="metric-card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </section>
      {batchProgress ? (
        <p aria-live="polite" className="portfolio-progress">
          {batchProgress}
        </p>
      ) : null}
      {data.snapshot.tests.length === 0 ? (
        <EmptyState
          title="还没有可检查的内容组合"
          description="先导入经过检查的内容；导入后仍为草稿，不会自动发布。"
        />
      ) : (
        <div className="portfolio-table-wrap">
          <table className="portfolio-table">
            <caption>内容组合、检查与发布状态</caption>
            <thead>
              <tr>
                <th>世界 / 测试</th>
                <th>内容规模</th>
                <th>检查结果</th>
                <th>当前状态</th>
                <th>草稿修订</th>
                <th>工作台</th>
              </tr>
            </thead>
            <tbody>
              {data.snapshot.tests.map((test) => {
                const world = data.snapshot.worlds.find(
                  (candidate) => candidate.id === test.worldId,
                );
                const questions = data.snapshot.questions.filter(
                  (question) => question.testId === test.id,
                );
                const questionIds = new Set(questions.map((question) => question.id));
                const options = data.snapshot.options.filter((option) =>
                  questionIds.has(option.questionId),
                );
                const characters = data.snapshot.testCharacters.filter(
                  (link) => link.testId === test.id,
                );
                const validation = data.validations[test.id];
                const version = currentVersion(test.id, data.snapshot.publications);
                const isCurrent = data.snapshot.currentPublications.some(
                  (pointer) => pointer.testId === test.id,
                );
                return (
                  <tr key={test.id}>
                    <th scope="row">
                      <strong>{world?.name ?? test.worldId}</strong>
                      <span>{test.name}</span>
                    </th>
                    <td>
                      {questions.length}Q / {options.length}O / {characters.length}C
                    </td>
                    <td>
                      <StatusChip tone={validation?.valid ? 'success' : 'warning'}>
                        {validation?.valid
                          ? `${validation.warnings.length} warning`
                          : `${validation?.blockers.length ?? 0} blocker`}
                      </StatusChip>
                    </td>
                    <td>
                      <StatusChip tone={isCurrent ? 'success' : 'neutral'}>
                        {isCurrent && version ? `V${version}` : '未上线'}
                      </StatusChip>
                    </td>
                    <td>r{test.revision}</td>
                    <td>
                      <a className="text-link" href={`/tests/${test.slug}`}>
                        打开编辑器
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function parsePackText(text: string): { readonly pack?: ContentPack; readonly message: string } {
  try {
    const parsed = contentPackSchema.safeParse(JSON.parse(text) as unknown);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return { message: `格式未通过：${first?.path.join('.') || 'pack'} ${first?.message ?? ''}` };
    }
    return {
      pack: parsed.data,
      message: `已读取 ${parsed.data.packId} r${parsed.data.packRevision}`,
    };
  } catch {
    return { message: 'JSON 无法解析；尚未向服务端发送任何内容。' };
  }
}

export function ContentPackView() {
  const { data, command, status } = useStudioLive();
  const [packText, setPackText] = useState('');
  const [localMessage, setLocalMessage] = useState('');
  const [selectedTestId, setSelectedTestId] = useState('');
  const [output, setOutput] = useState<unknown>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const selectedTest = useMemo(
    () =>
      data?.snapshot.tests.find((test) => test.id === selectedTestId) ?? data?.snapshot.tests[0],
    [data?.snapshot.tests, selectedTestId],
  );
  if (!data) return null;

  const runPackCommand = async (
    action: 'validateContentPack' | 'dryRunContentPack' | 'importContentPack',
  ) => {
    if (action === 'importContentPack' && !hasPermission(data.actor, 'TEST', 'UPDATE')) return;
    const parsed = parsePackText(packText);
    setLocalMessage(parsed.message);
    if (!parsed.pack) return;
    try {
      const result = await command({ action, pack: parsed.pack });
      setOutput(result);
      setLocalMessage(
        action === 'importContentPack'
          ? '导入已完成；内容仍为草稿，未自动发布。'
          : action === 'dryRunContentPack'
            ? '预检查已完成；没有写入草稿。'
            : '格式、内容关系与文件一致性检查通过。',
      );
    } catch {
      // The shared Studio status exposes the safe server error.
    }
  };

  const exportDraft = async () => {
    if (!selectedTest) return;
    try {
      const result = await command({
        action: 'exportContentPack',
        testId: selectedTest.id,
        value: {
          packId: `studio.export.${selectedTest.slug}`,
          packRevision: 1,
          source: 'Answer Mystery Studio controlled draft export',
          rights: 'Review provenance before redistribution',
          authoringNote: 'Exported from normalized PostgreSQL Draft Graph.',
        },
      });
      setPackText(JSON.stringify(result, null, 2));
      setOutput(result);
      setLocalMessage('当前草稿已导出到编辑区；导出不含登录信息、管理员账号或用户数据。');
    } catch {
      // The shared Studio status exposes the safe server error.
    }
  };

  const loadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setLocalMessage('文件超过 512 KiB 安全边界，未读取。');
      return;
    }
    const text = await file.text();
    setPackText(text);
    setLocalMessage(parsePackText(text).message);
    event.currentTarget.value = '';
  };

  const download = () => {
    const parsed = parsePackText(packText);
    if (!parsed.pack) {
      setLocalMessage(parsed.message);
      return;
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(parsed.pack, null, 2)], { type: 'application/json' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${parsed.pack.packId}.content-pack.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="studio-page content-pack-page">
      <PageHeader
        eyebrow="内容 / 内容包"
        title="内容包管理"
        description="在这里检查、预览和导入内容包。导入后内容仍为草稿，必须经过人工确认才可发布。"
      />
      <section className="content-pack-boundary" aria-label="内容包使用说明">
        <strong>仅用于内容传递</strong>
        <span>导入前先检查格式与内容关系</span>
        <span>导入后仍需人工确认，不会自动发布</span>
      </section>
      <div className="content-pack-layout">
        <section className="studio-panel content-pack-editor">
          <div className="panel-heading">
            <div>
              <div className="section-kicker">检查 / 预览 / 导入</div>
              <h2>受控导入</h2>
            </div>
            <input
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => void loadFile(event)}
              ref={fileInput}
              type="file"
            />
            <button
              className="studio-button"
              onClick={() => fileInput.current?.click()}
              type="button"
            >
              选择 JSON
            </button>
          </div>
          <FormField
            label="内容包文件"
            hint="单个文件最大 512 KiB；不符合格式、内容关系错误或包含危险链接时会被拒绝。"
          >
            <textarea
              aria-label="内容包文件内容"
              onChange={(event) => setPackText(event.target.value)}
              placeholder="粘贴或选择一个 .content-pack.json 文件"
              spellCheck={false}
              value={packText}
            />
          </FormField>
          <div className="content-pack-actions">
            <button
              className="studio-button"
              disabled={!packText || status.state === 'saving'}
              onClick={() => swallow(runPackCommand('validateContentPack'))}
              type="button"
            >
              检查格式
            </button>
            <button
              className="studio-button"
              disabled={!packText || status.state === 'saving'}
              onClick={() => swallow(runPackCommand('dryRunContentPack'))}
              type="button"
            >
              预检查
            </button>
            {hasPermission(data.actor, 'TEST', 'UPDATE') && (
              <button
                className="studio-button studio-button--primary"
                disabled={!packText || status.state === 'saving'}
                onClick={() => swallow(runPackCommand('importContentPack'))}
                type="button"
              >
                导入为草稿
              </button>
            )}
            <button className="studio-button" disabled={!packText} onClick={download} type="button">
              下载当前 JSON
            </button>
          </div>
          <p aria-live="polite" className="content-pack-message">
            {localMessage || '尚未执行操作。'}
          </p>
          {output ? (
            <pre className="content-pack-output">{JSON.stringify(output, null, 2)}</pre>
          ) : null}
        </section>

        <aside className="studio-panel content-pack-side">
          <div className="section-kicker">导出 / 备份</div>
          <h2>从草稿导出</h2>
          <p>导出用于备份、审阅与内容转移；不会导出登录信息、管理员账号或真实用户数据。</p>
          {selectedTest ? (
            <>
              <FormField label="测试">
                <select
                  value={selectedTest.id}
                  onChange={(event) => setSelectedTestId(event.target.value)}
                >
                  {data.snapshot.tests.map((test) => (
                    <option key={test.id} value={test.id}>
                      {test.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <button
                className="studio-button"
                disabled={status.state === 'saving'}
                onClick={() => swallow(exportDraft())}
                type="button"
              >
                导出当前草稿
              </button>
            </>
          ) : (
            <p>暂无可导出的测试。</p>
          )}
          <div className="content-pack-imports">
            <strong>内容包导入记录</strong>
            {data.snapshot.contentPackImports.length === 0 ? (
              <span>尚无内容包导入记录</span>
            ) : (
              <ol>
                {[...data.snapshot.contentPackImports].reverse().map((record) => (
                  <li key={record.id}>
                    <b>
                      {record.packId} · r{record.packRevision}
                    </b>
                    <code>{record.contentHash}</code>
                    <time>{new Date(record.importedAt).toLocaleString('zh-CN')}</time>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

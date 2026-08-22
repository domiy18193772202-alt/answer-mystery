'use client';

import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import { PageHeader, StatusChip } from './studio-ui';

type RunStatus = 'idle' | 'running' | 'complete';

const baseDistribution = [
  { name: '诸葛亮', value: 14.2 },
  { name: '曹操', value: 12.8 },
  { name: '刘备', value: 11.9 },
  { name: '周瑜', value: 9.2 },
  { name: '郭嘉', value: 8.7 },
  { name: '司马懿', value: 7.8 },
  { name: '赵云', value: 6.4 },
  { name: '吕布', value: 5.4 },
  { name: '张飞', value: 3.9 },
];

const rerunDistribution = [
  { name: '诸葛亮', value: 13.9 },
  { name: '曹操', value: 12.6 },
  { name: '刘备', value: 12.1 },
  { name: '周瑜', value: 9.5 },
  { name: '郭嘉', value: 8.9 },
  { name: '司马懿', value: 8.1 },
  { name: '赵云', value: 6.5 },
  { name: '吕布', value: 5.2 },
  { name: '张飞', value: 3.8 },
];

const warnings = [
  {
    code: 'W-01',
    title: '张飞命中率偏低',
    detail: '3.8% 低于 Prototype 观察阈值 4.5%。',
    characters: ['张飞'],
    inspection: 'ROLE-09',
  },
  {
    code: 'W-02',
    title: '诸葛亮 / 司马懿区分不足',
    detail: '行动秩序与压力节奏的向量距离过近。',
    characters: ['诸葛亮', '司马懿'],
    inspection: 'PAIR-02',
  },
  {
    code: 'W-03',
    title: 'Q3 对最终结果贡献偏低',
    detail: '四个选项的局部信号差异不足，仅作静态验证提示。',
    characters: [],
    inspection: 'Q3',
  },
];

const inspectionRows = [
  { code: 'ROLE-09', subject: '张飞', check: '最低命中阈值', state: '低于 4.5%' },
  { code: 'PAIR-02', subject: '诸葛亮 ↔ 司马懿', check: '模型向量距离', state: '需要拉开' },
  { code: 'Q3', subject: '联盟破裂', check: '选项贡献差', state: '信号偏弱' },
];

export function ModelSimulator() {
  const [runStatus, setRunStatus] = useState<RunStatus>('idle');
  const [distribution, setDistribution] = useState(baseDistribution);
  const [lastRun, setLastRun] = useState('尚未运行');
  const [samples, setSamples] = useState('10000');
  const [seed, setSeed] = useState('42');
  const [mode, setMode] = useState('Balanced Random');
  const [activeWarning, setActiveWarning] = useState('W-01');
  const runCount = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  const runSimulation = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setRunStatus('running');

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    timeoutRef.current = setTimeout(
      () => {
        runCount.current += 1;
        setDistribution(runCount.current % 2 === 1 ? rerunDistribution : baseDistribution);
        setLastRun(
          new Intl.DateTimeFormat('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }).format(new Date()),
        );
        setRunStatus('complete');
      },
      reducedMotion ? 80 : 1100,
    );
  };

  const selectedWarning = warnings.find((warning) => warning.code === activeWarning) ?? warnings[0];

  return (
    <div className="studio-page simulator-page">
      <PageHeader
        eyebrow="人格引擎 / 模型验证"
        title="三国秘境 · 模型模拟器"
        description="在正式上线前检查角色是否可达、命中分布是否偏科，以及哪些题目缺少区分贡献。"
        actions={
          <>
            <StatusChip tone="accent">Prototype Simulation Data</StatusChip>
            <button
              className="studio-button studio-button--primary"
              disabled={runStatus === 'running'}
              onClick={runSimulation}
              type="button"
            >
              {runStatus === 'running' ? 'Running…' : 'Run Simulation'}
            </button>
          </>
        }
      />

      <div className="simulation-run-strip" aria-live="polite">
        <div>
          <span>RUN STATE</span>
          <strong>
            {runStatus === 'idle' ? 'Idle' : runStatus === 'running' ? 'Running' : 'Complete'}
          </strong>
        </div>
        <ol aria-label="模拟运行状态">
          {(['idle', 'running', 'complete'] as const).map((state) => {
            const reached =
              state === 'idle' ||
              (state === 'running' && runStatus !== 'idle') ||
              (state === 'complete' && runStatus === 'complete');
            return (
              <li
                aria-current={runStatus === state ? 'step' : undefined}
                className={reached ? 'is-reached' : undefined}
                key={state}
              >
                {state === 'idle' ? 'Idle' : state === 'running' ? 'Running' : 'Complete'}
              </li>
            );
          })}
        </ol>
        <div>
          <span>LAST RUN</span>
          <strong>{lastRun}</strong>
        </div>
      </div>

      <section aria-label="模型模拟工作台" className="simulator-workbench">
        <aside className="simulation-config-panel">
          <div className="workbench-panel-heading">
            <div>
              <span>CONFIGURATION</span>
              <h2>Simulation Configuration</h2>
            </div>
          </div>

          <label className="studio-field">
            <span>Samples</span>
            <input
              inputMode="numeric"
              onChange={(event) => setSamples(event.currentTarget.value)}
              type="text"
              value={samples}
            />
            <small>固定样本规模，仅用于界面演示</small>
          </label>

          <label className="studio-field">
            <span>Seed</span>
            <input
              inputMode="numeric"
              onChange={(event) => setSeed(event.currentTarget.value)}
              type="text"
              value={seed}
            />
            <small>不连接随机算法</small>
          </label>

          <label className="studio-field">
            <span>Mode</span>
            <select onChange={(event) => setMode(event.currentTarget.value)} value={mode}>
              <option>Balanced Random</option>
              <option>Stress Coverage</option>
              <option>Edge Cases</option>
            </select>
          </label>

          <dl className="simulation-facts">
            <div>
              <dt>测试版本</dt>
              <dd>v0.1 Prototype</dd>
            </div>
            <div>
              <dt>角色模型</dt>
              <dd>12 个</dd>
            </div>
            <div>
              <dt>真实算法</dt>
              <dd>未接入</dd>
            </div>
          </dl>

          <button
            className="studio-button studio-button--primary simulation-config-panel__run"
            disabled={runStatus === 'running'}
            onClick={runSimulation}
            type="button"
          >
            {runStatus === 'running' ? '正在运行 Prototype…' : 'Run Simulation'}
          </button>
          <p className="prototype-boundary">FIXED PROTOTYPE DATA · NO PERSONALITY ENGINE</p>
        </aside>

        <section className="distribution-panel">
          <div className="workbench-panel-heading workbench-panel-heading--row">
            <div>
              <span>DISTRIBUTION</span>
              <h2>角色命中分布</h2>
            </div>
            <span>Samples {Number(samples || 0).toLocaleString('en-US')}</span>
          </div>

          <div className={`distribution-bars ${runStatus === 'running' ? 'is-running' : ''}`}>
            <div aria-hidden="true" className="distribution-row distribution-row--heading">
              <span>RANK</span>
              <strong>ROLE</strong>
              <span>REFERENCE RANGE / DISTRIBUTION</span>
              <output>RATE</output>
              <span>FLAG</span>
            </div>
            {distribution.map((item, index) => {
              const style = { '--bar-scale': item.value / 16 } as CSSProperties;
              const highlighted = selectedWarning.characters.includes(item.name);
              return (
                <div
                  className={`distribution-row ${highlighted ? 'is-highlighted' : ''}`}
                  key={item.name}
                >
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <strong>{item.name}</strong>
                  <div
                    aria-label={`${item.name} 命中率 ${item.value}%`}
                    aria-valuemax={16}
                    aria-valuemin={0}
                    aria-valuenow={item.value}
                    className="distribution-row__track"
                    role="progressbar"
                  >
                    <i aria-hidden="true" className="distribution-row__reference" />
                    <span style={style} />
                  </div>
                  <output>{item.value.toFixed(1)}%</output>
                  <span
                    aria-label={highlighted ? `${selectedWarning.code} 关联项` : '无警告'}
                    className="distribution-row__flag"
                  >
                    {highlighted ? selectedWarning.code : '—'}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="inspection-log">
            <div className="inspection-log__heading">
              <span>INSPECTION LOG</span>
              <strong>点击右侧警告可定位对应检查项</strong>
            </div>
            <div role="table" aria-label="模型检查记录">
              {inspectionRows.map((row) => {
                const highlighted = row.code === selectedWarning.inspection;
                return (
                  <div
                    className={highlighted ? 'is-highlighted' : undefined}
                    key={row.code}
                    role="row"
                  >
                    <span role="cell">{row.code}</span>
                    <strong role="cell">{row.subject}</strong>
                    <span role="cell">{row.check}</span>
                    <output role="cell">{row.state}</output>
                  </div>
                );
              })}
            </div>
          </div>

          <footer className="distribution-panel__footer">
            <span>说明</span>
            <p>图表仅展示固定本地样本，数值变化是 Prototype 状态反馈，不代表 Gate 2 算法已实现。</p>
          </footer>
        </section>

        <aside className="warning-panel">
          <div className="workbench-panel-heading">
            <div>
              <span>MODEL WARNINGS</span>
              <h2>需要复核</h2>
            </div>
            <StatusChip tone="warning">3 项</StatusChip>
          </div>

          <ol>
            {warnings.map((warning) => (
              <li
                className={activeWarning === warning.code ? 'is-active' : undefined}
                key={warning.code}
              >
                <button
                  aria-pressed={activeWarning === warning.code}
                  onClick={() => setActiveWarning(warning.code)}
                  type="button"
                >
                  <span>{warning.code}</span>
                  <strong>{warning.title}</strong>
                  <p>{warning.detail}</p>
                </button>
              </li>
            ))}
          </ol>

          <div className="warning-panel__note">
            <span>NEXT CHECK</span>
            <strong>先复核 Q3，再调整角色向量</strong>
            <p>本 Gate 不会自动修改题目、权重或模型。</p>
          </div>
        </aside>
      </section>
    </div>
  );
}

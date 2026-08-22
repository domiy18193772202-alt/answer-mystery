'use client';

import Image from 'next/image';
import { useMemo, useState } from 'react';
import zhugeLiangImage from '../../../client/public/assets/gate-1b/zhuge-liang-luminous-relief.png';
import { DimensionSlider, PageHeader, StatusChip } from './studio-ui';

type Dimension = {
  id: string;
  label: string;
  low: string;
  high: string;
  value: number;
};

const seedDimensions: Dimension[] = [
  { id: 'social', label: '社交动能', low: '独处蓄能', high: '人群蓄能', value: 42 },
  { id: 'exploration', label: '探索倾向', low: '熟悉稳定', high: '新奇未知', value: 79 },
  { id: 'warmth', label: '决策温度', low: '理性权衡', high: '情感共鸣', value: 58 },
  { id: 'structure', label: '行动秩序', low: '即兴应变', high: '规划控制', value: 94 },
  { id: 'risk', label: '风险姿态', low: '谨慎避险', high: '冒险尝试', value: 31 },
  { id: 'dominance', label: '主导倾向', low: '配合支持', high: '主动领导', value: 67 },
  { id: 'principle', label: '原则弹性', low: '灵活务实', high: '坚守原则', value: 81 },
  { id: 'stress', label: '压力节奏', low: '高敏反应', high: '稳定恢复', value: 87 },
];

export function CharacterModelEditor() {
  const [dimensions, setDimensions] = useState(seedDimensions);
  const [notes, setNotes] = useState(
    '长期判断优先于短期胜负；在高压情境下仍保持结构化推演，但主动冒险意愿有限。',
  );
  const [status, setStatus] = useState('本地模型 · 尚未保存');

  const strongestDimensions = useMemo(
    () => [...dimensions].sort((left, right) => right.value - left.value).slice(0, 3),
    [dimensions],
  );
  const weakestDimension = useMemo(
    () => [...dimensions].sort((left, right) => left.value - right.value)[0],
    [dimensions],
  );
  const modelHealth = useMemo(() => {
    const values = dimensions.map((dimension) => dimension.value);
    const spread = Math.max(...values) - Math.min(...values);
    return spread <= 55 ? '可辨识 / 待验证' : '跨度偏高 / 需复核';
  }, [dimensions]);

  const updateDimension = (id: string, value: number) => {
    setDimensions((current) =>
      current.map((dimension) => (dimension.id === id ? { ...dimension, value } : dimension)),
    );
    setStatus('本地模型 · 有未保存调整');
  };

  const saveDraft = () => {
    const timestamp = new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
    setStatus(`模型草稿已记录 · ${timestamp} · 不写入数据库`);
  };

  return (
    <div className="studio-page character-page">
      <PageHeader
        eyebrow="人格引擎 / 角色模型 / 三国秘境"
        title="诸葛亮 · 人格向量"
        description="人物内容只用于识别，核心工作面聚焦 8 维人格向量、模型解释、版本与验证状态。"
        actions={
          <>
            <StatusChip tone="warning">Draft Model / Prototype</StatusChip>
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
        <span>Model ID: sanguo-zhuge-liang-v01</span>
        <strong>{status}</strong>
      </div>

      <section aria-label="诸葛亮角色模型编辑器" className="character-workbench">
        <aside className="identity-inspector">
          <div className="workbench-panel-heading">
            <div>
              <span>IDENTITY CONTENT</span>
              <h2>人物内容（只读）</h2>
            </div>
            <StatusChip>识别辅助</StatusChip>
          </div>

          <div className="identity-inspector__visual">
            <Image
              alt="诸葛亮 Luminous Relief 正式人物资产"
              fill
              priority
              sizes="280px"
              src={zhugeLiangImage}
            />
          </div>

          <div className="identity-inspector__copy">
            <span>三国秘境 / 军师</span>
            <h2>诸葛亮</h2>
            <p>远见、克制、谋略、长期判断</p>
          </div>

          <dl className="identity-metadata">
            <div>
              <dt>世界</dt>
              <dd>三国秘境</dd>
            </div>
            <div>
              <dt>内容状态</dt>
              <dd>Gate 1B 已锁定</dd>
            </div>
            <div>
              <dt>模型版本</dt>
              <dd>v0.1 Prototype</dd>
            </div>
          </dl>
        </aside>

        <section className="vector-editor">
          <div className="workbench-panel-heading workbench-panel-heading--row">
            <div>
              <span>PERSONALITY VECTOR</span>
              <h2>人格向量矩阵</h2>
              <p className="vector-editor__legacy-label">8 维人格向量（本地状态）</p>
            </div>
            <span className="vector-editor__hint">0 — 100</span>
          </div>

          <div className="vector-grid">
            {dimensions.map((dimension) => (
              <DimensionSlider
                description={`${dimension.low} ↔ ${dimension.high}`}
                key={dimension.id}
                label={dimension.label}
                onChange={(value) => updateDimension(dimension.id, value)}
                value={dimension.value}
              />
            ))}
          </div>

          <label className="studio-field model-notes">
            <span>Model Notes / 为什么这样设置</span>
            <textarea
              onChange={(event) => {
                setNotes(event.currentTarget.value);
                setStatus('本地模型 · 有未保存调整');
              }}
              rows={4}
              value={notes}
            />
          </label>
        </section>

        <aside className="model-inspection-panel">
          <div className="workbench-panel-heading">
            <div>
              <span>INSPECTION</span>
              <h2>模型摘要</h2>
            </div>
          </div>

          <dl className="model-prototype-summary">
            <div>
              <dt>HIGH</dt>
              <dd>{strongestDimensions[0].label}</dd>
              <strong>{strongestDimensions[0].value}</strong>
            </div>
            <div>
              <dt>LOW</dt>
              <dd>{weakestDimension.label}</dd>
              <strong>{weakestDimension.value}</strong>
            </div>
            <div>
              <dt>MODEL HEALTH</dt>
              <dd>{modelHealth}</dd>
              <strong>14.2%</strong>
              <small>Distribution Snapshot · Fixed Prototype Data</small>
            </div>
          </dl>

          <div className="vector-emphasis">
            <span>当前高权重</span>
            <ol>
              {strongestDimensions.map((dimension, index) => (
                <li key={dimension.id}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <strong>{dimension.label}</strong>
                    <small>{dimension.value}</small>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="model-warning">
            <span>VALIDATION NOTE</span>
            <strong>与司马懿区分不足</strong>
            <p>需要在模型模拟器中检查行动秩序与压力节奏的重叠。</p>
          </div>

          <p className="prototype-boundary">LOCAL UI STATE · NO PERSONALITY ENGINE</p>
        </aside>
      </section>
    </div>
  );
}

import Link from 'next/link';
import { PageHeader, StatusChip } from './_components/studio-ui';

const drafts = [
  {
    title: '三国秘境',
    detail: '12 题 · 12 个角色',
    state: '设计校验',
    updated: '刚刚',
    tone: 'warning' as const,
  },
  {
    title: '山海经秘境',
    detail: '内容框架 · Sample',
    state: '内容草稿',
    updated: '昨天',
    tone: 'neutral' as const,
  },
  {
    title: 'RPG 职业',
    detail: '角色池 · Sample',
    state: '待补模型',
    updated: '3 天前',
    tone: 'neutral' as const,
  },
];

export default function StudioOverviewPage() {
  return (
    <div className="studio-page overview-page">
      <PageHeader
        eyebrow="工作空间 / 国内版 V1"
        title="Studio 总览"
        description="把内容生产、人格模型与上线前验证放在同一个可检查的工作面中。当前全部数据均为本地 Prototype。"
        actions={
          <Link className="studio-button studio-button--primary" href="/tests/three-kingdoms">
            继续当前工作
          </Link>
        }
      />

      <section aria-labelledby="current-work-title" className="overview-current">
        <div className="overview-current__main">
          <div className="section-kicker">CURRENT WORK / 01</div>
          <div className="overview-current__heading">
            <div>
              <h2 id="current-work-title">三国秘境</h2>
              <p>你在三国会是谁？</p>
            </div>
            <StatusChip tone="warning">设计校验</StatusChip>
          </div>

          <dl className="work-facts">
            <div>
              <dt>结构</dt>
              <dd>12 题</dd>
            </div>
            <div>
              <dt>角色池</dt>
              <dd>12 个角色</dd>
            </div>
            <div>
              <dt>模型版本</dt>
              <dd>v0.1 Prototype</dd>
            </div>
            <div>
              <dt>最后编辑</dt>
              <dd>Q2 / 人格权重</dd>
            </div>
          </dl>

          <div className="work-actions">
            <Link className="studio-button studio-button--primary" href="/tests/three-kingdoms">
              继续编辑三国秘境
            </Link>
            <Link className="studio-button" href="/characters/zhuge-liang">
              打开角色模型
            </Link>
          </div>
        </div>

        <aside aria-labelledby="model-health-title" className="model-health-panel">
          <div className="section-kicker">MODEL HEALTH</div>
          <div className="model-health-panel__heading">
            <h2 id="model-health-title">模型健康</h2>
            <strong>需要验证</strong>
          </div>
          <div className="health-metric">
            <span>角色覆盖度</span>
            <strong>92%</strong>
            <progress aria-label="角色覆盖度 92%" max="100" value="92" />
          </div>
          <div className="health-metric health-metric--split">
            <span>可达角色</span>
            <strong>11 / 12</strong>
          </div>
          <div className="risk-note">
            <span>待处理 / 01</span>
            <p>张飞命中率偏低，需要在发布前复核题目贡献。</p>
          </div>
          <Link className="text-link" href="/simulator">
            运行模型模拟
          </Link>
        </aside>
      </section>

      <section className="overview-grid">
        <div aria-labelledby="recent-drafts-title" className="studio-panel recent-drafts">
          <div className="panel-heading">
            <div>
              <div className="section-kicker">RECENT DRAFTS</div>
              <h2 id="recent-drafts-title">最近草稿</h2>
            </div>
            <span>3 项本地内容</span>
          </div>
          <div className="draft-table" role="table" aria-label="最近草稿">
            {drafts.map((draft) => (
              <div className="draft-row" key={draft.title} role="row">
                <div role="cell">
                  <strong>{draft.title}</strong>
                  <span>{draft.detail}</span>
                </div>
                <div role="cell">
                  <StatusChip tone={draft.tone}>{draft.state}</StatusChip>
                </div>
                <span role="cell">{draft.updated}</span>
              </div>
            ))}
          </div>
        </div>

        <aside aria-labelledby="review-queue-title" className="studio-panel review-queue">
          <div className="panel-heading">
            <div>
              <div className="section-kicker">REVIEW QUEUE</div>
              <h2 id="review-queue-title">等待处理</h2>
            </div>
            <span>Prototype</span>
          </div>
          <ol>
            <li>
              <span>01</span>
              <div>
                <strong>检查 Q3 区分度</strong>
                <p>最终结果贡献偏低</p>
              </div>
            </li>
            <li>
              <span>02</span>
              <div>
                <strong>复核诸葛亮模型</strong>
                <p>与司马懿距离过近</p>
              </div>
            </li>
            <li>
              <span>03</span>
              <div>
                <strong>完成桌面预览</strong>
                <p>校验 1024 宽度面板顺序</p>
              </div>
            </li>
          </ol>
        </aside>
      </section>
    </div>
  );
}

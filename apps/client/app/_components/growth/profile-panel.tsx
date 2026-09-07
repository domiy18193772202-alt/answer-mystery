import type { StageProfileV2 } from '@answer-mystery/domain/growth';
import { dimensionBehaviorTitleFor } from '../../_lib/dimension-copy';
import { dimensionLabel, profileConfidenceLabel } from '../../_lib/growth-client';
import { Eyebrow } from '../shared/client-ui';
import { ShareAction } from './share-action';

const coverageLabel: Record<StageProfileV2['profileConfidence'], string> = {
  LOW_OBSERVATION: '初步观察',
  GROWING: '逐渐清晰',
  MULTI_WORLD: '多世界交叉观察',
  ESTABLISHED: '较充分观察',
};
const consistencyLabel = {
  EVIDENCE_LOW: '跨情境证据仍少',
  CONSISTENT: '多个世界较一致',
  MIXED: '不同情境略有差异',
  CONTEXT_VARIATION: '不同情境差异明显',
} as const;
const stabilityLabel = {
  EVIDENCE_LOW: '复测证据仍少',
  STABLE: '不同阶段较稳定',
  CHANGING: '不同阶段存在变化',
  VARIABLE: '不同阶段变化较大',
} as const;

function signed(value: number) {
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}`;
}

export function ProfilePanel({ profile }: { profile: StageProfileV2 }) {
  const materialChanges = profile.dimensionChanges.filter(
    (change) => change.classification !== 'NO_MATERIAL_CHANGE',
  );
  const strongestClues = profile.globalDimensions
    .flatMap((dimension, index) =>
      dimension.value === null
        ? []
        : [
            {
              dimensionId: dimension.dimensionId,
              value: dimension.value,
              sourceIndex: index,
            },
          ],
    )
    .sort(
      (left, right) =>
        Math.abs(right.value - 50) - Math.abs(left.value - 50) ||
        left.sourceIndex - right.sourceIndex,
    )
    .slice(0, 3);
  return (
    <section className="growth-profile-panel gate8-profile" aria-labelledby="stage-profile-heading">
      <div className="growth-section-heading gate8-profile__heading">
        <div>
          <Eyebrow>当前阶段 / YOUR CURRENT CHAPTER</Eyebrow>
          <h2 id="stage-profile-heading">这是当前阶段的你</h2>
        </div>
        <div className="gate8-profile__actions">
          <span className="growth-confidence">
            {profileConfidenceLabel[profile.profileConfidence]}
          </span>
          <ShareAction target={{ kind: 'PROFILE' }} label="分享阶段画像" />
        </div>
      </div>
      <p>
        根据你目前完成的 {profile.exploredWorldCount} 个秘境、
        {profile.completedTestFamilyCount} 类测试，我们看到了一些正在形成的倾向。
        再次测试的旧结果仍会保留，但“当前的我”会参考同类测试里最近的一次。
      </p>

      <section className="gate8-profile-summary" aria-labelledby="gate8-profile-summary-title">
        <h3 id="gate8-profile-summary-title">目前最明显的几条线索</h3>
        {strongestClues.length ? (
          <ul>
            {strongestClues.map((clue) => (
              <li key={clue.dimensionId}>
                {dimensionBehaviorTitleFor(clue.dimensionId, clue.value)}
              </li>
            ))}
          </ul>
        ) : (
          <p>还没有足够的线索可以形成阶段总结。</p>
        )}
        <p>
          {profile.profileConfidence === 'LOW_OBSERVATION'
            ? '现在证据还不多。继续探索不同秘境后，我们再看看哪些倾向会反复出现。'
            : '这些是当前阶段反复出现得更明显的线索；新的探索仍可能补充不同侧面。'}
        </p>
      </section>

      <dl className="gate8-evidence-summary" aria-label="画像证据覆盖">
        <div>
          <dt>已探索世界</dt>
          <dd>{profile.exploredWorldCount}</dd>
        </div>
        <div>
          <dt>不同测试</dt>
          <dd>{profile.completedTestFamilyCount}</dd>
        </div>
        <div>
          <dt>历史完成</dt>
          <dd>{profile.completedTestCount}</dd>
        </div>
        <div>
          <dt>画像丰富程度</dt>
          <dd>{coverageLabel[profile.profileConfidence]}</dd>
        </div>
      </dl>

      <details className="gate8-profile-details">
        <summary>
          <span>查看 {profile.globalDimensions.length} 项详细倾向</span>
          <small>展开看当前数值与证据范围</small>
        </summary>
        <div className="growth-dimensions gate8-dimensions">
          {profile.globalDimensions.map((dimension) => (
            <article key={dimension.dimensionId}>
              <div>
                <span>{dimensionLabel[dimension.dimensionId] ?? dimension.dimensionId}</span>
                <strong>
                  {dimension.value === null ? '尚待观察' : `${Math.round(dimension.value)} / 100`}
                </strong>
              </div>
              {dimension.value === null ? (
                <span className="growth-empty-measure" />
              ) : (
                <meter
                  aria-label={`${dimensionLabel[dimension.dimensionId] ?? dimension.dimensionId}当前阶段观察值`}
                  min={0}
                  max={100}
                  value={dimension.value}
                />
              )}
              <small>
                {dimension.contributingWorldCount} 个世界 · {dimension.contributingTestFamilyCount}{' '}
                类测试 · {coverageLabel[dimension.coverageLevel]}
              </small>
              <span className="gate8-dimension-note">
                {consistencyLabel[dimension.crossWorldConsistency]}；
                {stabilityLabel[dimension.longitudinalStability]}
              </span>
            </article>
          ))}
        </div>
      </details>

      <div className="gate8-profile-insights">
        <section aria-labelledby="gate8-change-heading">
          <h3 id="gate8-change-heading">最近变化</h3>
          {!profile.previousProfileId ? (
            <p>这是你的第一份阶段记录。完成更多秘境或再次测试后，这里会开始出现可比较的变化。</p>
          ) : materialChanges.length ? (
            <ul>
              {materialChanges.map((change) => (
                <li key={change.dimensionId}>
                  <span>{dimensionLabel[change.dimensionId] ?? change.dimensionId}</span>
                  <strong>{signed(change.delta)}</strong>
                  <small>
                    {change.classification === 'NOTABLE_CHANGE' ? '较明显变化' : '小幅变化'}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p>与上一份阶段记录相比，目前没有足够明显、值得特别提示的变化。</p>
          )}
        </section>
        <section aria-labelledby="gate8-stable-heading">
          <h3 id="gate8-stable-heading">稳定倾向</h3>
          {profile.stableDimensionIds.length ? (
            <p>
              在已经探索的几个世界中，
              {profile.stableDimensionIds
                .map((dimensionId) => dimensionLabel[dimensionId] ?? dimensionId)
                .join('、')}
              多次呈现出较一致的信号。
            </p>
          ) : (
            <p>当前跨世界证据还比较少；继续探索后再观察哪些倾向会反复出现。</p>
          )}
        </section>
        <section aria-labelledby="gate8-context-heading">
          <h3 id="gate8-context-heading">情境差异</h3>
          {profile.contextVariationDimensionIds.length ? (
            <p>
              你在不同情境中的表现存在明显差异，尤其是
              {profile.contextVariationDimensionIds
                .map((dimensionId) => dimensionLabel[dimensionId] ?? dimensionId)
                .join('、')}
              。这不是系统“不知道你是谁”，而是不同世界留下了不同侧面的真实记录。
            </p>
          ) : (
            <p>目前还没有足够明显的跨情境差异；证据较少的部分仍会保持克制表达。</p>
          )}
        </section>
      </div>

      <details className="growth-provenance">
        <summary>这份阶段观察是怎样形成的？</summary>
        <p>
          系统会保留全部 {profile.sourceResultIds.length}{' '}
          份历史结果；同类测试只让最近一次参与当前观察，
          再让不同秘境以相同分量汇合。这里的数值描述的是当前阶段，不是永久标签、心理诊断或准确率概率。
        </p>
      </details>
    </section>
  );
}

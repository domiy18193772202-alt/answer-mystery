'use client';

import type { ResultProfileEvolutionResponse } from '@answer-mystery/schemas';
import { dimensionChangeDirectionFor } from '../../_lib/dimension-copy';
import { dimensionLabel, displayDate, useGrowthQuery } from '../../_lib/growth-client';

const changeLabel = {
  NO_MATERIAL_CHANGE: '变化很小',
  SMALL_CHANGE: '小幅变化',
  NOTABLE_CHANGE: '较明显变化',
} as const;

function largestChangesFirst<T extends { readonly delta: number }>(changes: readonly T[]): T[] {
  return changes
    .map((change, sourceIndex) => ({ change, sourceIndex }))
    .sort(
      (left, right) =>
        Math.abs(right.change.delta) - Math.abs(left.change.delta) ||
        left.sourceIndex - right.sourceIndex,
    )
    .map(({ change }) => change);
}

export function ResultEvolutionPanel({ attemptId }: { attemptId: string }) {
  const state = useGrowthQuery<ResultProfileEvolutionResponse>(
    `/api/me/results/${encodeURIComponent(attemptId)}/evolution`,
  );
  if (state.loading)
    return (
      <section className="gate8-evolution" aria-live="polite">
        <h2>正在对照长期档案…</h2>
      </section>
    );
  if (state.error || !state.data)
    return (
      <section className="gate8-evolution" role="status">
        <h2>长期档案对照暂不可用</h2>
        <p>{state.error ?? '本次结果本身仍完整保留。'}</p>
      </section>
    );
  const evolution = state.data;
  const retake = evolution.retake;
  const materialLongTerm = evolution.longTermDimensionChanges.filter(
    (change) => change.classification !== 'NO_MATERIAL_CHANGE',
  );
  const rankedRetakeChanges = retake ? largestChangesFirst(retake.dimensionDeltas) : [];
  const priorityRetakeChanges = rankedRetakeChanges.slice(0, 3);
  const rankedLongTermChanges = largestChangesFirst(materialLongTerm);
  return (
    <section className="gate8-evolution" aria-labelledby={`evolution-${attemptId}`}>
      <div className="growth-section-heading">
        <div>
          <span className="eyebrow">阶段记录 / EVOLUTION</span>
          <h2 id={`evolution-${attemptId}`}>
            {retake ? '与你上次相比' : '这次为长期档案新增了什么'}
          </h2>
        </div>
        {evolution.checkpointProfileId ? <span>已记录这次阶段观察</span> : null}
      </div>

      {retake ? (
        <div className="gate8-retake">
          <div className="gate8-retake__characters" aria-label="前后两次身份">
            <article>
              <small>上一次 · {displayDate(retake.previousCompletedAt)}</small>
              <strong>{retake.previousCharacter.displayName}</strong>
            </article>
            <span aria-hidden="true">→</span>
            <article>
              <small>这一次 · {displayDate(retake.currentCompletedAt)}</small>
              <strong>{retake.currentCharacter.displayName}</strong>
            </article>
          </div>
          <div>
            <h3>最值得注意的 {priorityRetakeChanges.length} 项变化</h3>
            <p>这里只比较同一类测试的前后两次结果；两次当时的内容与结果都会分别保留。</p>
            {priorityRetakeChanges.length ? (
              <>
                <ul className="gate8-delta-list gate8-delta-list--priority">
                  {priorityRetakeChanges.map((delta) => (
                    <li key={`${delta.scope}:${delta.dimensionId}`}>
                      <span>
                        {dimensionLabel[delta.dimensionId] ?? '一项行动倾向'}
                        <small>
                          {delta.scope === 'global' ? '跨秘境倾向' : '这个秘境里的倾向'} ·{' '}
                          {changeLabel[delta.classification]}
                        </small>
                      </span>
                      <strong>{dimensionChangeDirectionFor(delta.dimensionId, delta.delta)}</strong>
                    </li>
                  ))}
                </ul>
                {rankedRetakeChanges.length > 3 ? (
                  <details className="gate8-change-details">
                    <summary>查看全部变化</summary>
                    <ul className="gate8-delta-list">
                      {rankedRetakeChanges.map((delta) => (
                        <li key={`${delta.scope}:${delta.dimensionId}`}>
                          <span>
                            {dimensionLabel[delta.dimensionId] ?? '一项行动倾向'}
                            <small>
                              {delta.scope === 'global' ? '跨秘境倾向' : '这个秘境里的倾向'} ·{' '}
                              {changeLabel[delta.classification]}
                            </small>
                          </span>
                          <strong>
                            {dimensionChangeDirectionFor(delta.dimensionId, delta.delta)}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </>
            ) : (
              <p>两次结果没有共同测得、可直接比较的维度。</p>
            )}
          </div>
        </div>
      ) : (
        <p>
          这是你的第一条阶段记录。以后再次测试时，我们会告诉你哪些倾向发生了变化，哪些一直比较稳定。
        </p>
      )}

      <details className="gate8-long-term-impact">
        <summary>查看这次如何影响长期档案</summary>
        {!evolution.checkpointProfileId || evolution.longTermChange === null ? (
          <p>这条历史结果早于阶段变化记录功能；系统不会用今天的档案冒充当时并不存在的影响。</p>
        ) : rankedLongTermChanges.length ? (
          <>
            <p>单次测试和长期档案记录的侧重点并不完全相同。以下按变化幅度排列：</p>
            <ul className="gate8-delta-list">
              {rankedLongTermChanges.map((change) => (
                <li key={change.dimensionId}>
                  <span>
                    {dimensionLabel[change.dimensionId] ?? '一项行动倾向'}
                    <small>{changeLabel[change.classification]}</small>
                  </span>
                  <strong>{dimensionChangeDirectionFor(change.dimensionId, change.delta)}</strong>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>
            这次结果已进入长期档案，但汇合不同秘境后的变化还不够明显；历史结果与阶段记录仍会完整保留。
          </p>
        )}
      </details>
    </section>
  );
}

import type { StageProfile } from '@answer-mystery/domain/growth';
import { dimensionLabel, profileConfidenceLabel } from '../../_lib/growth-client';
import { Eyebrow } from '../shared/client-ui';

export function ProfilePanel({ profile }: { profile: StageProfile }) {
  return (
    <section className="growth-profile-panel" aria-labelledby="stage-profile-heading">
      <div className="growth-section-heading">
        <div>
          <Eyebrow>当前阶段 / YOUR CURRENT CHAPTER</Eyebrow>
          <h2 id="stage-profile-heading">这是当前阶段的你</h2>
        </div>
        <span className="growth-confidence">
          {profileConfidenceLabel[profile.profileConfidence]}
        </span>
      </div>
      <p>
        来自你真实完成的 {profile.completedTestCount}{' '}
        次探索。它是阶段观察，不是永久标签，也不是心理诊断。
      </p>
      <div className="growth-dimensions">
        {profile.globalDimensions.map((dimension) => (
          <div key={dimension.dimensionId}>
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
                aria-label={`${dimensionLabel[dimension.dimensionId]}观察值`}
                min={0}
                max={100}
                value={dimension.value}
              />
            )}
            <small>{dimension.observationCount} 次有效观察</small>
          </div>
        ))}
      </div>
      <div className="growth-trend">
        <h3>近期变化</h3>
        {profile.trendAvailability === 'TREND_NOT_ENOUGH_DATA' ? (
          <p>
            暂无足够历史判断变化。完成至少 6 次探索，并在不同日期留下观察后，再回看此刻与先前的你。
          </p>
        ) : (
          <>
            <p>最近三次与此前三次的观察差值，不代表能力高低。</p>
            <ul>
              {profile.globalDimensions
                .filter((dimension) => dimension.recentDelta !== null)
                .map((dimension) => (
                  <li key={dimension.dimensionId}>
                    {dimensionLabel[dimension.dimensionId]}{' '}
                    <strong>
                      {dimension.recentDelta! > 0 ? '+' : ''}
                      {dimension.recentDelta!.toFixed(1)}
                    </strong>
                  </li>
                ))}
            </ul>
          </>
        )}
      </div>
      <details className="growth-provenance">
        <summary>这份画像从何而来？</summary>
        <p>
          只对已完成结果中真实测得的全局维度做等权平均，未测维度不参与。共{' '}
          {profile.sourceResultIds.length} 份结果、{profile.dimensionObservationCount}{' '}
          个有效维度观察；内容更新不会重算你的历史结果。
        </p>
      </details>
    </section>
  );
}

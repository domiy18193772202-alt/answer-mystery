'use client';

import type { HistoricalResultView } from '@answer-mystery/schemas';
import { displayDate, useGrowthQuery } from '../../_lib/growth-client';
import { archivedResultVisual, type RuntimeWorld } from '../../_lib/published-client';
import { CharacterResultDetails } from '../result/character-result-details';
import { roundResultSimilarity } from '../result/result-experience-projection';
import { Topbar } from '../navigation/client-chrome';
import { Eyebrow, SecondaryCTA, TraitRow } from '../shared/client-ui';
import { ResultEvolutionPanel } from './result-evolution-panel';
import { ShareAction } from './share-action';

export function HistoricalResultScreen({
  attemptId,
  worlds,
  onNavigate,
}: {
  attemptId: string;
  worlds: readonly RuntimeWorld[];
  onNavigate: (path: string) => void;
}) {
  const state = useGrowthQuery<HistoricalResultView>(
    `/api/me/results/${encodeURIComponent(attemptId)}`,
  );
  const view = state.data;
  const world = worlds.find(
    (entry) => entry.id === view?.worldId || entry.slug === view?.worldSlug,
  );
  const visual = view
    ? archivedResultVisual(
        view.result.characterId,
        view.result.displayName,
        view.worldSlug,
        view.worldName,
        view.result.portraitAsset,
      )
    : null;
  return (
    <div className="page-frame growth-page gate8-historical-result">
      <Topbar light meta="我的档案 / 历史结果" onHome={() => onNavigate('/')} />
      <main id="main-content">
        {state.loading ? (
          <section className="archive-state" aria-live="polite">
            <h1>正在读取当时的结果…</h1>
          </section>
        ) : state.error || !view || !visual ? (
          <section className="archive-state" role="alert">
            <h1>这份历史结果暂时无法读取</h1>
            <p>{state.error ?? '它可能不属于当前档案。'}</p>
            <SecondaryCTA onClick={() => onNavigate('/my-mystery/timeline')}>
              返回时间线
            </SecondaryCTA>
          </section>
        ) : (
          <>
            <header className="gate8-historical-result__header">
              <div>
                <Eyebrow>
                  {view.worldName} · {displayDate(view.completedAt)} · 当时保存的结果
                </Eyebrow>
                <h1>{view.result.displayName}</h1>
                <p>{view.result.oneLineResult}</p>
                <small>
                  {view.testName}
                  {view.claimedFromGuest ? ' · 注册后自动保存到档案' : ''}
                </small>
              </div>
              <div
                className="gate8-historical-result__art"
                role="img"
                aria-label={visual.imageAlt}
                style={{ backgroundImage: `url(${visual.image})` }}
              />
            </header>
            <section className="gate8-historical-result__identity" aria-label="当时的身份结果">
              <div>
                <span>当时的契合度</span>
                <strong>{roundResultSimilarity(view.result.displaySimilarity)}%</strong>
              </div>
              <TraitRow traits={view.result.fourKeywords} />
            </section>
            {view.result.experience ? (
              <CharacterResultDetails experience={view.result.experience} />
            ) : null}
            <ResultEvolutionPanel attemptId={attemptId} />
            <details className="growth-provenance">
              <summary>关于这份历史结果</summary>
              <p>
                这里展示的是你当时完成测试时保存的内容。以后即使测试内容更新，这份结果也不会被重新解释或覆盖。
              </p>
            </details>
            <section className="gate8-historical-result__actions">
              <ShareAction target={{ kind: 'RESULT', attemptId }} label="分享当时的结果" />
              <SecondaryCTA onClick={() => onNavigate('/my-mystery/timeline')}>
                返回时间线
              </SecondaryCTA>
              <SecondaryCTA onClick={() => onNavigate(world?.path ?? '/worlds')}>
                再看这个世界
              </SecondaryCTA>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

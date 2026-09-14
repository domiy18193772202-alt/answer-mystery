import Image from 'next/image';
import type { ReactNode } from 'react';
import type { ResultExperienceSnapshot } from '@answer-mystery/domain';
import {
  buildResultExperienceProjection,
  productizeResultSourceNote,
} from './result-experience-projection';
import { productionSafeCharacterAsset } from '../../_lib/production-character-assets';

const lensLabels: Readonly<Record<string, string>> = {
  historical: '历史资料',
  'romance-literature': '文学形象',
  mythological: '神话叙事',
  'religious-literary': '古典小说中的宗教形象',
  'official-game-lore': '官方公开角色设定',
  'original-fiction': '答案秘境原创履历',
  'mixed-with-notes': '多种公开资料',
};

interface ResultExperienceSectionProps {
  readonly experience: ResultExperienceSnapshot;
}

export function ResultWhyMatch({ experience }: ResultExperienceSectionProps) {
  const projection = buildResultExperienceProjection(experience);
  const characterName = experience.characterProfile.displayName;
  return (
    <section className="profile-evidence" aria-labelledby="match-evidence-title">
      <p className="profile-kicker">从你的真实选择出发</p>
      <h2 id="match-evidence-title">为什么你像{characterName}</h2>
      <p className="result-section-intro">
        这里挑出三条最能解释结果的线索。它们描述的是这次选择中呈现的倾向，不是对你的定论。
      </p>
      <div className="evidence-list">
        {projection.why.map((item, index) => (
          <article key={item.id}>
            <span className="result-evidence-index">{String(index + 1).padStart(2, '0')}</span>
            <h3>{item.title}</h3>
            <p>{item.explanation}</p>
            <details>
              <summary>看看哪些选择形成了这个判断</summary>
              <dl className="answer-evidence">
                <div>
                  <dt>问题</dt>
                  <dd>{item.questionPrompt}</dd>
                </div>
                <div>
                  <dt>你的选择</dt>
                  <dd>{item.answerLabel}</dd>
                </div>
                <div>
                  <dt>这体现了什么</dt>
                  <dd>{item.answerTendency}</dd>
                </div>
              </dl>
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}

export function ResultDifferences({ experience }: ResultExperienceSectionProps) {
  const projection = buildResultExperienceProjection(experience);
  const characterName = experience.characterProfile.displayName;
  return (
    <section className="profile-contrast" aria-labelledby="contrast-evidence-title">
      <p className="profile-kicker">相似，也保留你自己的方式</p>
      <h2 id="contrast-evidence-title">你和{characterName}哪里不太一样</h2>
      <p className="result-section-intro">
        相似不等于完全一样。下面只比较处理情境的方式，没有高下之分。
      </p>
      <div className="difference-list">
        {projection.differences.map((item) => (
          <article key={item.id}>
            <h3>{item.title}</h3>
            <p>{item.explanation}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function ResultRelatedCharacters({ experience }: ResultExperienceSectionProps) {
  const projection = buildResultExperienceProjection(experience);
  return (
    <section className="profile-related" aria-labelledby="related-characters-title">
      <p className="profile-kicker">同一份回答里的其他相近可能</p>
      <h2 id="related-characters-title">与你相近的另外几位</h2>
      <div className="related-character-grid">
        {projection.relatedCharacters.map((character) => {
          const portraitAsset = character.portraitAsset?.startsWith('/assets/')
            ? productionSafeCharacterAsset(character.portraitAsset)
            : null;
          return (
            <article key={character.id}>
              {portraitAsset ? (
                <Image
                  src={portraitAsset}
                  alt={`${character.displayName}人物图`}
                  width={480}
                  height={600}
                  unoptimized
                />
              ) : (
                <div
                  className="related-art-pending"
                  aria-label={`${character.displayName}人物图暂未展示`}
                >
                  <span aria-hidden="true">◇</span>
                </div>
              )}
              <div className="related-character-copy">
                <p>{character.similarity}% 相近</p>
                <h3>{character.displayName}</h3>
                <span>{character.reason}</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function ResultAdvancedAnalysis({
  experience,
  children,
}: ResultExperienceSectionProps & { readonly children?: ReactNode }) {
  const profile = experience.characterProfile;
  const projection = buildResultExperienceProjection(experience);
  return (
    <section className="profile-advanced" aria-labelledby="advanced-analysis-title">
      <details>
        <summary>
          <span id="advanced-analysis-title">查看更详细的分析依据</span>
          <small>人物档案、更多倾向与来源说明</small>
        </summary>
        <div className="advanced-analysis-content">
          <section className="profile-biography" aria-labelledby="character-biography-title">
            <p className="profile-kicker">人物档案 · {lensLabels[profile.sourceLens]}</p>
            <h2 id="character-biography-title">{profile.identityLine}</h2>
            <p className="profile-lead">{profile.biographySummary}</p>
            <ul className="profile-trait-list" aria-label="人物特点">
              {profile.traits.slice(0, 4).map((trait) => (
                <li key={trait}>{trait}</li>
              ))}
            </ul>
            <h3>两个代表片段</h3>
            <ol className="character-events">
              {profile.representativeEvents.slice(0, 2).map((event, index) => (
                <li key={event.title}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <h4>{event.title}</h4>
                    <p>{event.description}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="profile-three-columns">
              {[
                ['优势', profile.strengths.slice(0, 3)],
                ['需要留意', profile.blindSpots.slice(0, 3)],
                ['看重什么', profile.values.slice(0, 3)],
              ].map(([title, items]) => (
                <section key={title as string}>
                  <h3>{title}</h3>
                  <ul>
                    {(items as readonly string[]).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </section>

          <section
            className="qualitative-tendencies"
            aria-labelledby="qualitative-tendencies-title"
          >
            <h3 id="qualitative-tendencies-title">这次回答还呈现了哪些倾向</h3>
            <p>这里只用普通语言描述方向，不把内部计算数值当作对你的精确测量。</p>
            <dl>
              {projection.tendencies.map((item) => (
                <div key={item.id}>
                  <dt>{item.label}</dt>
                  <dd>{item.tendency}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="profile-source-notes" aria-labelledby="profile-source-title">
            <h3 id="profile-source-title">人物来源与说明</h3>
            {profile.sourceLens === 'official-game-lore' ? (
              <p className="fan-creation-notice">
                这是基于官方公开角色设定的趣味映射，不代表官方合作或心理测量。
              </p>
            ) : null}
            {profile.sourceNotes.map((source) => (
              <p key={source.reference}>
                {source.url ? (
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.reference}
                  </a>
                ) : (
                  <strong>{source.reference}</strong>
                )}{' '}
                · {productizeResultSourceNote(source.note)}
              </p>
            ))}
            <p>人物特点与相似倾向来自趣味角色映射，不用于判断性别、道德、智力或临床状态。</p>
            <a className="text-action" href="/my-mystery">
              查看我的阶段记录
            </a>
            <a className="text-action" href="/worlds">
              去另一个世界继续探索
            </a>
          </section>
          {children}
        </div>
      </details>
    </section>
  );
}

/** Historical results reuse the same user-facing projection over their frozen result data. */
export function CharacterResultDetails({ experience }: ResultExperienceSectionProps) {
  return (
    <div
      className="character-result-details"
      data-character-id={experience.characterProfile.characterId}
    >
      <ResultWhyMatch experience={experience} />
      <ResultDifferences experience={experience} />
      <ResultRelatedCharacters experience={experience} />
      <ResultAdvancedAnalysis experience={experience} />
    </div>
  );
}

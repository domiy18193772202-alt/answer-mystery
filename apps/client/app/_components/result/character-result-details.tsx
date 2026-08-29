import Image from 'next/image';
import type { ResultExperienceSnapshot } from '@answer-mystery/domain';

const lensLabels: Readonly<Record<string, string>> = {
  historical: '历史资料',
  'romance-literature': '文学形象',
  mythological: '神话叙事',
  'religious-literary': '古典小说中的宗教形象',
  'official-game-lore': '官方游戏设定',
  'original-fiction': '答案秘境原创履历',
  'mixed-with-notes': '多来源，详见说明',
};

/** Also rendered by Studio's scored preview. Receives an Engine-backed immutable snapshot only. */
export function CharacterResultDetails({ experience }: { experience: ResultExperienceSnapshot }) {
  const profile = experience.characterProfile;
  return (
    <div className="character-result-details" data-character-id={profile.characterId}>
      <section className="profile-biography" aria-labelledby="character-biography-title">
        <p className="profile-kicker">人物档案 · {lensLabels[profile.sourceLens]}</p>
        <h2 id="character-biography-title">{profile.identityLine}</h2>
        <p className="profile-lead">{profile.biographySummary}</p>
        <dl className="profile-facts">
          <div>
            <dt>所属</dt>
            <dd>{profile.faction}</dd>
          </div>
          <div>
            <dt>身份类型</dt>
            <dd>{profile.speciesOrType}</dd>
          </div>
          <div>
            <dt>人物称号</dt>
            <dd>{profile.resultTitle}</dd>
          </div>
        </dl>
        <h3>留下这些事迹的人</h3>
        <ol className="character-events">
          {profile.representativeEvents.map((event, i) => (
            <li key={event.title}>
              <span>{String(i + 1).padStart(2, '0')}</span>
              <div>
                <h4>{event.title}</h4>
                <p>{event.description}</p>
                <small>{event.sourceReference}</small>
              </div>
            </li>
          ))}
        </ol>
        <div className="profile-three-columns">
          {[
            ['优势', profile.strengths],
            ['盲点', profile.blindSpots],
            ['珍视之物', profile.values],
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
        {profile.visualDirection.status === 'DRAFT_ART_SLOT' ? (
          <p role="note" className="art-slot-notice">
            DRAFT_ART_SLOT · 该人物的独立画面尚未就绪，当前不能视为人物美术验收通过。
          </p>
        ) : null}
        {profile.sourceLens === 'official-game-lore' ? (
          <p className="fan-creation-notice">
            王者荣耀官方公开设定的二创人格解读。角色与相关素材权益归其权利人；答案秘境并非官方产品，也不代表官方合作。当前素材用途为本地人工审阅，外部商业发布须另行确认。
          </p>
        ) : null}
      </section>
      <section className="profile-evidence" aria-labelledby="match-evidence-title">
        <p className="profile-kicker">从你的实际回答出发</p>
        <h2 id="match-evidence-title">为什么你像{profile.displayName}</h2>
        <div className="evidence-list">
          {experience.matchEvidence.map((item) => (
            <article key={item.dimensionId}>
              <header>
                <h3>{item.trait}</h3>
                <span>{item.label}</span>
              </header>
              <p>{item.explanation}</p>
              <div className="evidence-values">
                <span>本次 {item.userValue.toFixed(1)}</span>
                <span>人物 {item.characterValue.toFixed(1)}</span>
                <span>差值 {Math.abs(item.difference).toFixed(1)}</span>
              </div>
              <details>
                <summary>查看回答依据</summary>
                <p>{item.questionPrompt}</p>
                <blockquote>{item.answerLabel}</blockquote>
              </details>
            </article>
          ))}
        </div>
      </section>
      <section className="profile-contrast" aria-labelledby="contrast-evidence-title">
        <p className="profile-kicker">相似，仍保留距离</p>
        <h2 id="contrast-evidence-title">你和{profile.displayName}哪里不同</h2>
        {experience.contrastEvidence.map((item) => (
          <article key={item.dimensionId}>
            <h3>{item.label}</h3>
            <p>{item.explanation}</p>
            <small>
              本次 {item.userValue.toFixed(1)} / 人物 {item.characterValue.toFixed(1)} · 差值{' '}
              {Math.abs(item.difference).toFixed(1)}
            </small>
          </article>
        ))}
      </section>
      <section className="profile-vector" aria-labelledby="vector-comparison-title">
        <h2 id="vector-comparison-title">本次倾向与人物参照</h2>
        <p>数值来自本次 Engine；人物向量是内容作者的解释性设定，并非真实人物的心理测量。</p>
        <div className="vector-comparison">
          {experience.vectorComparison.map((item) => (
            <div key={item.dimensionId}>
              <strong>{item.label}</strong>
              <div>
                <meter
                  min={0}
                  max={100}
                  value={item.userValue}
                  aria-label={`${item.label}本次倾向`}
                />
                <span>
                  你 {item.userValue.toFixed(1)} · 人物 {item.characterValue.toFixed(1)}
                </span>
              </div>
            </div>
          ))}
        </div>
        <details className="raw-ranking-note">
          <summary>人物偏好与原始排序</summary>
          <p>
            {experience.preference === 'unrestricted'
              ? '本次没有限定人物性别。'
              : `本次明确偏好：${experience.preference === 'preferMale' ? '男性人物' : '女性人物'}。`}
            主展示人物位于原始排名第 {experience.selectedRawRank} 位；分数与距离没有因偏好改变。
          </p>
          {experience.preferenceDiagnostics.length ? (
            <p>{experience.preferenceDiagnostics.join('；')}</p>
          ) : null}
          <ol>
            {experience.rawTopMatches.map((match) => (
              <li key={match.characterId}>
                {match.characterId} · 距离 {match.distance.toFixed(3)} · 相似度{' '}
                {match.similarity.toFixed(3)}
              </li>
            ))}
          </ol>
        </details>
      </section>
      <section className="profile-related" aria-labelledby="related-characters-title">
        <h2 id="related-characters-title">与你相近的另外几位</h2>
        <p>取自本次原始排名，不是预先固定的推荐名单。</p>
        <div className="related-character-grid">
          {experience.relatedCharacters.map((character) => (
            <article key={character.characterId}>
              {character.portraitAsset?.startsWith('/assets/') ? (
                <Image
                  src={character.portraitAsset}
                  alt={character.displayName}
                  width={480}
                  height={600}
                  unoptimized
                />
              ) : (
                <p className="related-art-pending">独立画面待制作</p>
              )}
              <h3>{character.displayName}</h3>
              <p>{character.identityLine}</p>
              <small>相似度 {character.similarity.toFixed(1)}%</small>
            </article>
          ))}
        </div>
      </section>
      <section className="profile-source-notes">
        <details>
          <summary>人物来源与解读边界</summary>
          {profile.sourceNotes.map((source) => (
            <p key={source.reference}>
              {source.url ? (
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.reference}
                </a>
              ) : (
                <strong>{source.reference}</strong>
              )}{' '}
              · {source.note}
            </p>
          ))}
          <p>
            特点、优势、盲点和人格向量均为答案秘境的解释性标签。相似度不判断性别、道德、智力或临床状态。
          </p>
        </details>
        <p>保存后，本次全局八维可加入阶段画像；世界独有的局部维度不会混入跨世界平均。</p>
        <a className="text-action" href="/my-mystery">
          查看阶段画像
        </a>
        <a className="text-action" href="/worlds">
          去另一个世界，看看不同的你
        </a>
        <details>
          <summary>深入解读与报告预留</summary>
          <p>
            人物身份、事迹、匹配原因与差异已完整免费呈现。{profile.premiumHooks.join('；')}
            。深度报告仍遵守既有 Commerce 权益与真实交付状态。
          </p>
        </details>
      </section>
    </div>
  );
}

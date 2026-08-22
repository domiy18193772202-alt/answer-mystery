'use client';

import { Eyebrow, SecondaryCTA, TraitRow } from '../shared/client-ui';
import { Topbar } from '../navigation/client-chrome';
import { RESULT_IMAGE, RESULT_TRAITS, WORLDS } from '../client-contract';

export function CollectionScreen({ onHome, onWorlds }: { onHome: () => void; onWorlds: () => void }) {
  return (
    <div className="page-frame collection-page">
      <Topbar light meta="COLLECTION / 01" onHome={onHome} />
      <main id="main-content">
        <header className="collection-heading">
          <Eyebrow>身份图鉴 / IDENTITY ARCHIVE</Eyebrow>
          <h1>身份图鉴</h1>
          <p>已经遇见的身份，会在这里留下可回看的线索。</p>
        </header>
        <div className="collection-layout">
          <article aria-labelledby="collection-zhuge-liang" className="collection-identity">
            <div
              aria-label="诸葛亮边光层叠半剪影，羽扇与高冠清晰"
              className="collection-identity__image"
              role="img"
              style={{ backgroundImage: `url(${RESULT_IMAGE})` }}
            />
            <div className="collection-identity__veil" />
            <div className="collection-identity__copy">
              <Eyebrow>已获得身份 / 三国秘境</Eyebrow>
              <div className="collection-identity__heading">
                <h2 id="collection-zhuge-liang">诸葛亮</h2>
                <strong aria-label="契合度 87%">87%</strong>
              </div>
              <p>不是最先出手的人，却总在看更远的局。</p>
              <TraitRow traits={RESULT_TRAITS} />
            </div>
          </article>
          <div className="collection-summary">
            <section className="collection-ledger">
              <Eyebrow>探索进度 / ARCHIVE LEDGER</Eyebrow>
              <h2>1 个世界已留下身份线索</h2>
              <dl className="collection-stats">
                <div>
                  <dt>已获得身份</dt>
                  <dd>1</dd>
                </div>
                <div>
                  <dt>已探索世界</dt>
                  <dd>1 / 3</dd>
                </div>
                <div>
                  <dt>最近确认</dt>
                  <dd>三国秘境</dd>
                </div>
              </dl>
            </section>
            <section className="collection-unrevealed">
              <div
                aria-label={WORLDS.greek.imageAlt}
                className="collection-unrevealed__image"
                role="img"
                style={{ backgroundImage: `url(${WORLDS.greek.image})` }}
              />
              <div className="collection-unrevealed__copy">
                <Eyebrow>未揭晓身份</Eyebrow>
                <h2>新的身份仍在门后</h2>
                <p>继续完成世界后，下一位身份会在这里显现。</p>
                <SecondaryCTA onClick={onWorlds}>去发现世界</SecondaryCTA>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

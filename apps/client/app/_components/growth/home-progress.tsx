'use client';
import {
  type ProfileResponse,
  profileConfidenceLabel,
  useGrowthQuery,
} from '../../_lib/growth-client';
import { Eyebrow, SecondaryCTA } from '../shared/client-ui';

export function HomeProgress({ onNavigate }: { onNavigate: (path: string) => void }) {
  const state = useGrowthQuery<ProfileResponse>('/api/me/profile');
  const profile = state.data?.profile;
  return (
    <section className="growth-home-progress" aria-labelledby="home-progress-title">
      <div>
        <Eyebrow>我的秘境 / 一次次发现，慢慢成形</Eyebrow>
        <h2 id="home-progress-title">
          不同世界的你，
          <br />
          在这里汇成一段旅程。
        </h2>
        <p>先体验，后保存。身份、探索记录与阶段变化，来自你真正做过的选择。</p>
      </div>
      <div className="growth-home-progress__value">
        {state.error ? (
          <>
            <p role="alert">{state.error}</p>
            <SecondaryCTA onClick={state.retry}>重新读取进度</SecondaryCTA>
          </>
        ) : profile && profile.completedTestCount > 0 ? (
          <>
            <span>{profileConfidenceLabel[profile.profileConfidence]}</span>
            <strong>
              {profile.exploredWorldCount} 个世界 · {profile.completedTestCount} 次探索
            </strong>
            <p>最近的身份：{profile.recentIdentities[0]?.displayName}</p>
            <SecondaryCTA onClick={() => onNavigate('/my-mystery')}>回到我的秘境</SecondaryCTA>
          </>
        ) : (
          <>
            <span>{state.loading ? '正在读取你的旅程…' : '从一个真实的选择开始'}</span>
            <strong>
              先发现一个身份
              <br />
              再看见不同侧面的自己
            </strong>
            <SecondaryCTA onClick={() => onNavigate('/worlds')}>选择下一个世界</SecondaryCTA>
          </>
        )}
      </div>
    </section>
  );
}

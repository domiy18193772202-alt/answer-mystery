import type { PublicEntryState } from './_server/public-entry';

export default function ClosedLaunch({ state }: { state: Exclude<PublicEntryState, 'OPEN'> }) {
  return (
    <main
      style={{
        minHeight: '100svh',
        display: 'grid',
        placeItems: 'center',
        padding: '32px 24px',
        background: '#f6f3ed',
        color: '#283a35',
      }}
    >
      <section style={{ maxWidth: 480, textAlign: 'center', lineHeight: 1.8 }}>
        <p style={{ letterSpacing: '0.16em', fontSize: 14 }}>答案秘境</p>
        <h1 style={{ fontSize: 32, fontWeight: 600 }}>
          {state === 'CLOSED' ? '尚未开放' : '暂时无法进入'}
        </h1>
        <p>
          {state === 'CLOSED' ? '秘境内容正在准备中，请稍后再来。' : '服务暂时不可用，请稍后再试。'}
        </p>
      </section>
    </main>
  );
}

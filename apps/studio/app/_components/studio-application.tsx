'use client';

import { usePathname } from 'next/navigation';
import {
  AssetsView,
  DataView,
  DimensionsView,
  OverviewView,
  QuestionsView,
  TestsView,
  WorldsView,
} from './studio-content-views';
import { CharactersView, CharacterMatrixView } from './character-live-views';
import {
  AuditView,
  CommercialView,
  PublicationsView,
  SimulatorView,
  ValidationView,
} from './studio-engine-system-views';
import { StudioLiveProvider, useStudioLive } from './studio-live-context';
import { StudioShell } from './studio-shell';
import { TestEditorView } from './test-editor-live';
import { ContentPackView, PortfolioView } from './studio-portfolio-views';
import { OperationsView } from './studio-operations-view';
import { WorldExperiencePreview } from './world-experience-preview';

export function StudioApplication() {
  return (
    <StudioLiveProvider>
      <StudioApplicationState />
    </StudioLiveProvider>
  );
}

function StudioApplicationState() {
  const pathname = usePathname();
  const { loading, authenticated, login, status } = useStudioLive();
  if (loading)
    return (
      <div className="studio-boot">
        <span>ANSWER MYSTERY / STUDIO</span>
        <strong>正在连接本地 PostgreSQL…</strong>
      </div>
    );
  if (!authenticated)
    return (
      <main className="studio-login">
        <div className="studio-login__visual" aria-hidden="true" />
        <section>
          <span>ANSWER MYSTERY / STUDIO</span>
          <h1>内容生产工作台</h1>
          <p>
            Mock Studio Admin 仅在 development / test 由服务端开放。角色由服务端固定，session 使用
            HttpOnly Cookie；生产环境没有正式 Provider 时会关闭入口。
          </p>
          <dl>
            <div>
              <dt>存储</dt>
              <dd>PostgreSQL</dd>
            </div>
            <div>
              <dt>边界</dt>
              <dd>Local / Test only</dd>
            </div>
            <div>
              <dt>权限</dt>
              <dd>Server-controlled RBAC</dd>
            </div>
          </dl>
          <button
            className="studio-button studio-button--primary"
            disabled={status.state === 'saving'}
            onClick={() => void login()}
            type="button"
          >
            {status.state === 'saving' ? '正在登录…' : '使用开发管理员登录'}
          </button>
          {status.state === 'error' ? (
            <p className="login-error" role="alert">
              {status.message}
            </p>
          ) : null}
        </section>
      </main>
    );
  return (
    <StudioShell>
      <RouteView pathname={pathname} />
    </StudioShell>
  );
}

function RouteView({ pathname }: { readonly pathname: string }) {
  const parts = pathname.split('/').filter(Boolean);
  if (pathname === '/') return <OverviewView />;
  if (pathname === '/portfolio') return <PortfolioView />;
  if (pathname === '/content-packs') return <ContentPackView />;
  if (pathname === '/worlds') return <WorldsView />;
  if (pathname === '/tests') return <TestsView />;
  if (parts[0] === 'tests' && parts[1])
    return <TestEditorView routeSlug={decodeURIComponent(parts[1])} />;
  if (pathname === '/questions') return <QuestionsView />;
  if (pathname === '/characters') return <CharactersView />;
  if (parts[0] === 'characters' && parts[1])
    return <CharactersView selectedId={decodeURIComponent(parts[1])} />;
  if (pathname === '/assets') return <AssetsView />;
  if (pathname === '/dimensions') return <DimensionsView />;
  if (pathname === '/matrix') return <CharacterMatrixView />;
  if (pathname === '/simulator') return <SimulatorView />;
  if (pathname === '/experience-preview') return <WorldExperiencePreview />;
  if (pathname === '/validation') return <ValidationView />;
  if (pathname === '/commercial') return <CommercialView />;
  if (pathname === '/data') return <DataView />;
  if (pathname === '/publications') return <PublicationsView />;
  if (pathname === '/audit') return <AuditView />;
  if (
    pathname === '/growth' ||
    pathname === '/commerce' ||
    pathname === '/analytics' ||
    pathname === '/profiles'
  )
    return (
      <OperationsView
        key={pathname}
        section={pathname.slice(1) as 'growth' | 'commerce' | 'analytics' | 'profiles'}
      />
    );
  return (
    <div className="studio-page">
      <span className="section-kicker">NOT FOUND</span>
      <h1>这个 Studio 页面不存在</h1>
    </div>
  );
}

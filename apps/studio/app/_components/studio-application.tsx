'use client';

import { hasPermission, routePermission } from '@answer-mystery/domain/studio-authoring';
import { AdminGovernanceView } from './studio-admin-governance-view';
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
import { ContentCenterView, ContentWorkflowView, SystemHubView } from './studio-product-views';
import { UserDetailView, UserDirectoryView } from './studio-user-views';

export function StudioApplication() {
  return (
    <StudioLiveProvider>
      <StudioApplicationState />
    </StudioLiveProvider>
  );
}

function StudioApplicationState() {
  const pathname = usePathname();
  const { loading, authenticated, login, status, data } = useStudioLive();
  if (loading)
    return (
      <div className="studio-boot">
        <span>答案秘境 / 运营后台</span>
        <strong>正在连接本地复审数据…</strong>
      </div>
    );
  if (!authenticated)
    return (
      <main className="studio-login">
        <div className="studio-login__visual" aria-hidden="true" />
        <section>
          <span>答案秘境 / 运营后台</span>
          <h1>内容与用户运营工作台</h1>
          <p>
            在这里管理秘境内容、了解用户探索过程并检查运营数据。当前入口仅用于本地人工审阅，
            不连接真实支付或短信，也不会直接发布到正式环境。
          </p>
          <dl>
            <div>
              <dt>内容</dt>
              <dd>连续生产流程</dd>
            </div>
            <div>
              <dt>用户</dt>
              <dd>本地测试生命周期</dd>
            </div>
            <div>
              <dt>安全</dt>
              <dd>本地审阅专用</dd>
            </div>
          </dl>
          <button
            className="studio-button studio-button--primary"
            disabled={status.state === 'saving'}
            onClick={() => void login()}
            type="button"
          >
            {status.state === 'saving' ? '正在进入工作台…' : '进入本地审阅工作台'}
          </button>
          {status.state === 'error' ? (
            <div className="login-error" role="alert">
              <p>{status.message}</p>
              <small>请确认本地数据服务已经启动，然后重新进入。</small>
            </div>
          ) : null}
        </section>
      </main>
    );
  const permission = routePermission(pathname);
  const allowed =
    !permission ||
    (!!data && hasPermission(data.actor, permission.resource, permission.action, permission.scope));
  return (
    <StudioShell>
      {allowed ? (
        <RouteView pathname={pathname} />
      ) : (
        <section className="studio-panel" role="alert">
          <h1>无权限访问</h1>
          <p>当前角色没有访问此模块的权限，请联系 Owner。</p>
        </section>
      )}
    </StudioShell>
  );
}

function RouteView({ pathname }: { readonly pathname: string }) {
  const parts = pathname.split('/').filter(Boolean);
  if (pathname === '/system/admins' || pathname === '/system/roles')
    return <AdminGovernanceView mode={pathname.endsWith('roles') ? 'roles' : 'admins'} />;
  if (pathname === '/') return <OverviewView />;
  if (pathname === '/content') return <ContentCenterView />;
  if (parts[0] === 'content' && parts[1])
    return (
      <ContentWorkflowView
        routeSlug={decodeURIComponent(parts[1])}
        routeStep={parts[2] ? decodeURIComponent(parts[2]) : undefined}
      />
    );
  if (pathname === '/users') return <UserDirectoryView />;
  if (parts[0] === 'users' && parts[1] && parts[2])
    return (
      <UserDetailView
        key={`${parts[1]}:${parts[2]}`}
        ownerKind={decodeURIComponent(parts[1])}
        ownerId={decodeURIComponent(parts[2])}
      />
    );
  if (pathname === '/system') return <SystemHubView />;
  if (pathname === '/system/content-data') return <DataView />;
  if (pathname === '/system/content-import') return <ContentPackView />;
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
  if (pathname === '/data') return <OperationsView section="analytics" />;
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
      <h1>这个运营后台页面不存在</h1>
    </div>
  );
}

'use client';

import { hasPermission, routePermission } from '@answer-mystery/domain/studio-authoring';
import { AdminGovernanceView } from './studio-admin-governance-view';
import { usePathname } from 'next/navigation';
import {
  AssetsView,
  DataView,
  DimensionsView,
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
import { OperationsCockpit, BusinessAreaView } from './studio-business-views';
import {
  ContentWorkbench,
  MembershipWorkspace,
  SalePlanWorkspace,
  User360Workspace,
  SearchResultsView,
  PublicationReview,
} from './studio-local-preview-views';
import { SupportWorkspace } from './studio-support-workspace';
import { TransactionWorkspace } from './studio-transaction-preview';

export function StudioApplication() {
  return (
    <StudioLiveProvider>
      <StudioApplicationState />
    </StudioLiveProvider>
  );
}

function StudioApplicationState() {
  const pathname = usePathname();
  const { loading, authenticated, login, loginMode, status, data } = useStudioLive();
  if (loading)
    return (
      <div className="studio-boot">
        <span>答案秘境 / 运营后台</span>
        <strong>正在加载运营工作台…</strong>
      </div>
    );
  if (!authenticated)
    return (
      <main className="studio-login">
        <div className="studio-login__visual" aria-hidden="true" />
        <section>
          <span>答案秘境 / 运营后台</span>
          <h1>内容与用户运营工作台</h1>
          <p>在这里处理内容、用户、订单和日常运营任务。请使用已获授权的管理员身份登录。</p>
          <dl>
            <div>
              <dt>内容</dt>
              <dd>连续生产流程</dd>
            </div>
            <div>
              <dt>用户</dt>
              <dd>统一用户工作台</dd>
            </div>
            <div>
              <dt>安全</dt>
              <dd>按岗位授权并记录操作</dd>
            </div>
          </dl>
          <button
            className="studio-button studio-button--primary"
            disabled={status.state === 'saving' || loginMode === 'disabled'}
            onClick={() => void login()}
            type="button"
          >
            {status.state === 'saving'
              ? '正在登录…'
              : loginMode === 'identity'
                ? '使用工作身份登录'
                : loginMode === 'local'
                  ? '进入本地审阅工作台'
                  : '登录入口尚未配置'}
          </button>
          {status.state === 'error' ? (
            <div className="login-error" role="alert">
              <p>{status.message}</p>
              <small>请刷新重试；持续无法进入时，请联系后台负责人。</small>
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
          <p>当前岗位没有访问此工作台的权限，请联系后台负责人。</p>
        </section>
      )}
    </StudioShell>
  );
}

function RouteView({ pathname }: { readonly pathname: string }) {
  const { data } = useStudioLive();
  const parts = pathname.split('/').filter(Boolean);
  if (data?.operationsV2Enabled) {
    if (pathname === '/search') return <SearchResultsView />;
    if (pathname === '/support') return <SupportWorkspace />;
    if (pathname === '/content') return <ContentWorkbench />;
    if (pathname === '/members' || pathname === '/marketing') return <MembershipWorkspace />;
    if (pathname === '/members/products') return <SalePlanWorkspace />;
    if (pathname === '/publications' || pathname === '/validation')
      return <PublicationReview validation={pathname === '/validation'} />;
    if (parts[0] === 'users' && parts[1] && parts[2])
      return (
        <User360Workspace
          key={`${parts[1]}:${parts[2]}`}
          ownerKind={decodeURIComponent(parts[1])}
          ownerId={decodeURIComponent(parts[2])}
        />
      );
    if (parts[0] === 'orders' || parts[0] === 'payments' || parts[0] === 'finance')
      return <TransactionWorkspace key={pathname} pathname={pathname} />;
  }
  if (pathname === '/system/admins' || pathname === '/system/roles')
    return <AdminGovernanceView mode={pathname.endsWith('roles') ? 'roles' : 'admins'} />;
  if (pathname === '/' || pathname === '/login') return <OperationsCockpit />;
  if (
    ['/orders', '/payments', '/members', '/marketing', '/support', '/finance'].some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    )
  )
    return <BusinessAreaView pathname={pathname} />;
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
  if (pathname === '/experience-operations') return <WorldExperiencePreview />;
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
      <span className="section-kicker">页面未找到</span>
      <h1>这个运营后台页面不存在</h1>
    </div>
  );
}

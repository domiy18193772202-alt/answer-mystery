'use client';

import { hasPermission, routePermission } from '@answer-mystery/domain/studio-authoring';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useStudioLive } from './studio-live-context';
import {
  studioNavigation as navigation,
  studioSecondaryNavigation as secondaryNavigation,
  navigationGroup,
} from './studio-navigation';
import { ADMIN_ROLE_LABELS } from './product-language';
import { GlobalSearch, LocalReviewRoleSwitcher } from './studio-local-preview-views';

function active(pathname: string, href: string): boolean {
  const clean = href.split('#')[0];
  return clean === '/' ? pathname === '/' : pathname === clean || pathname.startsWith(`${clean}/`);
}

export function StudioShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const { clearStatus, data, refresh, status, logout } = useStudioLive();
  const group = navigationGroup(pathname);
  const [compact, setCompact] = useState(false);
  const supportMode = data?.operationsV2Enabled && pathname.startsWith('/support');
  const visible = (href: string) => {
    const permission = routePermission(href);
    return (
      !permission ||
      (!!data &&
        hasPermission(data.actor, permission.resource, permission.action, permission.scope))
    );
  };

  return (
    <div
      className={`studio-root ${compact ? 'is-sidebar-compact' : ''} ${supportMode ? 'is-support-workspace' : ''}`}
    >
      <a className="skip-link" href="#studio-main">
        跳到主要内容
      </a>
      {!supportMode ? (
        <aside className="studio-sidebar">
          <Link className="studio-wordmark" href="/" aria-label="答案秘境运营后台总览">
            <span>答案秘境</span>
            <strong>运营后台</strong>
          </Link>
          <nav aria-label="运营后台主导航" className="studio-navigation">
            {navigation
              .filter(
                (item) =>
                  visible(item.href) ||
                  secondaryNavigation[item.href]?.some((child) => visible(child.href)),
              )
              .map((item) => {
                const children =
                  secondaryNavigation[item.href]?.filter((child) => visible(child.href)) ?? [];
                const destination = visible(item.href) ? item.href : children[0]!.href;
                const currentChild = children
                  .filter((child) => active(pathname, child.href))
                  .sort((a, b) => b.href.length - a.href.length)[0]?.href;
                return (
                  <div key={item.href} className="studio-navigation-group">
                    <Link
                      aria-current={group === item.href ? 'page' : undefined}
                      className={group === item.href ? 'is-active' : undefined}
                      href={destination}
                    >
                      <span>{item.label}</span>
                      <small>{item.description}</small>
                    </Link>
                    {(group === item.href ? children : [])
                      .filter((child) => child.href !== destination)
                      .map((child) => (
                        <Link
                          key={child.href}
                          className={currentChild === child.href ? 'is-active' : undefined}
                          aria-current={currentChild === child.href ? 'page' : undefined}
                          href={child.href}
                        >
                          <span>{child.label}</span>
                        </Link>
                      ))}
                  </div>
                );
              })}
          </nav>
          <div className="studio-sidebar__footer">
            <span>{data?.environment === 'production' ? '生产运营空间' : '本地人工审阅'}</span>
            <strong>
              {data?.environment === 'production'
                ? '所有操作按岗位权限执行'
                : '当前数据来自隔离审阅环境'}
            </strong>
            <button
              aria-pressed={compact}
              onClick={() => setCompact((value) => !value)}
              type="button"
            >
              {compact ? '展开导航' : '收窄导航'}
            </button>
          </div>
        </aside>
      ) : null}
      <div className="studio-workspace">
        <header className="workspace-chrome">
          <div>
            <span>当前工作空间</span>
            <strong>答案秘境 · 内容与用户运营</strong>
          </div>
          {data?.operationsV2Enabled ? (
            <>
              <GlobalSearch />
              <LocalReviewRoleSwitcher />
              {visible('/support') ? (
                <Link className="studio-button" href="/support">
                  客服工作台
                </Link>
              ) : null}
            </>
          ) : null}
          <div className="workspace-chrome__status">
            <span aria-live="polite" data-state={status.state}>
              {status.message || '工作台数据已加载'}
            </span>
            <strong>{data?.actor.role ? ADMIN_ROLE_LABELS[data.actor.role] : '管理员'}</strong>
            <button className="studio-button" type="button" onClick={() => void logout()}>
              退出
            </button>
          </div>
        </header>
        {status.diagnostic && (status.state === 'error' || status.state === 'conflict') ? (
          <aside className="workspace-diagnostic" role="alert">
            <div>
              <strong>{status.message}</strong>
              <span>请重新加载；若仍失败，请联系后台负责人。</span>
            </div>
            <button
              className="studio-button"
              onClick={() =>
                void refresh()
                  .then(clearStatus)
                  .catch(() => undefined)
              }
              type="button"
            >
              重新加载
            </button>
          </aside>
        ) : null}
        <main id="studio-main">
          <nav className="studio-breadcrumbs" aria-label="当前位置">
            <Link href="/">首页</Link>
            {group !== '/' ? (
              <>
                <span aria-hidden="true">/</span>
                <Link href={group}>{navigation.find((item) => item.href === group)?.label}</Link>
              </>
            ) : null}
            {pathname !== group ? (
              <>
                <span aria-hidden="true">/</span>
                <span>工作台</span>
              </>
            ) : null}
          </nav>
          {children}
        </main>
      </div>
      <div className="studio-narrow-notice" role="status">
        <strong>窄屏浏览模式</strong>
        <span>日常查看可继续使用；复杂内容编辑建议切换到更宽的屏幕。</span>
      </div>
    </div>
  );
}

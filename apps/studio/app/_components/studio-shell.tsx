'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useStudioLive } from './studio-live-context';

const navigation = [
  { label: '总览', href: '/', description: '今日重点' },
  { label: '内容', href: '/content', description: '秘境生产' },
  { label: '用户', href: '/users', description: '生命周期' },
  { label: '运营增长', href: '/growth', description: '分享与奖励' },
  { label: '商业', href: '/commerce', description: '商品与订单' },
  { label: '数据', href: '/data', description: '转化与回访' },
  { label: '系统', href: '/system', description: '高级工具' },
] as const;

const ROLE_LABELS: Readonly<Record<string, string>> = {
  owner: '本地管理员',
  admin: '管理员',
  finance: '财务人员',
  analyst: '数据查看员',
};

function active(pathname: string, href: string): boolean {
  const clean = href.split('#')[0];
  return clean === '/' ? pathname === '/' : pathname === clean || pathname.startsWith(`${clean}/`);
}

export function StudioShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const { clearStatus, data, refresh, status } = useStudioLive();
  const [compact, setCompact] = useState(false);

  return (
    <div className={`studio-root ${compact ? 'is-sidebar-compact' : ''}`}>
      <a className="skip-link" href="#studio-main">
        跳到主要内容
      </a>
      <aside className="studio-sidebar">
        <Link className="studio-wordmark" href="/" aria-label="答案秘境运营后台总览">
          <span>答案秘境</span>
          <strong>运营后台</strong>
        </Link>
        <nav aria-label="运营后台主导航" className="studio-navigation">
          {navigation.map((item) => (
            <Link
              aria-current={active(pathname, item.href) ? 'page' : undefined}
              className={active(pathname, item.href) ? 'is-active' : undefined}
              href={item.href}
              key={item.href}
            >
              <span>{item.label}</span>
              <small>{item.description}</small>
            </Link>
          ))}
        </nav>
        <div className="studio-sidebar__footer">
          <span>本地人工审阅</span>
          <strong>所有信息来自当前本地测试数据</strong>
          <button
            aria-pressed={compact}
            onClick={() => setCompact((value) => !value)}
            type="button"
          >
            {compact ? '展开导航' : '收窄导航'}
          </button>
        </div>
      </aside>
      <div className="studio-workspace">
        <header className="workspace-chrome">
          <div>
            <span>当前工作空间</span>
            <strong>答案秘境 · 内容与用户运营</strong>
          </div>
          <div className="workspace-chrome__status">
            <span aria-live="polite" data-state={status.state}>
              {status.message || '本地数据已连接'}
            </span>
            <strong>
              {data?.actor.role ? (ROLE_LABELS[data.actor.role] ?? '本地管理员') : '本地管理员'}
            </strong>
          </div>
        </header>
        {status.diagnostic && (status.state === 'error' || status.state === 'conflict') ? (
          <aside className="workspace-diagnostic" role="alert">
            <div>
              <strong>{status.message}</strong>
              <span>请确认本地数据服务已经启动，然后重新加载。</span>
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
        <main id="studio-main">{children}</main>
      </div>
      <div className="studio-narrow-notice" role="status">
        <strong>窄屏浏览模式</strong>
        <span>日常查看可继续使用；复杂内容编辑建议切换到更宽的屏幕。</span>
      </div>
    </div>
  );
}

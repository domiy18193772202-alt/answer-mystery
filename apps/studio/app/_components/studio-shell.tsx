'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useStudioLive } from './studio-live-context';

const navigation = [
  { section: '工作台', items: [{ label: '总览', href: '/' }] },
  {
    section: '内容',
    items: [
      { label: '内容组合', href: '/portfolio' },
      { label: 'Content Pack', href: '/content-packs' },
      { label: '世界', href: '/worlds' },
      { label: '测试', href: '/tests' },
      { label: '题库', href: '/questions' },
      { label: '角色', href: '/characters' },
      { label: '素材', href: '/assets' },
    ],
  },
  {
    section: '人格引擎',
    items: [
      { label: '维度', href: '/dimensions' },
      { label: '角色模型', href: '/matrix' },
      { label: '模型模拟器', href: '/simulator' },
      { label: '发布验证', href: '/validation' },
    ],
  },
  {
    section: '商业',
    items: [
      { label: '商品配置', href: '/commercial' },
      { label: '价格配置', href: '/commercial#price' },
    ],
  },
  { section: '数据', items: [{ label: '真实统计', href: '/data' }] },
  {
    section: '系统',
    items: [
      { label: '发布记录', href: '/publications' },
      { label: '审计日志', href: '/audit' },
    ],
  },
] as const;

function active(pathname: string, href: string): boolean {
  const clean = href.split('#')[0];
  return clean === '/' ? pathname === '/' : pathname === clean || pathname.startsWith(`${clean}/`);
}

export function StudioShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const { data, status } = useStudioLive();
  const [compact, setCompact] = useState(false);

  return (
    <div className={`studio-root ${compact ? 'is-sidebar-compact' : ''}`}>
      <a className="skip-link" href="#studio-main">
        跳到主要内容
      </a>
      <aside className="studio-sidebar">
        <Link className="studio-wordmark" href="/" aria-label="答案秘境 Studio 总览">
          <span>答案秘境</span>
          <strong>STUDIO</strong>
        </Link>
        <nav aria-label="Studio 主导航" className="studio-navigation">
          {navigation.map((group) => (
            <div className="studio-navigation__section" key={group.section}>
              <div className="studio-navigation__section-label">{group.section}</div>
              <div className="studio-navigation__items">
                {group.items.map((item) => (
                  <Link
                    aria-current={active(pathname, item.href) ? 'page' : undefined}
                    className={active(pathname, item.href) ? 'is-active' : undefined}
                    href={item.href}
                    key={`${group.section}-${item.label}`}
                  >
                    <span>{item.label}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
          <div className="studio-navigation__section">
            <div className="studio-navigation__section-label">未来能力</div>
            <button className="is-unavailable" type="button" disabled>
              增长 · 尚未开放
            </button>
            <button className="is-unavailable" type="button" disabled>
              阶段引擎 · 尚未开放
            </button>
          </div>
        </nav>
        <div className="studio-sidebar__footer">
          <span>LOCAL POSTGRESQL</span>
          <strong>Gate 5 Multi-World</strong>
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
            <strong>国内版 V1 · Relational Authoring</strong>
          </div>
          <div className="workspace-chrome__status">
            <span aria-live="polite" data-state={status.state}>
              {status.message || '所有统计来自真实数据库'}
            </span>
            <strong>
              {data?.actor.displayName} / {data?.actor.role}
            </strong>
          </div>
        </header>
        <main id="studio-main">{children}</main>
      </div>
      <div className="studio-narrow-notice" role="status">
        <strong>答案秘境 Studio 建议使用桌面设备</strong>
        <span>请将窗口宽度调整到 900px 以上，以使用完整编辑工作台。</span>
      </div>
    </div>
  );
}

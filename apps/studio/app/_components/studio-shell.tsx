'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useState } from 'react';

type NavigationItem = {
  label: string;
  href?: string;
};

type NavigationSection = {
  id: string;
  label?: string;
  items: NavigationItem[];
};

const navigation: NavigationSection[] = [
  { id: 'overview', items: [{ label: '总览', href: '/' }] },
  {
    id: 'content',
    label: '内容',
    items: [
      { label: '世界' },
      { label: '测试', href: '/tests/three-kingdoms' },
      { label: '题库' },
      { label: '角色库' },
      { label: '素材库' },
    ],
  },
  {
    id: 'model',
    label: '人格引擎',
    items: [
      { label: '人格维度' },
      { label: '角色模型', href: '/characters/zhuge-liang' },
      { label: '计分规则' },
      { label: '阶段引擎' },
      { label: '模型验证', href: '/simulator' },
    ],
  },
  {
    id: 'operations',
    label: '协作与运营',
    items: [
      { label: '商业' },
      { label: '用户' },
      { label: '增长' },
      { label: '数据' },
      { label: '运营' },
      { label: '系统' },
    ],
  },
];

function isCurrentPath(pathname: string, href: string) {
  if (href === '/') return pathname === href;
  return pathname.startsWith(href);
}

export function StudioShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [notice, setNotice] = useState('');
  const [compactSidebar, setCompactSidebar] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  const toggleSection = (id: string) => {
    setCollapsedSections((current) => ({ ...current, [id]: !current[id] }));
  };

  return (
    <div className={`studio-root ${compactSidebar ? 'is-sidebar-compact' : ''}`}>
      <a className="skip-link" href="#studio-main">
        跳到主要内容
      </a>

      <aside className="studio-sidebar">
        <Link className="studio-wordmark" href="/" aria-label="答案秘境 Studio 总览">
          <span>答案秘境</span>
          <strong>STUDIO</strong>
        </Link>

        <nav aria-label="Studio 主导航" className="studio-navigation">
          {navigation.map((section) => {
            const collapsed = Boolean(collapsedSections[section.id]);

            return (
              <div className="studio-navigation__section" key={section.id}>
                {section.label ? (
                  <button
                    aria-expanded={!collapsed}
                    className="studio-navigation__section-toggle"
                    onClick={() => toggleSection(section.id)}
                    type="button"
                  >
                    <span>{section.label}</span>
                    <small aria-hidden="true">{collapsed ? '+' : '−'}</small>
                  </button>
                ) : null}
                <div className="studio-navigation__items" hidden={collapsed}>
                  {section.items.map((item) => {
                    const active = item.href ? isCurrentPath(pathname, item.href) : false;

                    if (item.href) {
                      return (
                        <Link
                          aria-current={active ? 'page' : undefined}
                          className={active ? 'is-active' : undefined}
                          href={item.href}
                          key={item.label}
                        >
                          <span>{item.label}</span>
                          {active ? <small>当前</small> : null}
                        </Link>
                      );
                    }

                    return (
                      <button
                        className="is-unavailable"
                        key={item.label}
                        onClick={() =>
                          setNotice(`${item.label}将在后续 Gate 开放；当前保持 Prototype。`)
                        }
                        type="button"
                      >
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="studio-sidebar__footer">
          <span>LOCAL WORKSPACE</span>
          <strong>Gate 1C Prototype</strong>
          <button
            aria-pressed={compactSidebar}
            onClick={() => setCompactSidebar((current) => !current)}
            type="button"
          >
            {compactSidebar ? '展开导航' : '收窄导航'}
          </button>
        </div>
      </aside>

      <div className="studio-workspace">
        <header className="workspace-chrome">
          <div>
            <span>当前工作空间</span>
            <strong>国内版 V1</strong>
          </div>
          <div className="workspace-chrome__status">
            {notice ? <span aria-live="polite">{notice}</span> : <span>本地交互原型</span>}
            <strong>Prototype / Local</strong>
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

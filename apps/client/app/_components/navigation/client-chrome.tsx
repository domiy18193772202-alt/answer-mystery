'use client';

import type { NavigationId } from '../client-contract';
import {
  activateButtonFromKeyboard,
  PRIMARY_NAVIGATION_ITEMS,
  Wordmark,
} from '../shared/client-ui';

export function DesktopNavigation({
  active,
  onHome,
  onNavigate,
  onAccount,
  authenticated,
}: {
  active: NavigationId;
  onHome: () => void;
  onNavigate: (id: NavigationId) => void;
  onAccount: () => void;
  authenticated: boolean;
}) {
  return (
    <header className="desktop-navigation">
      <div className="desktop-navigation__inner">
        <Wordmark onClick={onHome} />
        <nav aria-label="主导航" className="desktop-navigation__links">
          {PRIMARY_NAVIGATION_ITEMS.map((item) => (
            <button
              aria-current={active === item.id ? 'page' : undefined}
              className={active === item.id ? 'is-active' : undefined}
              key={item.id}
              onClick={() => onNavigate(item.id)}
              onKeyDown={activateButtonFromKeyboard}
              type="button"
            >
              {item.label}
            </button>
          ))}
        </nav>
        <button className="desktop-navigation__account" onClick={onAccount} type="button">
          {authenticated ? '我的档案' : '登录'}
        </button>
        <button
          className="desktop-navigation__cta"
          onClick={() => onNavigate('discover')}
          onKeyDown={activateButtonFromKeyboard}
          type="button"
        >
          开始探索
        </button>
      </div>
    </header>
  );
}

export function Topbar({
  onHome,
  meta,
  light = false,
}: {
  onHome: () => void;
  meta: string;
  light?: boolean;
}) {
  return (
    <header className="topbar">
      <Wordmark onClick={onHome} tone={light ? 'light' : 'dark'} />
      <span>{meta}</span>
    </header>
  );
}

export function BackButton({ label = '返回', onClick }: { label?: string; onClick: () => void }) {
  return (
    <button
      className="back-button"
      onClick={onClick}
      onKeyDown={activateButtonFromKeyboard}
      type="button"
    >
      <span aria-hidden="true">‹</span>
      {label}
    </button>
  );
}

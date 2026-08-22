'use client';

import { Wordmark } from '../shared/client-ui';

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
    <button className="back-button" onClick={onClick} type="button">
      <span aria-hidden="true">‹</span>
      {label}
    </button>
  );
}

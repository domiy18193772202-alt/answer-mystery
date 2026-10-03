import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudioShell } from '../apps/studio/app/_components/studio-shell';
import { legacyPermissions, type StudioRole } from '../packages/domain/src/studio-authoring';

const state = vi.hoisted(() => ({ role: 'owner' as StudioRole, path: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => state.path }));
vi.mock('../apps/studio/app/_components/studio-live-context', () => ({
  useStudioLive: () => ({
    data: {
      actor: {
        id: state.role,
        role: state.role,
        displayName: state.role,
        permissions: legacyPermissions(state.role),
      },
    },
    status: { state: 'idle', message: '' },
    refresh: async () => {},
    clearStatus: () => {},
  }),
}));

describe('Gate14A rendered navigation', () => {
  it('Editor sees content resources and no administrator, permission or business menus', () => {
    state.role = 'editor';
    state.path = '/content';
    const html = renderToStaticMarkup(
      React.createElement(StudioShell, { children: React.createElement('p', null, '本地审阅') }),
    );
    for (const path of ['/content', '/worlds', '/questions', '/characters'])
      expect(html).toContain(`href="${path}"`);
    for (const path of ['/system/admins', '/system/roles', '/commerce', '/audit'])
      expect(html).not.toContain(`href="${path}"`);
  });
  it('Owner sees all governance destinations', () => {
    state.role = 'owner';
    state.path = '/system';
    const html = renderToStaticMarkup(
      React.createElement(StudioShell, { children: React.createElement('p', null, '本地审阅') }),
    );
    for (const path of ['/system/admins', '/system/roles', '/audit'])
      expect(html).toContain(`href="${path}"`);
  });
  it('Support sees the user directory without content, business or governance links', () => {
    state.role = 'support';
    state.path = '/';
    const html = renderToStaticMarkup(
      React.createElement(StudioShell, { children: React.createElement('p', null, '本地审阅') }),
    );
    expect(html).toContain('href="/users"');
    for (const path of ['/content', '/commerce', '/growth', '/system/admins'])
      expect(html).not.toContain(`href="${path}"`);
  });
});

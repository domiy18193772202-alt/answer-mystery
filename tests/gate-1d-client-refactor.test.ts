import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildAnswerRecord } from '../apps/client/app/answer-record';
import {
  activeNavigationForScreen,
  NAVIGATION_PATHS,
  screenFromPath,
  shouldShowBottomNavigation,
  worldFromPath,
  type ScreenId,
} from '../apps/client/app/_components/client-contract';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const clientRoot = join(projectRoot, 'apps', 'client', 'app');

describe('Gate 1D Client refactor contract', () => {
  it('keeps every frozen route mapped to the same screen and world', () => {
    expect([
      ['/', screenFromPath('/')],
      ['/world/three-kingdoms', screenFromPath('/world/three-kingdoms')],
      ['/world/greek', screenFromPath('/world/greek')],
      ['/world/rpg', screenFromPath('/world/rpg')],
      ['/test/intro', screenFromPath('/test/intro')],
      ['/test/question/1', screenFromPath('/test/question/1')],
      ['/result/reveal', screenFromPath('/result/reveal')],
      ['/result', screenFromPath('/result')],
      ['/result/share', screenFromPath('/result/share')],
      ['/my-mystery', screenFromPath('/my-mystery')],
      ['/worlds', screenFromPath('/worlds')],
      ['/collection', screenFromPath('/collection')],
    ]).toEqual([
      ['/', 'home'],
      ['/world/three-kingdoms', 'world'],
      ['/world/greek', 'world'],
      ['/world/rpg', 'world'],
      ['/test/intro', 'intro'],
      ['/test/question/1', 'question'],
      ['/result/reveal', 'reveal'],
      ['/result', 'result'],
      ['/result/share', 'share'],
      ['/my-mystery', 'mystery'],
      ['/worlds', 'worlds'],
      ['/collection', 'collection'],
    ]);

    expect(worldFromPath('/world/three-kingdoms')).toBe('sanguo');
    expect(worldFromPath('/world/greek')).toBe('greek');
    expect(worldFromPath('/world/rpg')).toBe('rpg');
  });

  it('keeps bottom-navigation destinations, active states, and visibility exact', () => {
    const navigationSource = readFileSync(
      join(clientRoot, '_components', 'shared', 'client-ui.tsx'),
      'utf8',
    );
    const navigationItems = navigationSource
      .split('export const PRIMARY_NAVIGATION_ITEMS')[1]
      .split('];')[0];
    expect([...navigationItems.matchAll(/label: '([^']+)'/g)].map((match) => match[1])).toEqual([
      '首页',
      '秘境',
      '图鉴',
      '我的',
    ]);
    expect(NAVIGATION_PATHS).toEqual({
      explore: '/',
      discover: '/worlds',
      collection: '/collection',
      mine: '/my-mystery',
    });

    const activeByScreen: Record<ScreenId, string> = {
      home: 'explore',
      world: 'discover',
      intro: 'explore',
      question: 'explore',
      reveal: 'explore',
      result: 'explore',
      share: 'explore',
      mystery: 'mine',
      'historical-result': 'mine',
      collection: 'collection',
      worlds: 'discover',
      'public-share': 'explore',
      energy: 'mine',
      benefits: 'mine',
      checkout: 'mine',
      account: 'mine',
      'account-register': 'mine',
      'account-login': 'mine',
      'account-recover': 'mine',
      'account-cancellation': 'mine',
      privacy: 'mine',
      terms: 'mine',
      support: 'mine',
    };

    for (const [screen, active] of Object.entries(activeByScreen)) {
      expect(activeNavigationForScreen(screen as ScreenId)).toBe(active);
    }

    expect(
      ['home', 'mystery', 'collection', 'worlds'].filter((screen) =>
        shouldShowBottomNavigation(screen as ScreenId),
      ),
    ).toEqual(['home', 'mystery', 'collection', 'worlds']);
    expect(
      ['world', 'intro', 'question', 'reveal', 'result', 'share'].some((screen) =>
        shouldShowBottomNavigation(screen as ScreenId),
      ),
    ).toBe(false);
  });

  it('keeps the Gate 1X B / C / D / A answer record exact', () => {
    expect(buildAnswerRecord([1, 2, 3, 0])).toEqual([
      { code: 'B', title: '先稳住人心', description: '让所有人知道秩序仍然存在。' },
      { code: 'C', title: '选择可逆方案', description: '先走一步，再根据反馈修正。' },
      { code: 'D', title: '长期代价', description: '不让一次应急破坏更远的布局。' },
      { code: 'A', title: '迅速结束战局', description: '不给对手重新组织的时间。' },
    ]);
  });

  it('keeps orchestration small while preserving result and collection responsibilities', () => {
    const prototype = readFileSync(join(clientRoot, 'prototype.tsx'), 'utf8');
    const resultScreens = readFileSync(
      join(clientRoot, '_components', 'result', 'result-screens.tsx'),
      'utf8',
    );

    // Multi-world routing and the Gate 8 F1 account entry add orchestration, while the
    // consumer screens themselves remain extracted behind the boundaries below.
    expect(prototype.split('\n').length).toBeLessThan(450);
    expect(prototype).not.toContain('function HomeScreen');
    expect(prototype).not.toContain('function ResultScreen');
    expect(resultScreens).toContain('WHY / 为什么是这个身份');
    expect(resultScreens).toContain('把这次探索留下来');
    expect(resultScreens).toContain('WHAT NEXT / 接下来');
    expect(existsSync(join(clientRoot, '_components', 'account', 'account-screen.tsx'))).toBe(true);
    expect(existsSync(join(clientRoot, '_components', 'collection', 'collection-screen.tsx'))).toBe(
      true,
    );
  });
});

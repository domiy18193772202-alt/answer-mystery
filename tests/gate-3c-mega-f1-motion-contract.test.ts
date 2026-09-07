import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

function source(relativePath: string): string {
  return readFileSync(join(projectRoot, relativePath), 'utf8');
}

describe('Gate 3C MEGA F1 motion and consumer-copy contract', () => {
  it('records the locked design direction, research lineage, and five motion levels', () => {
    const design = source('DESIGN.md');

    expect(design).toContain('Echo Threshold / 回响门庭');
    expect(design).toContain('Luminous Relief / 边光层叠半剪影');
    expect(design).toContain('https://styles.refero.design/');
    expect(design).toContain('https://www.arlan.me/vault');
    expect(design).toContain('https://www.originkit.dev/components/');
    for (let level = 0; level <= 4; level += 1) {
      expect(design).toContain(`Motion Level ${level}`);
    }
  });

  it('keeps the Gate 5.5 multi-world Home static with bounded hover motion', () => {
    const home = source('apps/client/app/_components/home/home-screen.tsx');
    const styles = source('apps/client/app/styles/gate-5-5.css');

    expect(home).toContain('platform-hero__fragment');
    expect(home).toContain('activateButtonFromKeyboard');
    expect(home).not.toContain('requestAnimationFrame');
    expect(home).not.toContain('world-hero__line-field');
    expect(styles).toContain('@media (hover: hover) and (pointer: fine)');
    expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
    expect(styles).toContain('transform: none !important;');
  });

  it('keeps navigation and question activation native while motion stays bounded', () => {
    const prototype = source('apps/client/app/prototype.tsx');
    const shared = source('apps/client/app/_components/shared/client-ui.tsx');
    const gateStyles = source('apps/client/app/styles/gate-1x.css');
    const tokens = source('apps/client/app/styles/tokens.css');

    expect(shared).toContain('<nav aria-label="主导航"');
    expect(shared).toContain('bottom-navigation__indicator');
    expect(shared).toContain('role="radio"');
    expect(shared).toContain('type="button"');
    expect(shared).toContain("event.key !== 'Enter' && event.key !== ' '");
    expect(shared).toContain('event.currentTarget.click()');
    expect(prototype).toContain("{ duration: 90, easing: 'cubic-bezier(0.4, 0, 1, 1)'");
    expect(gateStyles).toContain('gate-question-enter 170ms');
    expect(tokens).toContain('--motion-enter-world: 1150ms;');
    expect(prototype.indexOf('commitNavigation(nextPath);')).toBeLessThan(
      prototype.indexOf('const duration = 1150;'),
    );
  });

  it('animates only the canonical display score and cleans up finite reveal effects', () => {
    const result = source('apps/client/app/_components/result/result-screens.tsx');
    const reveal = result.slice(0, result.indexOf('export function ResultScreen'));

    expect(reveal).toContain('const target = result.displaySimilarity;');
    expect(reveal).toContain('const roundedTarget = roundResultSimilarity(target);');
    expect(reveal).not.toContain('result.similarity');
    expect(reveal).toContain('setDisplayScore(roundedTarget)');
    expect(reveal).toContain('Math.round(roundedTarget * eased)');
    expect(reveal).toContain('RESULT_PARTICLES.map');
    expect(reveal).toContain('setParticlesVisible(false), 1700');
    expect(reveal).toContain('window.cancelAnimationFrame(animationFrame)');
    expect(reveal).toContain('const revealDurationMs = theme?.durationMs ?? 2150;');
    expect(reveal).toContain('reducedMotion ? 1 : revealDurationMs');
  });

  it('makes every new effect immediately readable under reduced motion', () => {
    const responsive = source('apps/client/app/styles/responsive.css');

    expect(responsive).toContain('@media (prefers-reduced-motion: reduce)');
    expect(responsive).toContain('.motion-reduced .reveal-screen__particles');
    expect(responsive).toContain('.motion-reduced .world-hero__line-field path');
    expect(responsive).toContain('.motion-reduced .result-page .identity-hero__image');
    expect(responsive).toContain('.motion-reduced .reveal-screen__name span');
    expect(responsive.match(/\.reveal-screen__particles \{\s*display: none;/g)).toHaveLength(2);
  });

  it('uses product language on every consumer-facing route', () => {
    const consumerSources = [
      'apps/client/app/layout.tsx',
      'apps/client/app/prototype.tsx',
      'apps/client/app/_components/home/home-screen.tsx',
      'apps/client/app/_components/world/world-screens.tsx',
      'apps/client/app/_components/test/test-screens.tsx',
      'apps/client/app/_components/result/result-screens.tsx',
      'apps/client/app/_components/archive/mystery-screen.tsx',
      'apps/client/app/_components/collection/collection-screen.tsx',
      'apps/client/app/_lib/use-three-kingdoms-guest-attempt.ts',
    ]
      .map(source)
      .join('\n');

    expect(consumerSources).not.toMatch(
      /当前开发账号|canonical ResultSnapshot|本 Gate|数据库记录|Mock Auth|开发服务器|Client Core|本 Prototype/,
    );
    expect(consumerSources).not.toMatch(/跨设备生产同步已上线|真实微信账户|真实手机号账户/);
    expect(consumerSources).toContain('每次探索，都留下真实的观察');
    expect(consumerSources).toContain('你在探索中真正获得过的身份，都会收藏在这里');
  });
});

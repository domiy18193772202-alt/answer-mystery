import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

function read(relativePath: string) {
  return readFileSync(join(projectRoot, relativePath), 'utf8');
}

describe('Gate 3B-F1 truthfulness and readability', () => {
  it('uses real Gate 6 Home progress without restoring the retired illustrative profile', () => {
    const home = read('apps/client/app/_components/home/home-screen.tsx');
    const progress = read('apps/client/app/_components/growth/home-progress.tsx');

    expect(home).not.toMatch(/69%|你的画像正在变得清晰|长期判断反复出现/);
    expect(home).toContain('无需注册即可开始');
    expect(home).toContain('<HomeProgress');
    expect(home).not.toMatch(
      /StageProfilePreview|PREVIEW_IDENTITIES|当前阶段画像 · 示例|完整度 63%/,
    );
    expect(progress).toContain("'/api/me/profile'");
    expect(progress).toContain('profile.completedTestCount');
    expect(progress).toContain('profile.exploredWorldCount');
    expect(progress).toContain('先发现一个身份');
  });

  it('describes Three Kingdoms progress as bounded to the current experience', () => {
    const worldScreens = read('apps/client/app/_components/world/world-screens.tsx');

    expect(worldScreens).toContain("available ? '完成后可保存' : '尚未开放'");
    expect(worldScreens).not.toContain('本次会话保留');
    expect(worldScreens).not.toMatch(/开发服务器|Mock Auth|跨设备同步/);
  });

  it('labels the real result as a saveable exploration rather than a fabricated archive update', () => {
    const resultScreens = read('apps/client/app/_components/result/result-screens.tsx');
    const realResultScreens = resultScreens.slice(
      0,
      resultScreens.indexOf('export function ShareScreen'),
    );

    expect(realResultScreens).toContain('把这次探索留下来');
    expect(realResultScreens).not.toContain('ARCHIVE UPDATE / 档案更新');
    expect(realResultScreens).toContain('建立账号后，这次结果会自动保存，不需要重新测试。');
    expect(realResultScreens).not.toMatch(/当前开发账号|ResultSnapshot|Mock Auth|生产云存储/);
  });

  it('keeps the published catalog the authority for world availability', () => {
    const home = read('apps/client/app/_components/home/home-screen.tsx');
    const catalog = read('apps/client/app/_lib/use-published-catalog.ts');
    const contract = read('apps/client/app/_components/client-contract.ts');

    // Home renders every card from the runtime catalog, never from hardcoded per-world counts.
    expect(home).toContain('world.questionCount');
    expect(home).toContain('world.status');
    expect(home).not.toMatch(/WORLDS\.(?:greek|rpg)\.questionCount/);

    // Production world list is fetched from the published catalog endpoint with no-store.
    expect(catalog).toContain("'/api/public/catalog'");
    expect(catalog).toContain("cache: 'no-store'");

    // Gate 5.5 waits for the real catalog rather than flashing a legacy two-world fallback.
    // Loading and failure states must never declare published worlds to be "forming".
    expect(catalog).toContain('useState<readonly RuntimeWorld[]>([])');
    expect(catalog).not.toContain('legacyFallbackWorlds');
    expect(catalog).not.toContain("slug: 'greek'");
    expect(catalog).not.toMatch(/questionCount: '内容筹备中'/);

    // The still-unreleased RPG world remains an explicit "in preparation" placeholder,
    // never formatted as a formal question set.
    const rpgContract = contract.slice(
      contract.indexOf('rpg:'),
      contract.indexOf('export const RESULT_IMAGE'),
    );
    expect(rpgContract).toContain("questionCount: '内容筹备中'");
    expect(rpgContract).not.toMatch(/(?:12|16) 道正式题/);
  });

  it('uses the existing inverse text token on the dark selected ChoiceButton owner', () => {
    const gateStyles = read('apps/client/app/styles/gate-1x.css');
    const selectedRule = /\.choice-button\.is-selected,[\s\S]*?\{([\s\S]*?)\}/.exec(
      gateStyles,
    )?.[1];

    expect(selectedRule).toContain('color: var(--color-text-on-dark);');
  });

  it('discloses reachable Gate 1 prototype routes accurately', () => {
    const review = read('docs/client/gate-3b/REVIEW.md');

    expect(review).toContain('Review state: `READY_FOR_GATE_3B_F1_REVIEW`');
    expect(review).toContain('still reachable through the local prototype bottom navigation');
    expect(review).toContain('not connected to Gate 3B real user state');
    expect(review).toContain('not accepted as real archive or profile behavior');
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

function read(relativePath: string) {
  return readFileSync(join(projectRoot, relativePath), 'utf8');
}

describe('Gate 3B-F1 truthfulness and readability', () => {
  it('keeps the fresh Home free of fabricated profile state', () => {
    const home = read('apps/client/app/_components/home/home-screen.tsx');

    expect(home).not.toMatch(/69%|画像完整度|你的画像正在变得清晰|长期判断反复出现/);
    expect(home).toContain('本地游客体验 / 当前会话');
    expect(home).toContain('本次体验只生成本地结果');
    expect(home).toContain('尚未建立阶段画像');
    expect(home).toContain('云端保存与跨世界画像属于后续 Gate');
  });

  it('describes Three Kingdoms storage as temporary current-session state', () => {
    const worldScreens = read('apps/client/app/_components/world/world-screens.tsx');

    expect(worldScreens).not.toContain("{ label: '记录', value: '完成后可保存' }");
    expect(worldScreens).toContain("available ? '当前会话暂存' : '尚未开放'");
  });

  it('labels the real result as a local record rather than an archive update', () => {
    const resultScreens = read('apps/client/app/_components/result/result-screens.tsx');
    const realResultScreens = resultScreens.slice(
      0,
      resultScreens.indexOf('export function ShareScreen'),
    );

    expect(realResultScreens).toContain('LOCAL RECORD / 本地记录');
    expect(realResultScreens).not.toContain('ARCHIVE UPDATE / 档案更新');
    expect(realResultScreens).toContain('没有云端账号或云端保存');
  });

  it('does not present unavailable future worlds as formal question sets', () => {
    const contract = read('apps/client/app/_components/client-contract.ts');
    const home = read('apps/client/app/_components/home/home-screen.tsx');
    const futureWorldContract = contract.slice(
      contract.indexOf('greek:'),
      contract.indexOf('export const RESULT_IMAGE'),
    );

    expect(futureWorldContract).not.toMatch(/(?:12|16) 道正式题/);
    expect(futureWorldContract.match(/questionCount: '内容筹备中'/g)).toHaveLength(2);
    expect(home).not.toMatch(/meta="(?:12|16) 题/);
    expect(home).toContain('WORLDS.greek.questionCount');
    expect(home).toContain('WORLDS.rpg.questionCount');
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

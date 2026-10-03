import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const studioRoot = join(projectRoot, 'apps', 'studio', 'app');

const sourceFiles = [
  'layout.tsx',
  'page.tsx',
  'globals.css',
  '[...studioPath]/page.tsx',
  '_components/studio-application.tsx',
  '_components/studio-shell.tsx',
  '_components/studio-ui.tsx',
  '_components/test-editor-live.tsx',
  '_components/character-live-views.tsx',
  '_components/studio-engine-system-views.tsx',
];

function readStudioSource(path: string) {
  return readFileSync(join(studioRoot, path), 'utf8');
}

describe('Gate 1C Studio prototype contract', () => {
  it('preserves the original four Studio entry routes through the live router', () => {
    expect(existsSync(join(studioRoot, 'page.tsx'))).toBe(true);
    expect(existsSync(join(studioRoot, '[...studioPath]', 'page.tsx'))).toBe(true);

    const application = readStudioSource('_components/studio-application.tsx');
    expect(application).toContain("if (pathname === '/' || pathname === '/login') return <OperationsCockpit />");
    expect(application).toContain("parts[0] === 'tests'");
    expect(application).toContain("parts[0] === 'characters'");
    expect(application).toContain("pathname === '/simulator'");
  });

  it('keeps core editor, vector, preview, and formal simulator interactions explicit', () => {
    const studioUi = readStudioSource('_components/studio-ui.tsx');
    const testEditor = readStudioSource('_components/test-editor-live.tsx');
    const characterEditor = readStudioSource('_components/character-live-views.tsx');
    const simulator = readStudioSource('_components/studio-engine-system-views.tsx');

    expect(studioUi).toContain('onInput={(event) => onChange(Number(event.currentTarget.value))}');
    expect(testEditor).toContain("setSelection({ kind: 'question', id: question.id })");
    expect(testEditor).toContain('页面预览');
    expect(testEditor).toContain('375 × 812');
    expect(testEditor).toContain("action: 'replaceOptionWeights'");
    expect(characterEditor).toContain('GLOBAL 8D / READ-ONLY REGISTRY');
    expect(characterEditor).toContain("action: 'replaceCharacterVectors'");
    expect(characterEditor).toContain('最终结果仍由已确认的匹配规则计算');
    expect(simulator).toContain("action: 'simulate'");
    expect(simulator).toContain('运行正式模拟');
    expect(simulator).toContain('正在计算');
    expect(simulator).toContain('暂无真实行为数据');
  });

  it('contains no Google Fonts network dependency', () => {
    const studioSource = sourceFiles.map(readStudioSource).join('\n');

    expect(studioSource).not.toContain('fonts.googleapis.com');
    expect(studioSource).not.toContain('fonts.gstatic.com');
    expect(studioSource).not.toMatch(/@import\s+url\(/);
  });
});

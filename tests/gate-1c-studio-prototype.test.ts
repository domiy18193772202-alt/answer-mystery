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
  '_components/studio-shell.tsx',
  '_components/studio-ui.tsx',
  '_components/test-editor.tsx',
  '_components/character-model-editor.tsx',
  '_components/model-simulator.tsx',
  'tests/three-kingdoms/page.tsx',
  'characters/zhuge-liang/page.tsx',
  'simulator/page.tsx',
];

function readStudioSource(path: string) {
  return readFileSync(join(studioRoot, path), 'utf8');
}

describe('Gate 1C Studio prototype contract', () => {
  it('provides the four bounded Studio routes', () => {
    for (const path of [
      'page.tsx',
      'tests/three-kingdoms/page.tsx',
      'characters/zhuge-liang/page.tsx',
      'simulator/page.tsx',
    ]) {
      expect(existsSync(join(studioRoot, path))).toBe(true);
    }
  });

  it('keeps core editor, vector, preview, and simulator interactions explicit', () => {
    const studioUi = readStudioSource('_components/studio-ui.tsx');
    const testEditor = readStudioSource('_components/test-editor.tsx');
    const characterEditor = readStudioSource('_components/character-model-editor.tsx');
    const simulator = readStudioSource('_components/model-simulator.tsx');

    expect(studioUi).toContain('onInput={(event) => onChange(Number(event.currentTarget.value))}');
    expect(testEditor).toContain("setSelectedId(question.id)");
    expect(testEditor).toContain('PreviewDevice');
    expect(testEditor).toContain('Dimension Impact');
    expect(testEditor).toContain('onChange={(value) => updateImpact(index, value)}');
    expect(characterEditor).toContain('8 维人格向量（本地状态）');
    expect(characterEditor).toContain('onChange={(value) => updateDimension(dimension.id, value)}');
    expect(characterEditor).toContain('NO PERSONALITY ENGINE');
    expect(simulator).toContain('Run Simulation');
    expect(simulator).toContain("setRunStatus('running')");
    expect(simulator).toContain("setRunStatus('complete')");
    expect(simulator).toContain('FIXED PROTOTYPE DATA');
  });

  it('contains no Google Fonts network dependency', () => {
    const studioSource = sourceFiles.map(readStudioSource).join('\n');

    expect(studioSource).not.toContain('fonts.googleapis.com');
    expect(studioSource).not.toContain('fonts.gstatic.com');
    expect(studioSource).not.toMatch(/@import\s+url\(/);
  });
});

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const tokensPath = fileURLToPath(new URL('../packages/ui/src/tokens.css', import.meta.url));

describe('Gate 1B F1 domestic font dependency', () => {
  it('contains no external Google Fonts dependency', () => {
    const tokens = readFileSync(tokensPath, 'utf8');

    expect(tokens).not.toContain('fonts.googleapis.com');
    expect(tokens).not.toContain('fonts.gstatic.com');
    expect(tokens).not.toMatch(/@import\s+url\(/);
  });

  it('keeps reliable local Chinese serif and sans fallbacks', () => {
    const tokens = readFileSync(tokensPath, 'utf8');
    const compactTokens = tokens.replace(/\s+/g, ' ');

    expect(compactTokens).toContain("'Source Han Serif SC', 'Songti SC', STSong, SimSun, serif");
    expect(compactTokens).toContain(
      "'Source Han Sans SC', 'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', sans-serif",
    );
  });
});

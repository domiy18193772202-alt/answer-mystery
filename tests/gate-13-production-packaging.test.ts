import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  captureSourceProvenance,
  containsWindowsAbsolutePath,
  isProductionSourcePath,
  isWindowsNativePath,
  requireLinuxBuild,
  verifySourceProvenance,
} from '../scripts/gate-13/release-support.mjs';

const ROOT = process.cwd();

describe('Gate 13 release source and platform contract', () => {
  it('captures the dirty production source as a separate worktree snapshot', () => {
    const source = captureSourceProvenance(ROOT);
    expect(source.sourceKind).toBe('WORKTREE_SNAPSHOT');
    expect(source.baselineCommit).toMatch(/^[a-f0-9]{40}$/);
    expect(source.trackedDiffSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(source.sourceSnapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(
      source.sourceFiles.some((entry) => entry.path === 'apps/client/app/[...slug]/page.tsx'),
    ).toBe(true);
    const migrationPath = 'packages/database/drizzle/0016_gate_13_f3_web_funnel.sql';
    const migrationBytes = readFileSync(join(ROOT, migrationPath));
    expect(source.sourceFiles.find((entry) => entry.path === migrationPath)).toEqual({
      path: migrationPath,
      bytes: migrationBytes.length,
      sha256: createHash('sha256').update(migrationBytes).digest('hex'),
    });
    const trackedPaths = new Set(
      execFileSync('git', ['--no-optional-locks', 'ls-files', '-z'], {
        cwd: ROOT,
        encoding: 'utf8',
      }).split('\0'),
    );
    expect(
      source.untrackedProductionSourceManifest.some((entry) => entry.path === migrationPath),
    ).toBe(!trackedPaths.has(migrationPath));
    expect(source.sourceFiles.some((entry) => entry.path.startsWith('review/'))).toBe(false);
    expect(
      source.sourceFiles.some((entry) =>
        entry.path.startsWith('apps/wechat-miniapp/src/services/'),
      ),
    ).toBe(false);
    expect(
      source.sourceFiles.some(
        (entry) => entry.path === 'apps/wechat-miniapp/config/commercial-asset-approvals.json',
      ),
    ).toBe(true);
    expect(verifySourceProvenance(ROOT, source).sourceSnapshotSha256).toBe(
      source.sourceSnapshotSha256,
    );
    expect(() =>
      verifySourceProvenance(ROOT, { ...source, sourceSnapshotSha256: '0'.repeat(64) }),
    ).toThrow(/aggregate/);
  });

  it('includes Next catch-all routes without treating dots in filenames as traversal', () => {
    for (const name of [
      'apps/client/app/[...slug]/page.tsx',
      'apps/client/app/[...anything]/page.tsx',
      'apps/client/app/foo/page.tsx',
      'apps/client/app/.well-known/example',
      'apps/client/app/release..notes.ts',
      'apps\\client\\app\\[...slug]\\page.tsx',
    ]) {
      expect(isProductionSourcePath(name), name).toBe(true);
    }
  });

  it('rejects parent traversal segments and absolute source paths on both platforms', () => {
    for (const name of [
      '../secret',
      'foo/../secret',
      '../../secret',
      '..\\secret',
      'foo\\..\\secret',
      'apps/client/../secret',
      'apps\\client\\..\\secret',
      '/apps/client/app/page.tsx',
      'C:/apps/client/app/page.tsx',
      'C:\\apps\\client\\app\\page.tsx',
      '\\\\server\\share\\apps\\client\\app\\page.tsx',
    ]) {
      expect(isProductionSourcePath(name), name).toBe(false);
    }
  });

  it('keeps review, Studio, Mini Program, and env files out of the build snapshot', () => {
    for (const path of [
      'review/GATE13_F3_WEB_FREE_LAUNCH/evidence/x.json',
      'apps/studio/app/page.tsx',
      'apps/wechat-miniapp/src/app.ts',
      'apps/client/.env.local',
      'apps/client/.next/server.js',
    ]) {
      expect(isProductionSourcePath(path)).toBe(false);
    }
    expect(isProductionSourcePath('apps/client/app/api/web-account/register/route.ts')).toBe(true);
    expect(isProductionSourcePath('tsconfig.base.json')).toBe(true);
    expect(isProductionSourcePath('apps/studio/package.json')).toBe(true);
    expect(isProductionSourcePath('apps/wechat-miniapp/package.json')).toBe(true);
    expect(isProductionSourcePath('packages/database/drizzle/0016_gate_13_f3_web_funnel.sql')).toBe(
      true,
    );
  });

  it('rejects host-side Windows production packaging', () => {
    if (process.platform === 'linux' && process.arch === 'x64')
      expect(requireLinuxBuild()).toBeUndefined();
    else expect(requireLinuxBuild).toThrow(/linux\/x64/);
  });

  it('rejects Windows native package paths and absolute build paths', () => {
    expect(isWindowsNativePath('node_modules/@next/swc-win32-x64-msvc/package.json')).toBe(true);
    expect(isWindowsNativePath('node_modules/other/runtime.dll')).toBe(true);
    expect(isWindowsNativePath('node_modules/@img/sharp-linux-x64/package.json')).toBe(false);
    expect(containsWindowsAbsolutePath('built at C:\\Users\\builder\\project')).toBe(true);
    expect(containsWindowsAbsolutePath('built at D:/Projects2/answer-mystery')).toBe(true);
    expect(containsWindowsAbsolutePath('/work3/apps/client')).toBe(false);
  });
});

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const BASELINE = 'd3a8b660c7e989b79c301930af4303af4d1448a6';
/** Test-only adapter from the reviewed commit, so pre-migration SQL never selects new columns. */
export async function loadGate6BaselineAdapter(): Promise<
  typeof import('../../packages/database/src')
> {
  const root = resolve('review/gate-7-world-character-rebuild-mega/baseline-database');
  const paths = execFileSync(
    'git',
    ['ls-tree', '-r', '--name-only', BASELINE, 'packages/database/src'],
    { encoding: 'utf8' },
  )
    .trim()
    .split(/\r?\n/);
  for (const path of paths) {
    if (!/^packages\/database\/src\/[a-z0-9/.-]+\.ts$/.test(path))
      throw new Error('Unexpected baseline adapter file');
    const target = resolve(root, path);
    if (!target.startsWith(root + sep)) throw new Error('Unsafe baseline adapter export');
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, execFileSync('git', ['show', `${BASELINE}:${path}`]));
  }
  writeFileSync(
    resolve(root, 'PROVENANCE.txt'),
    `Read-only git show export from ${BASELINE}. Test-only pre-migration database adapter. No checkout, reset, stash or temporary commit.\n`,
  );
  return import(
    /* @vite-ignore */ pathToFileURL(resolve(root, 'packages/database/src/index.ts')).href
  );
}

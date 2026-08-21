import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const requiredPaths = [
  '.env.example',
  'README.md',
  'apps/client/package.json',
  'apps/studio/package.json',
  'docs/architecture.md',
  'packages/personality-engine/package.json',
  'packages/payments/package.json',
  'pnpm-workspace.yaml',
];

await Promise.all(requiredPaths.map((path) => access(new URL(path, `file:///${projectRoot}/`))));

console.log('Gate 0 foundation structure is present.');

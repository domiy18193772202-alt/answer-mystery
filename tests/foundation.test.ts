import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

describe('Gate 0 workspace invariants', () => {
  it('registers application and shared-package workspaces', () => {
    const workspace = readFileSync(join(projectRoot, 'pnpm-workspace.yaml'), 'utf8');

    expect(workspace).toContain('apps/*');
    expect(workspace).toContain('packages/*');
  });

  it('keeps local payment in mock mode by default', () => {
    const environmentExample = readFileSync(join(projectRoot, '.env.example'), 'utf8');

    expect(environmentExample).toContain('PAYMENT_PROVIDER=mock');
  });
});

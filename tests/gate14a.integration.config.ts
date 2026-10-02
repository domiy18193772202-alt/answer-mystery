import { defineConfig } from 'vitest/config';
import base from '../vitest.config.js';

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ['tests/integration/gate14a-rbac-*.integration.test.ts'],
    exclude: ['**/node_modules/**'],
    fileParallelism: false,
  },
});

import { defineConfig } from 'vitest/config';
import base from '../../vitest.config.ts';
export default defineConfig({
  ...base,
  test: { ...base.test, exclude: ['**/node_modules/**'], fileParallelism: false, pool: 'forks' },
});

import { defineConfig } from 'vitest/config';
import foundation from '../../vitest.config';

export default defineConfig({
  ...foundation,
  test: {
    ...foundation.test,
    include: [
      'tests/integration/gate14a-rbac-http.integration.test.ts',
      'tests/integration/gate14a-rbac-postgres.integration.test.ts',
      'tests/integration/gate14b-identity-postgres.integration.test.ts',
    ],
    exclude: ['**/node_modules/**'],
    fileParallelism: false,
    pool: 'forks',
  },
});

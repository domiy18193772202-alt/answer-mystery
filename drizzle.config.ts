import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: [
    './packages/database/src/postgres/schema.ts',
    './packages/database/src/postgres/growth-schema.ts',
    './packages/database/src/postgres/operations-schema.ts',
  ],
  out: './packages/database/drizzle',
  strict: true,
  verbose: true,
});

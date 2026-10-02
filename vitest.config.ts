import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: {
      // `server-only` throws outside a React Server Component bundler context.
      // Unit tests that exercise Studio server logic need a no-op instead.
      'server-only': fileURLToPath(
        new URL('./tests/fixtures/server-only-stub.ts', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Import every node_modules dependency natively instead of evaluating it
    // through the Vite module runner. The Windows junction/mount-point anomaly
    // in this workspace causes the module runner to inline vitest packages,
    // which produces a second @vitest/runner instance and breaks `describe`
    // collection (see review/gate-5-multi-world-runtime-content-mega/).
    server: {
      deps: {
        // Externalize every node_modules package explicitly. On this machine the
        // Windows junction/mount-point anomaly makes vitest's isValidNodeImport
        // (fs reads through junctions) fail, so node_modules .js packages are
        // wrongly inlined by default; inlining vitest produces a second
        // @vitest/runner instance that breaks `describe` collection.
        external: [/[\\/]node_modules[\\/]/],
        // Workspace packages export TypeScript source directly (no dist build);
        // keep their bare @answer-mystery/* imports in the Vite module graph.
        inline: [/[\\/]node_modules[\\/]@answer-mystery[\\/]/],
      },
    },
    // Real PostgreSQL integration suites are excluded from the root run so that
    // parallel workers can never collectively exhaust the local test database's
    // connection budget. They are executed explicitly and serially by
    // `pnpm test:integration` (see package.json scripts and the official Gate
    // verification matrix in review/gate-5-multi-world-runtime-content-mega/).
    exclude: ['tests/integration/**', '**/node_modules/**'],
  },
});

import { defineConfig } from 'vitest/config';

// Integration suites (PostgreSQL) run explicitly and serially with a dedicated
// config so the root run's `tests/integration/**` exclusion does not swallow them.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['**/node_modules/**'],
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
    pool: 'forks',
    // Real PostgreSQL suites share one local container; run files serially in a
    // single fork so they never collectively exhaust the connection budget.
    fileParallelism: false,
  },
});

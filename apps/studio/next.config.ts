import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  agentRules: false,
  devIndicators: false,
  // The @answer-mystery/* workspace packages ship TypeScript source (no dist
  // build); Next.js must transpile them in the real pnpm monorepo.
  // postgres is a pure-JS driver that bundles cleanly with Turbopack, so it is
  // not externalized (externalization depends on the app-local node_modules
  // link and bundling is strictly more robust).
  transpilePackages: [
    '@answer-mystery/analytics',
    '@answer-mystery/payments',
    '@answer-mystery/referrals',
    '@answer-mystery/application',
    '@answer-mystery/auth',
    '@answer-mystery/config',
    '@answer-mystery/database',
    '@answer-mystery/domain',
    '@answer-mystery/personality-engine',
    '@answer-mystery/schemas',
  ],
};

export default nextConfig;

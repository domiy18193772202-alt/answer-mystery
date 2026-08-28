import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  agentRules: false,
  allowedDevOrigins: ['127.0.0.1'],
  devIndicators: false,
  // Two loopback review origins use independent host cookies without changing Origin checks.
  distDir:
    process.env.NODE_ENV !== 'production' && process.env.ANSWER_MYSTERY_REVIEW_SESSION === 'invitee'
      ? '.next/invitee'
      : '.next',
  // postgres is a pure-JS ESM/CJS driver and bundles cleanly with Turbopack;
  // externalizing it relies on the app-local node_modules link which a pnpm
  // workspace provides, but bundling is strictly more robust.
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

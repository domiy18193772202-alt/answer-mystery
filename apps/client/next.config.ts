import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  agentRules: false,
  allowedDevOrigins: ['127.0.0.1'],
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    const scriptPolicy =
      process.env.NODE_ENV === 'production'
        ? "script-src 'self' 'unsafe-inline'"
        : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
    const headers = [
      {
        key: 'Content-Security-Policy',
        value: `default-src 'self'; base-uri 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: https:; object-src 'none'; ${scriptPolicy}; style-src 'self' 'unsafe-inline'`,
      },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
    ];
    if (process.env.NODE_ENV === 'production') {
      headers.push({
        key: 'Strict-Transport-Security',
        value: 'max-age=31536000; includeSubDomains',
      });
    }
    return [{ source: '/:path*', headers }];
  },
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

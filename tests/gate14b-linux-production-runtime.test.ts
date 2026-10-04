import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CLIENT_REQUIRED_ENV_KEYS,
  STUDIO_REQUIRED_ENV_KEYS,
  productionRuntimeContract,
} from '../scripts/gate-14b/production-runtime-contract.mjs';
const values: Record<string, string | undefined> = {
  NODE_ENV: 'production',
  ANSWER_MYSTERY_ENV: 'PRODUCTION',
  DATABASE_URL:
    'postgres://answer_mystery_app:Q5m8T1v4x7z2@127.0.0.1:5432/answer_mystery?sslmode=disable',
  ANSWER_MYSTERY_DATABASE_HOSTING: 'SELF_HOSTED_SAME_HOST',
  HOSTNAME: '127.0.0.1',
  PORT: '3001',
  PAYMENT_PROVIDER: 'disabled',
  LOG_LEVEL: 'info',
  ANSWER_MYSTERY_TRUST_PROXY: '1',
  ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'false',
  ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'false',
  ANSWER_MYSTERY_APP_ORIGIN: 'https://app.answer.cn',
  ANSWER_MYSTERY_API_ORIGIN: 'https://app.answer.cn',
  ANSWER_MYSTERY_ASSET_BASE_URL: 'https://assets.answer.cn',
  ANSWER_MYSTERY_STUDIO_ORIGIN: 'https://studio.answer.cn',
  ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'postgres',
  AUTH_PROVIDER: 'disabled',
  WECHAT_LOGIN_ENABLED: 'false',
  WEB_CREDENTIAL_AUTH_ENABLED: 'true',
  ANSWER_MYSTERY_RATE_LIMIT_STORE: 'postgres',
  ANSWER_MYSTERY_STUDIO_MOCK_ADMIN: 'false',
  ANSWER_MYSTERY_STUDIO_IDENTITY_PROVIDER: 'signed_gateway',
  STUDIO_IDENTITY_ISSUER: 'https://identity.answer.cn',
  STUDIO_IDENTITY_LOGIN_URL: 'https://identity.answer.cn/login',
  STUDIO_IDENTITY_KEY_ID: 'isolated-k1',
  STUDIO_IDENTITY_PUBLIC_KEY: generateKeyPairSync('ed25519')
    .publicKey.export({ type: 'spki', format: 'pem' })
    .toString(),
  STUDIO_RECOVERY_MODE: 'READ_ONLY',
};
for (const key of CLIENT_REQUIRED_ENV_KEYS) values[key] ??= 'a'.repeat(64);
describe('Gate14B Linux production wrapper configuration gate', () => {
  it('admits only explicit production contracts and keeps locked schema17 admin identity not ready', () => {
    expect(productionRuntimeContract('client', '0018', values)).toMatchObject({
      bind: '127.0.0.1',
      ssl: false,
    });
    expect(productionRuntimeContract('studio', '0018', values)).toMatchObject({
      adminReadiness: 'CONTRACT_CONFIGURED_EXTERNAL_INTEGRATION_PENDING',
    });
    expect(productionRuntimeContract('studio', '0017', values).adminReadiness).toContain(
      'NOT_READY',
    );
  });
  it.each([
    ...new Set([
      ...CLIENT_REQUIRED_ENV_KEYS,
      ...STUDIO_REQUIRED_ENV_KEYS,
      'DATABASE_URL',
      'ANSWER_MYSTERY_ENV',
      'HOSTNAME',
      'PORT',
    ]),
  ])('requires %s without a development fallback', (key) => {
    const app =
      STUDIO_REQUIRED_ENV_KEYS.includes(key) && !CLIENT_REQUIRED_ENV_KEYS.includes(key)
        ? 'studio'
        : 'client';
    expect(() => productionRuntimeContract(app, '0018', { ...values, [key]: undefined })).toThrow(
      'RUNTIME_CONFIGURATION_REQUIRED',
    );
  });
  it.each([
    { HOSTNAME: '0.0.0.0' },
    { NODE_ENV: 'development' },
    { AUTH_PROVIDER: 'mock' },
    { PAYMENT_PROVIDER: 'mock' },
    { MOCK_AUTH_SESSION_SECRET: 'forbidden' },
    { ANSWER_MYSTERY_STUDIO_INTERACTIVE_PREVIEW: 'true' },
    { ANSWER_MYSTERY_APP_ORIGIN: 'https://localhost' },
    { DATABASE_URL: 'postgres://postgres:postgres@127.0.0.1/answer_mystery' },
  ])('rejects unsafe production configuration %j', (change) => {
    expect(() => productionRuntimeContract('client', '0018', { ...values, ...change })).toThrow();
  });
});

import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { requireProductionStatusUrl } from '../packages/database/scripts/migration-support.mjs';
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

const recoveryValues = {
  ...values,
  ANSWER_MYSTERY_RECOVERY_MODE: 'SCHEMA17',
  ANSWER_MYSTERY_RECOVERY_DATABASE_PORT: '5433',
  DATABASE_URL: values.DATABASE_URL!.replace(':5432/', ':5433/'),
};
describe('schema17 recovery Web database port contract', () => {
  it.each(['0017', '0018'])('keeps normal %s production restricted to port 5432', (schema) => {
    expect(productionRuntimeContract('client', schema, values).ssl).toBe(false);
    expect(() =>
      productionRuntimeContract('client', schema, {
        ...values,
        DATABASE_URL: recoveryValues.DATABASE_URL,
      }),
    ).toThrow('PRODUCTION_DATABASE_PORT_REQUIRES_5432');
  });
  it('admits explicitly declared recovery 5433 and canonical 5432 without changing the actual URL', () => {
    const originalUrl = recoveryValues.DATABASE_URL;
    expect(productionRuntimeContract('client', '0017', recoveryValues)).toMatchObject({
      schema: '0017',
      ssl: false,
      requiredEnvKeys: expect.arrayContaining([
        'ANSWER_MYSTERY_RECOVERY_MODE',
        'ANSWER_MYSTERY_RECOVERY_DATABASE_PORT',
      ]),
    });
    expect(recoveryValues.DATABASE_URL).toBe(originalUrl);
    expect(
      productionRuntimeContract('client', '0017', {
        ...recoveryValues,
        DATABASE_URL: values.DATABASE_URL,
      }).ssl,
    ).toBe(false);
  });
  it.each(['localhost', '127.0.0.2', '[::1]', '0.0.0.0', '10.0.0.1', 'db.answer.cn'])(
    'rejects recovery host %s',
    (host) => {
      expect(() =>
        productionRuntimeContract('client', '0017', {
          ...recoveryValues,
          DATABASE_URL: recoveryValues.DATABASE_URL.replace('127.0.0.1', host),
        }),
      ).toThrow('INVALID_SCHEMA17_RECOVERY_DATABASE_CONFIGURATION');
    },
  );
  it.each([
    { ANSWER_MYSTERY_RECOVERY_MODE: undefined },
    { ANSWER_MYSTERY_RECOVERY_MODE: 'true' },
    { ANSWER_MYSTERY_RECOVERY_DATABASE_PORT: undefined },
    { ANSWER_MYSTERY_RECOVERY_DATABASE_PORT: '5434' },
    { DATABASE_URL: recoveryValues.DATABASE_URL.replace(':5433/', ':5434/') },
    { ANSWER_MYSTERY_DATABASE_HOSTING: 'MANAGED_REMOTE' },
  ])('rejects an incomplete or non-approved recovery declaration %j', (change) => {
    expect(() =>
      productionRuntimeContract('client', '0017', { ...recoveryValues, ...change }),
    ).toThrow();
  });
  it.each(['5432', '5433'])('never applies the recovery exception to schema18 on %s', (port) => {
    expect(() =>
      productionRuntimeContract('client', '0018', {
        ...recoveryValues,
        DATABASE_URL: recoveryValues.DATABASE_URL.replace(':5433/', `:${port}/`),
      }),
    ).toThrow('INVALID_SCHEMA17_RECOVERY_DATABASE_CONFIGURATION');
  });
  it('does not grant this Web exception to Studio', () => {
    expect(() => productionRuntimeContract('studio', '0017', recoveryValues)).toThrow(
      'INVALID_SCHEMA17_RECOVERY_DATABASE_CONFIGURATION',
    );
  });
  it.each([
    { HOSTNAME: '0.0.0.0' },
    { NODE_ENV: 'development' },
    { ANSWER_MYSTERY_ENV: 'TEST' },
    { AUTH_PROVIDER: 'mock' },
    { PAYMENT_PROVIDER: 'mock' },
    { MOCK_AUTH_SESSION_SECRET: 'forbidden' },
    { ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'true' },
    { ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'true' },
    { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
    { DATABASE_URL: recoveryValues.DATABASE_URL.replace('answer_mystery_app:', 'postgres:') },
    { DATABASE_URL: recoveryValues.DATABASE_URL.replace('/answer_mystery?', '/other?') },
    { DATABASE_URL: recoveryValues.DATABASE_URL.replace('sslmode=disable', 'sslmode=require') },
    { DATABASE_URL: recoveryValues.DATABASE_URL + '&host=10.0.0.1' },
  ])('retains production fail-closed checks in recovery %j', (change) => {
    expect(() =>
      productionRuntimeContract('client', '0017', { ...recoveryValues, ...change }),
    ).toThrow();
  });
  it('keeps the formal migration URL contract restricted to canonical port 5432', () => {
    expect(() =>
      requireProductionStatusUrl({
        ...recoveryValues,
        DATABASE_URL: recoveryValues.DATABASE_URL.replace(
          'answer_mystery_app:',
          'answer_mystery_migrator:',
        ),
      }),
    ).toThrow('127.0.0.1:5432');
  });
});

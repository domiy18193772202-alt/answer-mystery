import { describe, expect, it, vi } from 'vitest';
import { loadServerRuntimeConfig } from '../apps/client/app/_server/config';
import { productionRuntimeContract } from '../scripts/gate-14b/production-runtime-contract.mjs';

const compiledSchema = vi.hoisted(() => ({ tag: '0017_gate14a_admin_governance' }));
vi.mock('../packages/database/schema-version.json', () => ({
  default: {
    get requiredMigrationTag() {
      return compiledSchema.tag;
    },
  },
}));
const values = {
  NODE_ENV: 'production',
  ANSWER_MYSTERY_ENV: 'PRODUCTION',
  HOSTNAME: '127.0.0.1',
  PORT: '3000',
  ANSWER_MYSTERY_APP_ORIGIN: 'https://daanmijing.cn',
  ANSWER_MYSTERY_API_ORIGIN: 'https://daanmijing.cn',
  ANSWER_MYSTERY_ASSET_BASE_URL: 'https://daanmijing.cn',
  ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'postgres',
  ANSWER_MYSTERY_DATABASE_HOSTING: 'SELF_HOSTED_SAME_HOST',
  DATABASE_URL:
    'postgres://answer_mystery_app:9De8Lf73Qm5Rw8z7@127.0.0.1:5432/answer_mystery?sslmode=disable',
  GUEST_SESSION_HMAC_KEYS: `v1:${'g'.repeat(48)}`,
  GUEST_SESSION_HMAC_CURRENT_VERSION: 'v1',
  AUTH_SESSION_HMAC_KEYS: `v1:${'a'.repeat(48)}`,
  AUTH_SESSION_HMAC_CURRENT_VERSION: 'v1',
  WEB_CREDENTIAL_AUTH_ENABLED: 'true',
  WEB_CREDENTIAL_PEPPER: 'p'.repeat(48),
  WECHAT_LOGIN_ENABLED: 'false',
  AUTH_PROVIDER: 'disabled',
  PAYMENT_PROVIDER: 'disabled',
  ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY: 'r'.repeat(48),
  ANSWER_MYSTERY_RATE_LIMIT_STORE: 'postgres',
  ANSWER_MYSTERY_INSTANCE_COUNT: '1',
  ANSWER_MYSTERY_DISTRIBUTED_MODE: 'false',
  ANSWER_MYSTERY_TRUST_PROXY: '1',
  ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'false',
  ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'false',
  ANSWER_MYSTERY_BUILD_VERSION: 'schema17-recovery',
  ANSWER_MYSTERY_BUILD_COMMIT: '0d47f9c1794df287d04d18ba9cee9e62caa67fd6',
  ANSWER_MYSTERY_BUILD_TIME: '2026-10-05T02:00:00Z',
  ANSWER_MYSTERY_LEGAL_OPERATOR_NAME: 'Human Confirmed Operator',
  ANSWER_MYSTERY_SUPPORT_EMAIL: 'support@answer.cn',
  ANSWER_MYSTERY_POLICY_EFFECTIVE_DATE: '2026-10-05',
  LOG_LEVEL: 'info',
};
const recovery = {
  ...values,
  DATABASE_URL: values.DATABASE_URL.replace(':5432/', ':5433/'),
  ANSWER_MYSTERY_RECOVERY_MODE: 'SCHEMA17',
  ANSWER_MYSTERY_RECOVERY_DATABASE_PORT: '5433',
};

describe('client instrumentation configuration and wrapper share the recovery port contract', () => {
  it.each(['0017', '0018'])(
    'admits normal %s 5432 and rejects normal 5433 in both callers',
    (schema) => {
      compiledSchema.tag = schema + '_compiled_catalog';
      expect(loadServerRuntimeConfig(values).databaseUrl).toBe(values.DATABASE_URL);
      expect(productionRuntimeContract('client', schema, values).ssl).toBe(false);
      for (const caller of [
        () => loadServerRuntimeConfig({ ...values, DATABASE_URL: recovery.DATABASE_URL }),
        () =>
          productionRuntimeContract('client', schema, {
            ...values,
            DATABASE_URL: recovery.DATABASE_URL,
          }),
      ])
        expect(caller).toThrow('PRODUCTION_DATABASE_PORT_REQUIRES_5432');
    },
  );
  it.each(['5433', '5432'])(
    'admits schema17 recovery on %s without rewriting the connection URL',
    (port) => {
      compiledSchema.tag = '0017_gate14a_admin_governance';
      const input = {
        ...recovery,
        DATABASE_URL: recovery.DATABASE_URL.replace(':5433/', `:${port}/`),
      };
      expect(loadServerRuntimeConfig(input)).toMatchObject({
        databaseUrl: input.DATABASE_URL,
        databaseTlsMode: 'disable',
      });
      expect(productionRuntimeContract('client', '0017', input).ssl).toBe(false);
    },
  );
  it.each(['0016', '0018'])('rejects recovery when the compiled catalog is %s', (schema) => {
    compiledSchema.tag = schema + '_compiled_catalog';
    expect(() => loadServerRuntimeConfig(recovery)).toThrow(
      'INVALID_SCHEMA17_RECOVERY_DATABASE_CONFIGURATION',
    );
  });
  it.each([
    { ANSWER_MYSTERY_RECOVERY_MODE: undefined },
    { ANSWER_MYSTERY_RECOVERY_MODE: 'enabled' },
    { ANSWER_MYSTERY_RECOVERY_DATABASE_PORT: undefined },
    { ANSWER_MYSTERY_RECOVERY_DATABASE_PORT: '5434' },
    { ANSWER_MYSTERY_DATABASE_HOSTING: 'MANAGED_REMOTE' },
    { DATABASE_URL: recovery.DATABASE_URL.replace('127.0.0.1', 'localhost') },
    { DATABASE_URL: recovery.DATABASE_URL.replace('127.0.0.1', '0.0.0.0') },
    { DATABASE_URL: recovery.DATABASE_URL.replace('127.0.0.1', '10.0.0.1') },
    { DATABASE_URL: recovery.DATABASE_URL.replace(':5433/', ':5434/') },
    { DATABASE_URL: recovery.DATABASE_URL.replace('answer_mystery_app:', 'postgres:') },
    { DATABASE_URL: recovery.DATABASE_URL.replace('/answer_mystery?', '/other?') },
    { DATABASE_URL: recovery.DATABASE_URL.replace('sslmode=disable', 'sslmode=require') },
    { DATABASE_URL: recovery.DATABASE_URL + '&host=10.0.0.1' },
    { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
    { AUTH_PROVIDER: 'mock' },
    { PAYMENT_PROVIDER: 'mock' },
    { ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'true' },
    { ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'true' },
  ])('rejects unsafe recovery in both callers %j', (change) => {
    compiledSchema.tag = '0017_gate14a_admin_governance';
    const input = { ...recovery, ...change };
    expect(() => loadServerRuntimeConfig(input)).toThrow();
    expect(() => productionRuntimeContract('client', '0017', input)).toThrow();
  });
});

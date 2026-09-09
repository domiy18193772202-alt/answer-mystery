import { randomBytes } from 'node:crypto';
import type { OpaqueTokenKey } from '@answer-mystery/auth';

export type ServerEnvironment = 'development' | 'test' | 'production';
export type AnswerMysteryEnvironment =
  'LOCAL_REVIEW' | 'WECHAT_DEV' | 'STAGING_FUTURE' | 'PRODUCTION_FUTURE';
export type PersistenceProvider = 'memory' | 'postgres';
export type RateLimitStoreProvider = 'memory' | 'shared';
export type ServerLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface ServerRuntimeConfig {
  readonly environment: ServerEnvironment;
  readonly answerMysteryEnvironment: AnswerMysteryEnvironment;
  readonly applicationOrigin: string;
  readonly apiOrigin: string;
  readonly assetBaseUrl: string;
  readonly persistenceProvider: PersistenceProvider;
  readonly databaseUrl: string | null;
  readonly guestTokenKeys: readonly OpaqueTokenKey[];
  readonly guestTokenCurrentVersion: string;
  readonly authTokenKeys: readonly OpaqueTokenKey[];
  readonly authTokenCurrentVersion: string;
  readonly mockAuthTokenKey: Uint8Array | null;
  readonly rateLimitSubjectHmacKey: Uint8Array;
  readonly rateLimitStoreProvider: RateLimitStoreProvider;
  readonly instanceCount: number;
  readonly distributedMode: boolean;
  readonly trustedProxy: boolean;
  readonly wechatLoginEnabled: boolean;
  readonly wechatAppId: string | null;
  readonly wechatAppSecret: string | null;
  readonly logLevel: ServerLogLevel;
}

export interface ServerEnvironmentValues {
  readonly NODE_ENV?: string;
  readonly ANSWER_MYSTERY_ENV?: string;
  readonly ANSWER_MYSTERY_APP_ORIGIN?: string;
  readonly ANSWER_MYSTERY_API_ORIGIN?: string;
  readonly ANSWER_MYSTERY_ASSET_BASE_URL?: string;
  readonly ASSET_BASE_URL?: string;
  readonly NEXT_PUBLIC_CLIENT_ORIGIN?: string;
  readonly ANSWER_MYSTERY_PERSISTENCE_PROVIDER?: string;
  readonly PERSISTENCE?: string;
  readonly DATABASE_URL?: string;
  readonly GUEST_SESSION_HMAC_KEYS?: string;
  readonly GUEST_SESSION_HMAC_CURRENT_VERSION?: string;
  readonly AUTH_SESSION_HMAC_KEYS?: string;
  readonly AUTH_SESSION_HMAC_CURRENT_VERSION?: string;
  readonly MOCK_AUTH_SESSION_SECRET?: string;
  readonly AUTH_PROVIDER?: string;
  readonly ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY?: string;
  readonly ANSWER_MYSTERY_RATE_LIMIT_STORE?: string;
  readonly ANSWER_MYSTERY_INSTANCE_COUNT?: string;
  readonly ANSWER_MYSTERY_DISTRIBUTED_MODE?: string;
  readonly ANSWER_MYSTERY_TRUST_PROXY?: string;
  /** Gate 3C-R1 compatibility; prefer GUEST_SESSION_HMAC_KEYS. */
  readonly ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY?: string;
  readonly ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY_VERSION?: string;
  readonly WECHAT_LOGIN_ENABLED?: string;
  readonly WECHAT_APP_ID?: string;
  readonly WECHAT_APP_SECRET?: string;
  readonly LOG_LEVEL?: string;
}

function environmentFrom(value: string | undefined): ServerEnvironment {
  if (value === 'production' || value === 'test') return value;
  return 'development';
}

function answerMysteryEnvironmentFrom(
  value: string | undefined,
  environment: ServerEnvironment,
): AnswerMysteryEnvironment {
  if (value === undefined || value === '') {
    return environment === 'production' ? 'PRODUCTION_FUTURE' : 'LOCAL_REVIEW';
  }
  if (
    value === 'LOCAL_REVIEW' ||
    value === 'WECHAT_DEV' ||
    value === 'STAGING_FUTURE' ||
    value === 'PRODUCTION_FUTURE'
  ) {
    return value;
  }
  throw new Error(
    'ANSWER_MYSTERY_ENV must be LOCAL_REVIEW, WECHAT_DEV, STAGING_FUTURE, or PRODUCTION_FUTURE',
  );
}

function isLoopback(hostname: string): boolean {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}

function parseOrigin(
  value: string | undefined,
  environment: ServerEnvironment,
  answerMysteryEnvironment: AnswerMysteryEnvironment,
  label = 'ANSWER_MYSTERY_APP_ORIGIN',
): string {
  if (!value) {
    if (
      environment === 'production' ||
      answerMysteryEnvironment === 'STAGING_FUTURE' ||
      answerMysteryEnvironment === 'PRODUCTION_FUTURE'
    ) {
      throw new Error(`${label} is required in production`);
    }
    return 'http://localhost:3000';
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid HTTP(S) origin`);
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error(`${label} must be an origin without path or credentials`);
  }
  if (
    answerMysteryEnvironment === 'STAGING_FUTURE' ||
    answerMysteryEnvironment === 'PRODUCTION_FUTURE'
  ) {
    if (url.protocol !== 'https:' || isLoopback(url.hostname)) {
      throw new Error(`${label} must use non-loopback HTTPS in future release environments`);
    }
  }
  return url.origin;
}

function parseProvider(
  value: string | undefined,
  environment: ServerEnvironment,
): PersistenceProvider {
  const provider = value ?? (environment === 'production' ? 'postgres' : 'memory');
  if (provider !== 'memory' && provider !== 'postgres') {
    throw new Error('ANSWER_MYSTERY_PERSISTENCE_PROVIDER must be memory or postgres');
  }
  if (environment === 'production' && provider !== 'postgres') {
    throw new Error('Production persistence must use postgres');
  }
  return provider;
}

function assertVersion(version: string): string {
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(version)) {
    throw new Error('Guest HMAC key versions must use 1-64 safe characters');
  }
  return version;
}

function parseTrustedProxy(value: string | undefined): boolean {
  if (value === undefined || value === '0') return false;
  if (value === '1') return true;
  throw new Error('ANSWER_MYSTERY_TRUST_PROXY must be 0 or 1');
}

function parseBoolean(value: string | undefined, label: string, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  throw new Error(`${label} must be true/false or 1/0`);
}

function parseInstanceCount(value: string | undefined): number {
  if (value === undefined || value === '') return 1;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 1024) {
    throw new Error('ANSWER_MYSTERY_INSTANCE_COUNT must be an integer between 1 and 1024');
  }
  return parsed;
}

function parseRateLimitStore(value: string | undefined): RateLimitStoreProvider {
  const provider = value ?? 'memory';
  if (provider !== 'memory' && provider !== 'shared') {
    throw new Error('ANSWER_MYSTERY_RATE_LIMIT_STORE must be memory or shared');
  }
  return provider;
}

function parseLogLevel(value: string | undefined, environment: ServerEnvironment): ServerLogLevel {
  const level = value ?? (environment === 'production' ? 'info' : 'debug');
  if (level === 'debug' || level === 'info' || level === 'warn' || level === 'error') return level;
  throw new Error('LOG_LEVEL must be debug, info, warn, or error');
}

function configuredGuestKeys(values: ServerEnvironmentValues): {
  keys: readonly OpaqueTokenKey[];
  currentVersion: string | undefined;
} | null {
  if (values.GUEST_SESSION_HMAC_KEYS) {
    const keys = values.GUEST_SESSION_HMAC_KEYS.split(',').map((entry) => {
      const separator = entry.indexOf(':');
      if (separator <= 0) throw new Error('GUEST_SESSION_HMAC_KEYS has an invalid entry');
      const version = assertVersion(entry.slice(0, separator).trim());
      const secret = entry.slice(separator + 1);
      if (Buffer.byteLength(secret, 'utf8') < 32) {
        throw new Error('Each Guest HMAC key must contain at least 256 bits');
      }
      return { version, secret } satisfies OpaqueTokenKey;
    });
    if (new Set(keys.map((key) => key.version)).size !== keys.length) {
      throw new Error('GUEST_SESSION_HMAC_KEYS versions must be unique');
    }
    return { keys, currentVersion: values.GUEST_SESSION_HMAC_CURRENT_VERSION };
  }

  if (values.ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY) {
    const secret = values.ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY;
    if (Buffer.byteLength(secret, 'utf8') < 32) {
      throw new Error('ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY must contain at least 256 bits');
    }
    const version = assertVersion(
      values.ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY_VERSION ?? 'configured-v1',
    );
    return { keys: [{ version, secret }], currentVersion: version };
  }
  return null;
}

function configuredAuthKeys(values: ServerEnvironmentValues): {
  keys: readonly OpaqueTokenKey[];
  currentVersion: string;
} | null {
  if (!values.AUTH_SESSION_HMAC_KEYS) return null;
  const keys = values.AUTH_SESSION_HMAC_KEYS.split(',').map((entry) => {
    const separator = entry.indexOf(':');
    if (separator <= 0) throw new Error('AUTH_SESSION_HMAC_KEYS has an invalid entry');
    const version = assertVersion(entry.slice(0, separator).trim());
    const secret = entry.slice(separator + 1);
    if (Buffer.byteLength(secret, 'utf8') < 32) {
      throw new Error('Each Auth session HMAC key must contain at least 256 bits');
    }
    return { version, secret } satisfies OpaqueTokenKey;
  });
  if (new Set(keys.map((key) => key.version)).size !== keys.length) {
    throw new Error('AUTH_SESSION_HMAC_KEYS versions must be unique');
  }
  const currentVersion = values.AUTH_SESSION_HMAC_CURRENT_VERSION;
  if (!currentVersion) {
    throw new Error('AUTH_SESSION_HMAC_CURRENT_VERSION is required with configured keys');
  }
  assertVersion(currentVersion);
  if (!keys.some((key) => key.version === currentVersion)) {
    throw new Error('AUTH_SESSION_HMAC_CURRENT_VERSION is not present in configured keys');
  }
  return { keys, currentVersion };
}

export function loadServerRuntimeConfig(
  values: ServerEnvironmentValues = process.env,
  randomKey: (size: number) => Uint8Array = randomBytes,
): ServerRuntimeConfig {
  const environment = environmentFrom(values.NODE_ENV);
  const answerMysteryEnvironment = answerMysteryEnvironmentFrom(
    values.ANSWER_MYSTERY_ENV,
    environment,
  );
  const isReleaseEnvironment =
    answerMysteryEnvironment === 'STAGING_FUTURE' ||
    answerMysteryEnvironment === 'PRODUCTION_FUTURE';
  if (
    environment === 'production' &&
    answerMysteryEnvironment !== 'STAGING_FUTURE' &&
    answerMysteryEnvironment !== 'PRODUCTION_FUTURE'
  ) {
    throw new Error('NODE_ENV=production requires STAGING_FUTURE or PRODUCTION_FUTURE');
  }
  const configured = configuredGuestKeys(values);
  const trustedProxy = parseTrustedProxy(values.ANSWER_MYSTERY_TRUST_PROXY);
  if (isReleaseEnvironment && !configured) {
    throw new Error('A Guest HMAC_KEY is required in production');
  }
  const applicationOrigin = parseOrigin(
    values.ANSWER_MYSTERY_APP_ORIGIN ?? values.NEXT_PUBLIC_CLIENT_ORIGIN,
    environment,
    answerMysteryEnvironment,
  );
  const apiOrigin = parseOrigin(
    values.ANSWER_MYSTERY_API_ORIGIN ?? applicationOrigin,
    environment,
    answerMysteryEnvironment,
    'ANSWER_MYSTERY_API_ORIGIN',
  );
  const assetBaseUrl = parseOrigin(
    values.ANSWER_MYSTERY_ASSET_BASE_URL ?? values.ASSET_BASE_URL ?? apiOrigin,
    environment,
    answerMysteryEnvironment,
    'ANSWER_MYSTERY_ASSET_BASE_URL',
  );
  const persistenceProvider = parseProvider(
    values.ANSWER_MYSTERY_PERSISTENCE_PROVIDER ?? values.PERSISTENCE,
    environment,
  );
  const databaseUrl = values.DATABASE_URL ?? null;
  if (persistenceProvider === 'postgres' && !databaseUrl) {
    throw new Error('DATABASE_URL is required when PostgreSQL persistence is selected');
  }

  const ephemeralVersion = 'ephemeral-v1';
  const guestTokenKeys = configured?.keys ?? [{ version: ephemeralVersion, secret: randomKey(32) }];
  if (configured && !configured.currentVersion) {
    throw new Error('GUEST_SESSION_HMAC_CURRENT_VERSION is required with configured keys');
  }
  const guestTokenCurrentVersion = assertVersion(
    configured?.currentVersion ?? (configured ? '' : ephemeralVersion),
  );
  if (!guestTokenKeys.some((key) => key.version === guestTokenCurrentVersion)) {
    throw new Error('GUEST_SESSION_HMAC_CURRENT_VERSION is not present in configured keys');
  }

  const wechatLoginEnabled = parseBoolean(
    values.WECHAT_LOGIN_ENABLED,
    'WECHAT_LOGIN_ENABLED',
    false,
  );
  if (isReleaseEnvironment && persistenceProvider !== 'postgres') {
    throw new Error('Future release environments require PostgreSQL persistence');
  }
  const configuredAuth = configuredAuthKeys(values);
  if (isReleaseEnvironment && wechatLoginEnabled && !configuredAuth) {
    throw new Error('Auth session HMAC keys are required when WeChat login is enabled');
  }
  const authTokenKeys = configuredAuth?.keys ?? [
    { version: 'ephemeral-auth-v1', secret: randomKey(32) },
  ];
  const authTokenCurrentVersion = configuredAuth?.currentVersion ?? 'ephemeral-auth-v1';

  const wechatAppId = values.WECHAT_APP_ID?.trim() || null;
  const wechatAppSecret = values.WECHAT_APP_SECRET || null;
  if (wechatLoginEnabled) {
    if (!wechatAppId || !/^wx[a-f0-9]{16}$/i.test(wechatAppId)) {
      throw new Error('WECHAT_APP_ID is required and must be a valid Mini Program AppID');
    }
    if (
      !wechatAppSecret ||
      Buffer.byteLength(wechatAppSecret, 'utf8') < 16 ||
      Buffer.byteLength(wechatAppSecret, 'utf8') > 256
    ) {
      throw new Error('WECHAT_APP_SECRET is required server-side when WeChat login is enabled');
    }
  }

  if (isReleaseEnvironment && values.AUTH_PROVIDER === 'mock') {
    throw new Error('Mock Auth is unavailable in production');
  }
  const configuredRateLimitKey = values.ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY;
  if (configuredRateLimitKey && Buffer.byteLength(configuredRateLimitKey, 'utf8') < 32) {
    throw new Error('ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY must contain at least 256 bits');
  }
  if (isReleaseEnvironment && !configuredRateLimitKey) {
    throw new Error('A rate-limit HMAC key is required in production');
  }
  if (isReleaseEnvironment && !trustedProxy) {
    throw new Error('A trusted proxy client-IP boundary is required in production');
  }
  const rateLimitSubjectHmacKey = configuredRateLimitKey
    ? Buffer.from(configuredRateLimitKey, 'utf8')
    : randomKey(32);
  const rateLimitStoreProvider = parseRateLimitStore(values.ANSWER_MYSTERY_RATE_LIMIT_STORE);
  const instanceCount = parseInstanceCount(values.ANSWER_MYSTERY_INSTANCE_COUNT);
  const distributedMode = parseBoolean(
    values.ANSWER_MYSTERY_DISTRIBUTED_MODE,
    'ANSWER_MYSTERY_DISTRIBUTED_MODE',
    false,
  );
  let mockAuthTokenKey: Uint8Array | null = null;
  if (!isReleaseEnvironment) {
    const configuredMockSecret = values.MOCK_AUTH_SESSION_SECRET;
    if (configuredMockSecret && Buffer.byteLength(configuredMockSecret, 'utf8') < 32) {
      throw new Error('MOCK_AUTH_SESSION_SECRET must contain at least 256 bits');
    }
    mockAuthTokenKey = configuredMockSecret
      ? Buffer.from(configuredMockSecret, 'utf8')
      : randomKey(32);
  }

  const logLevel = parseLogLevel(values.LOG_LEVEL, environment);
  if (
    (answerMysteryEnvironment === 'STAGING_FUTURE' ||
      answerMysteryEnvironment === 'PRODUCTION_FUTURE') &&
    logLevel === 'debug'
  ) {
    throw new Error('Future release environments cannot enable debug logging');
  }

  return {
    environment,
    answerMysteryEnvironment,
    applicationOrigin,
    apiOrigin,
    assetBaseUrl,
    persistenceProvider,
    databaseUrl,
    guestTokenKeys,
    guestTokenCurrentVersion,
    authTokenKeys,
    authTokenCurrentVersion,
    mockAuthTokenKey,
    rateLimitSubjectHmacKey,
    rateLimitStoreProvider,
    instanceCount,
    distributedMode,
    trustedProxy,
    wechatLoginEnabled,
    wechatAppId,
    wechatAppSecret,
    logLevel,
  };
}

import { randomBytes } from 'node:crypto';
import type { OpaqueTokenKey } from '@answer-mystery/auth';

export type ServerEnvironment = 'development' | 'test' | 'production';
export type PersistenceProvider = 'memory' | 'postgres';

export interface ServerRuntimeConfig {
  readonly environment: ServerEnvironment;
  readonly applicationOrigin: string;
  readonly persistenceProvider: PersistenceProvider;
  readonly databaseUrl: string | null;
  readonly guestTokenKeys: readonly OpaqueTokenKey[];
  readonly guestTokenCurrentVersion: string;
  readonly mockAuthTokenKey: Uint8Array | null;
  readonly rateLimitSubjectHmacKey: Uint8Array;
  readonly trustedProxy: boolean;
}

export interface ServerEnvironmentValues {
  readonly NODE_ENV?: string;
  readonly ANSWER_MYSTERY_APP_ORIGIN?: string;
  readonly NEXT_PUBLIC_CLIENT_ORIGIN?: string;
  readonly ANSWER_MYSTERY_PERSISTENCE_PROVIDER?: string;
  readonly PERSISTENCE?: string;
  readonly DATABASE_URL?: string;
  readonly GUEST_SESSION_HMAC_KEYS?: string;
  readonly GUEST_SESSION_HMAC_CURRENT_VERSION?: string;
  readonly MOCK_AUTH_SESSION_SECRET?: string;
  readonly AUTH_PROVIDER?: string;
  readonly ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY?: string;
  readonly ANSWER_MYSTERY_TRUST_PROXY?: string;
  /** Gate 3C-R1 compatibility; prefer GUEST_SESSION_HMAC_KEYS. */
  readonly ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY?: string;
  readonly ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY_VERSION?: string;
}

function environmentFrom(value: string | undefined): ServerEnvironment {
  if (value === 'production' || value === 'test') return value;
  return 'development';
}

function parseOrigin(value: string | undefined, environment: ServerEnvironment): string {
  if (!value) {
    if (environment === 'production') {
      throw new Error('ANSWER_MYSTERY_APP_ORIGIN is required in production');
    }
    return 'http://localhost:3000';
  }
  const url = new URL(value);
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('ANSWER_MYSTERY_APP_ORIGIN must be an origin without path or credentials');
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

export function loadServerRuntimeConfig(
  values: ServerEnvironmentValues = process.env,
  randomKey: (size: number) => Uint8Array = randomBytes,
): ServerRuntimeConfig {
  const environment = environmentFrom(values.NODE_ENV);
  const configured = configuredGuestKeys(values);
  const trustedProxy = parseTrustedProxy(values.ANSWER_MYSTERY_TRUST_PROXY);
  if (environment === 'production' && !configured) {
    throw new Error('A Guest HMAC_KEY is required in production');
  }
  const applicationOrigin = parseOrigin(
    values.ANSWER_MYSTERY_APP_ORIGIN ?? values.NEXT_PUBLIC_CLIENT_ORIGIN,
    environment,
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

  if (environment === 'production' && values.AUTH_PROVIDER === 'mock') {
    throw new Error('Mock Auth is unavailable in production');
  }
  const configuredRateLimitKey = values.ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY;
  if (configuredRateLimitKey && Buffer.byteLength(configuredRateLimitKey, 'utf8') < 32) {
    throw new Error('ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY must contain at least 256 bits');
  }
  if (environment === 'production' && !configuredRateLimitKey) {
    throw new Error('A rate-limit HMAC key is required in production');
  }
  if (environment === 'production' && !trustedProxy) {
    throw new Error('A trusted proxy client-IP boundary is required in production');
  }
  const rateLimitSubjectHmacKey = configuredRateLimitKey
    ? Buffer.from(configuredRateLimitKey, 'utf8')
    : randomKey(32);
  let mockAuthTokenKey: Uint8Array | null = null;
  if (environment !== 'production') {
    const configuredMockSecret = values.MOCK_AUTH_SESSION_SECRET;
    if (configuredMockSecret && Buffer.byteLength(configuredMockSecret, 'utf8') < 32) {
      throw new Error('MOCK_AUTH_SESSION_SECRET must contain at least 256 bits');
    }
    mockAuthTokenKey = configuredMockSecret
      ? Buffer.from(configuredMockSecret, 'utf8')
      : randomKey(32);
  }

  return {
    environment,
    applicationOrigin,
    persistenceProvider,
    databaseUrl,
    guestTokenKeys,
    guestTokenCurrentVersion,
    mockAuthTokenKey,
    rateLimitSubjectHmacKey,
    trustedProxy,
  };
}

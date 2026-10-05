import { randomBytes, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { isAbsolute } from 'node:path';
import type { OpaqueTokenKey } from '@answer-mystery/auth';
import requiredSchema from '../../../../packages/database/schema-version.json';
import { productionDatabaseValidationUrl } from '../../../../scripts/gate-14b/recovery-database-port-contract.mjs';

export type ServerEnvironment = 'development' | 'test' | 'production';
export type AnswerMysteryEnvironment =
  'LOCAL_REVIEW' | 'TEST' | 'WECHAT_DEV' | 'STAGING_FUTURE' | 'PRODUCTION_FUTURE' | 'PRODUCTION';
export type PersistenceProvider = 'memory' | 'postgres';
export type DatabaseTlsMode = 'disable' | 'verify-full';
export type DatabaseHosting = 'SELF_HOSTED_SAME_HOST' | 'MANAGED_REMOTE';
export type RateLimitStoreProvider = 'memory' | 'postgres' | 'shared';
export type IdentityProvider = 'disabled' | 'mock' | 'wechat';
export type PaymentProvider = 'disabled' | 'mock';
export type ServerLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface PublicPolicyConfig {
  readonly operatorName: string | null;
  readonly supportEmail: string | null;
  readonly effectiveDate: string | null;
  readonly icpNumber: string | null;
}

export interface ServerRuntimeConfig {
  readonly environment: ServerEnvironment;
  readonly answerMysteryEnvironment: AnswerMysteryEnvironment;
  readonly applicationOrigin: string;
  readonly apiOrigin: string;
  readonly assetBaseUrl: string;
  readonly persistenceProvider: PersistenceProvider;
  readonly databaseUrl: string | null;
  readonly databaseHosting: DatabaseHosting | null;
  readonly databaseTlsMode: DatabaseTlsMode;
  readonly guestTokenKeys: readonly OpaqueTokenKey[];
  readonly guestTokenCurrentVersion: string;
  readonly authTokenKeys: readonly OpaqueTokenKey[];
  readonly authTokenCurrentVersion: string;
  readonly webCredentialAuthEnabled: boolean;
  readonly webCredentialPepper: Uint8Array | null;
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
  readonly identityProvider: IdentityProvider;
  readonly paymentProvider: PaymentProvider;
  readonly reviewApisEnabled: boolean;
  readonly testCredentialsEnabled: boolean;
  readonly buildVersion: string | null;
  readonly buildCommit: string | null;
  readonly buildSourceKind: 'COMMIT' | 'WORKTREE_SNAPSHOT' | null;
  readonly baseCommit: string | null;
  readonly sourceSnapshotSha256: string | null;
  readonly buildTime: string | null;
  readonly publicPolicy: PublicPolicyConfig;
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
  readonly ANSWER_MYSTERY_DATABASE_HOSTING?: string;
  readonly ANSWER_MYSTERY_RECOVERY_MODE?: string;
  readonly ANSWER_MYSTERY_RECOVERY_DATABASE_PORT?: string;
  readonly NODE_EXTRA_CA_CERTS?: string;
  readonly NODE_TLS_REJECT_UNAUTHORIZED?: string;
  readonly GUEST_SESSION_HMAC_KEYS?: string;
  readonly GUEST_SESSION_HMAC_CURRENT_VERSION?: string;
  readonly AUTH_SESSION_HMAC_KEYS?: string;
  readonly AUTH_SESSION_HMAC_CURRENT_VERSION?: string;
  readonly WEB_CREDENTIAL_AUTH_ENABLED?: string;
  readonly WEB_CREDENTIAL_PEPPER?: string;
  readonly MOCK_AUTH_SESSION_SECRET?: string;
  readonly AUTH_PROVIDER?: string;
  readonly PAYMENT_PROVIDER?: string;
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
  readonly ANSWER_MYSTERY_REVIEW_APIS_ENABLED?: string;
  readonly ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED?: string;
  readonly ANSWER_MYSTERY_BUILD_VERSION?: string;
  readonly ANSWER_MYSTERY_BUILD_COMMIT?: string;
  readonly ANSWER_MYSTERY_BUILD_SOURCE_KIND?: string;
  readonly ANSWER_MYSTERY_BASE_COMMIT?: string;
  readonly ANSWER_MYSTERY_SOURCE_SNAPSHOT_SHA256?: string;
  readonly ANSWER_MYSTERY_BUILD_TIME?: string;
  readonly ANSWER_MYSTERY_LEGAL_OPERATOR_NAME?: string;
  readonly ANSWER_MYSTERY_SUPPORT_EMAIL?: string;
  readonly ANSWER_MYSTERY_POLICY_EFFECTIVE_DATE?: string;
  readonly ANSWER_MYSTERY_ICP_NUMBER?: string;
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
    return environment === 'production' ? 'PRODUCTION' : 'LOCAL_REVIEW';
  }
  if (
    value === 'LOCAL_REVIEW' ||
    value === 'TEST' ||
    value === 'WECHAT_DEV' ||
    value === 'STAGING_FUTURE' ||
    value === 'PRODUCTION_FUTURE' ||
    value === 'PRODUCTION'
  ) {
    return value;
  }
  throw new Error(
    'ANSWER_MYSTERY_ENV must be LOCAL_REVIEW, TEST, WECHAT_DEV, STAGING_FUTURE, PRODUCTION_FUTURE, or PRODUCTION',
  );
}

function isLoopback(hostname: string): boolean {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}

function isPrivateDatabaseIp(hostname: string): boolean {
  if (isIP(hostname) === 4) {
    const [first, second] = hostname.split('.').map(Number);
    return (
      first === 10 ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168)
    );
  }
  if (isIP(hostname) === 6) return /^(fc|fd)[0-9a-f:]+$/i.test(hostname);
  return true; // DNS names require separate VPC/private-resolution evidence.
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
      answerMysteryEnvironment === 'PRODUCTION_FUTURE' ||
      answerMysteryEnvironment === 'PRODUCTION'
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
    answerMysteryEnvironment === 'PRODUCTION_FUTURE' ||
    answerMysteryEnvironment === 'PRODUCTION'
  ) {
    if (url.protocol !== 'https:' || isLoopback(url.hostname)) {
      throw new Error(`${label} must use non-loopback HTTPS in release environments`);
    }
  }
  if (
    answerMysteryEnvironment === 'PRODUCTION' &&
    /(?:^|\.)(?:invalid|localhost|test|example)$|example|placeholder/i.test(url.hostname)
  ) {
    throw new Error(`${label} cannot use a placeholder domain in PRODUCTION`);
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

export function isReviewSurfaceEnabled(values: ServerEnvironmentValues = process.env): boolean {
  const environment = environmentFrom(values.NODE_ENV);
  const answerMysteryEnvironment = answerMysteryEnvironmentFrom(
    values.ANSWER_MYSTERY_ENV,
    environment,
  );
  if (answerMysteryEnvironment === 'PRODUCTION') return false;
  const releaseEnvironment =
    answerMysteryEnvironment === 'STAGING_FUTURE' ||
    answerMysteryEnvironment === 'PRODUCTION_FUTURE';
  return parseBoolean(
    values.ANSWER_MYSTERY_REVIEW_APIS_ENABLED,
    'ANSWER_MYSTERY_REVIEW_APIS_ENABLED',
    !releaseEnvironment,
  );
}

function parseInstanceCount(value: string | undefined): number {
  if (value === undefined || value === '') return 1;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 1024) {
    throw new Error('ANSWER_MYSTERY_INSTANCE_COUNT must be an integer between 1 and 1024');
  }
  return parsed;
}

function parseRateLimitStore(
  value: string | undefined,
  answerMysteryEnvironment: AnswerMysteryEnvironment,
): RateLimitStoreProvider {
  const provider = value ?? (answerMysteryEnvironment === 'PRODUCTION' ? 'postgres' : 'memory');
  if (provider !== 'memory' && provider !== 'postgres' && provider !== 'shared') {
    throw new Error('ANSWER_MYSTERY_RATE_LIMIT_STORE must be memory, postgres, or shared');
  }
  return provider;
}

function parseLogLevel(value: string | undefined, environment: ServerEnvironment): ServerLogLevel {
  const level = value ?? (environment === 'production' ? 'info' : 'debug');
  if (level === 'debug' || level === 'info' || level === 'warn' || level === 'error') return level;
  throw new Error('LOG_LEVEL must be debug, info, warn, or error');
}

function parseChoice<T extends string>(
  value: string | undefined,
  fallback: T,
  allowed: readonly T[],
  label: string,
): T {
  const selected = (value ?? fallback) as T;
  if (!allowed.includes(selected)) {
    throw new Error(`${label} must be one of: ${allowed.join(', ')}`);
  }
  return selected;
}

function databaseHostingFrom(
  value: string | undefined,
  production: boolean,
): DatabaseHosting | null {
  if (value === 'SELF_HOSTED_SAME_HOST' || value === 'MANAGED_REMOTE') return value;
  if (!value) {
    if (production) throw new Error('PRODUCTION requires explicit ANSWER_MYSTERY_DATABASE_HOSTING');
    return null;
  }
  throw new Error(
    'ANSWER_MYSTERY_DATABASE_HOSTING must be SELF_HOSTED_SAME_HOST or MANAGED_REMOTE',
  );
}

function databaseTlsModeFrom(
  value: string | null,
  production: boolean,
  hosting: DatabaseHosting | null,
  values: ServerEnvironmentValues,
): DatabaseTlsMode {
  if (!value) return 'disable';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    if (production) throw new Error('DATABASE_URL must be a valid PostgreSQL URL in PRODUCTION');
    return 'disable';
  }
  const sslModes = url.searchParams.getAll('sslmode');
  if (production) {
    url = productionDatabaseValidationUrl(
      'client',
      requiredSchema.requiredMigrationTag.split('_')[0],
      values,
    );
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const selfHosted = hosting === 'SELF_HOSTED_SAME_HOST';
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      (selfHosted
        ? hostname !== '127.0.0.1' || (url.port !== '' && url.port !== '5432')
        : isLoopback(hostname) || /^127\./.test(hostname) || !isPrivateDatabaseIp(hostname)) ||
      ['db', 'postgres', 'host.docker.internal', '0.0.0.0'].includes(hostname) ||
      hostname.endsWith('.localhost') ||
      hostname.includes(',') ||
      url.username !== 'answer_mystery_app' ||
      !url.password ||
      decodeURIComponent(url.pathname.slice(1)) !== 'answer_mystery' ||
      url.hash ||
      /example|placeholder|replace|changeme|docker|\.invalid$|\.test$/i.test(hostname) ||
      /example|placeholder|replace|changeme|test-secret|synthetic|password|^(?:secret|test|postgres)$/i.test(
        decodeURIComponent(url.password),
      )
    ) {
      throw new Error(
        selfHosted
          ? 'SELF_HOSTED_SAME_HOST DATABASE_URL requires 127.0.0.1:5432, production app role, and database'
          : 'DATABASE_URL must use the production app role, database, and a non-local non-placeholder host',
      );
    }
    const requiredSslMode = selfHosted ? 'disable' : 'verify-full';
    if (sslModes.length !== 1 || sslModes[0] !== requiredSslMode) {
      throw new Error(`PRODUCTION DATABASE_URL must set sslmode=${requiredSslMode}`);
    }
    if ([...url.searchParams.keys()].some((key) => key !== 'sslmode')) {
      throw new Error(
        `PRODUCTION DATABASE_URL permits only sslmode=${requiredSslMode} as a query parameter`,
      );
    }
  }
  return sslModes.length === 1 && sslModes[0] === 'verify-full' ? 'verify-full' : 'disable';
}

function requireProductionCaFile(values: ServerEnvironmentValues): void {
  if (values.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    throw new Error('PRODUCTION must verify TLS certificates');
  }
  const path = values.NODE_EXTRA_CA_CERTS;
  if (!path || !isAbsolute(path)) {
    throw new Error('PRODUCTION requires an absolute NODE_EXTRA_CA_CERTS path');
  }
  try {
    const pem = readFileSync(path, 'utf8');
    const certificates = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
    if (
      !certificates?.length ||
      pem.replaceAll(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g, '').trim()
    ) {
      throw new Error('invalid PEM');
    }
    for (const certificate of certificates) {
      const parsed = new X509Certificate(certificate);
      if (!parsed.ca || Date.parse(parsed.validTo) <= Date.now()) throw new Error('invalid CA');
    }
  } catch {
    throw new Error('PRODUCTION NODE_EXTRA_CA_CERTS must be a readable, valid CA PEM file');
  }
}

function productionBuildMetadata(values: ServerEnvironmentValues): {
  readonly buildVersion: string | null;
  readonly buildCommit: string | null;
  readonly buildSourceKind: 'COMMIT' | 'WORKTREE_SNAPSHOT';
  readonly baseCommit: string | null;
  readonly sourceSnapshotSha256: string | null;
  readonly buildTime: string | null;
} {
  const buildVersion = values.ANSWER_MYSTERY_BUILD_VERSION?.trim() || null;
  const buildCommit = values.ANSWER_MYSTERY_BUILD_COMMIT?.trim() || null;
  const buildSourceKind = values.ANSWER_MYSTERY_BUILD_SOURCE_KIND ?? 'COMMIT';
  const baseCommit = values.ANSWER_MYSTERY_BASE_COMMIT?.trim() || null;
  const sourceSnapshotSha256 = values.ANSWER_MYSTERY_SOURCE_SNAPSHOT_SHA256?.trim() || null;
  const rawBuildTime = values.ANSWER_MYSTERY_BUILD_TIME?.trim() || null;
  const parsedBuildTime = rawBuildTime ? new Date(rawBuildTime) : null;
  const buildTime =
    parsedBuildTime && !Number.isNaN(parsedBuildTime.valueOf())
      ? parsedBuildTime.toISOString()
      : null;
  if (!buildVersion || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/.test(buildVersion)) {
    throw new Error('ANSWER_MYSTERY_BUILD_VERSION is required and invalid in PRODUCTION');
  }
  if (buildSourceKind === 'COMMIT') {
    if (baseCommit || sourceSnapshotSha256) {
      throw new Error('COMMIT provenance cannot include worktree snapshot fields');
    }
    if (!buildCommit || !/^[a-f0-9]{40}$/i.test(buildCommit)) {
      throw new Error('ANSWER_MYSTERY_BUILD_COMMIT is required and invalid in PRODUCTION');
    }
  } else if (buildSourceKind === 'WORKTREE_SNAPSHOT') {
    if (
      buildCommit ||
      !baseCommit ||
      !/^[a-f0-9]{40}$/i.test(baseCommit) ||
      !sourceSnapshotSha256 ||
      !/^[a-f0-9]{64}$/i.test(sourceSnapshotSha256)
    ) {
      throw new Error(
        'WORKTREE_SNAPSHOT requires BASE_COMMIT and SOURCE_SNAPSHOT_SHA256 without BUILD_COMMIT',
      );
    }
  } else {
    throw new Error('ANSWER_MYSTERY_BUILD_SOURCE_KIND is invalid in PRODUCTION');
  }
  if (!buildTime) {
    throw new Error('ANSWER_MYSTERY_BUILD_TIME is required and invalid in PRODUCTION');
  }
  return {
    buildVersion,
    buildCommit,
    buildSourceKind,
    baseCommit,
    sourceSnapshotSha256,
    buildTime,
  };
}

function publicPolicyConfiguration(
  values: ServerEnvironmentValues,
  production: boolean,
): PublicPolicyConfig {
  const operatorName = values.ANSWER_MYSTERY_LEGAL_OPERATOR_NAME?.trim() || null;
  const supportEmail = values.ANSWER_MYSTERY_SUPPORT_EMAIL?.trim().toLowerCase() || null;
  const effectiveDate = values.ANSWER_MYSTERY_POLICY_EFFECTIVE_DATE?.trim() || null;
  const icpNumber = values.ANSWER_MYSTERY_ICP_NUMBER?.trim() || null;
  const supplied = [operatorName, supportEmail, effectiveDate, icpNumber].filter(
    (value): value is string => value !== null,
  );
  if (supplied.some((value) => /placeholder|replace|changeme|example|待定|示例/i.test(value))) {
    throw new Error('Public policy configuration cannot contain placeholder values');
  }
  if (operatorName && (operatorName.length < 2 || operatorName.length > 200)) {
    throw new Error('ANSWER_MYSTERY_LEGAL_OPERATOR_NAME is invalid');
  }
  if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
    throw new Error('ANSWER_MYSTERY_SUPPORT_EMAIL is invalid');
  }
  if (effectiveDate && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
    throw new Error('ANSWER_MYSTERY_POLICY_EFFECTIVE_DATE must use YYYY-MM-DD');
  }
  if (production && (!operatorName || !supportEmail || !effectiveDate)) {
    throw new Error('PRODUCTION requires validated operator, support, and policy metadata');
  }
  return { operatorName, supportEmail, effectiveDate, icpNumber };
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
    answerMysteryEnvironment === 'PRODUCTION_FUTURE' ||
    answerMysteryEnvironment === 'PRODUCTION';
  const isProduction = answerMysteryEnvironment === 'PRODUCTION';
  if (isProduction && environment !== 'production') {
    throw new Error('ANSWER_MYSTERY_ENV=PRODUCTION requires NODE_ENV=production');
  }
  if (answerMysteryEnvironment === 'TEST' && environment !== 'test') {
    throw new Error('ANSWER_MYSTERY_ENV=TEST requires NODE_ENV=test');
  }
  if (
    environment === 'production' &&
    answerMysteryEnvironment !== 'STAGING_FUTURE' &&
    answerMysteryEnvironment !== 'PRODUCTION_FUTURE' &&
    answerMysteryEnvironment !== 'PRODUCTION'
  ) {
    throw new Error(
      'NODE_ENV=production requires STAGING_FUTURE, PRODUCTION_FUTURE, or PRODUCTION',
    );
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
  if (
    isProduction &&
    (applicationOrigin !== 'https://daanmijing.cn' ||
      apiOrigin !== applicationOrigin ||
      (values.NEXT_PUBLIC_CLIENT_ORIGIN && values.NEXT_PUBLIC_CLIENT_ORIGIN !== applicationOrigin))
  ) {
    throw new Error('PRODUCTION Web and API origins must be https://daanmijing.cn');
  }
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
  const databaseHosting = databaseHostingFrom(values.ANSWER_MYSTERY_DATABASE_HOSTING, isProduction);
  const databaseTlsMode = databaseTlsModeFrom(databaseUrl, isProduction, databaseHosting, values);
  if (isProduction && values.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    throw new Error('PRODUCTION must verify TLS certificates');
  }
  if (isProduction && databaseHosting === 'MANAGED_REMOTE') requireProductionCaFile(values);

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
  const webCredentialAuthEnabled = parseBoolean(
    values.WEB_CREDENTIAL_AUTH_ENABLED,
    'WEB_CREDENTIAL_AUTH_ENABLED',
    false,
  );
  if (isReleaseEnvironment && persistenceProvider !== 'postgres') {
    throw new Error('Future release environments require PostgreSQL persistence');
  }
  const configuredAuth = configuredAuthKeys(values);
  if (isReleaseEnvironment && (webCredentialAuthEnabled || wechatLoginEnabled) && !configuredAuth) {
    throw new Error('Auth session HMAC keys are required when production identity is enabled');
  }
  const authTokenKeys = configuredAuth?.keys ?? [
    { version: 'ephemeral-auth-v1', secret: randomKey(32) },
  ];
  const authTokenCurrentVersion = configuredAuth?.currentVersion ?? 'ephemeral-auth-v1';
  const configuredWebCredentialPepper = values.WEB_CREDENTIAL_PEPPER;
  if (
    configuredWebCredentialPepper &&
    Buffer.byteLength(configuredWebCredentialPepper, 'utf8') < 32
  ) {
    throw new Error('WEB_CREDENTIAL_PEPPER must contain at least 256 bits');
  }
  if (isReleaseEnvironment && webCredentialAuthEnabled && !configuredWebCredentialPepper) {
    throw new Error('WEB_CREDENTIAL_PEPPER is required when Web credential auth is enabled');
  }
  if (
    isReleaseEnvironment &&
    webCredentialAuthEnabled &&
    /placeholder|replace|changeme|example|test-secret/i.test(configuredWebCredentialPepper ?? '')
  ) {
    throw new Error('WEB_CREDENTIAL_PEPPER cannot be a placeholder in release environments');
  }
  const webCredentialPepper = webCredentialAuthEnabled
    ? configuredWebCredentialPepper
      ? Buffer.from(configuredWebCredentialPepper, 'utf8')
      : randomKey(32)
    : null;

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

  const identityProvider = parseChoice<IdentityProvider>(
    values.AUTH_PROVIDER,
    isReleaseEnvironment ? 'disabled' : 'mock',
    ['disabled', 'mock', 'wechat'],
    'AUTH_PROVIDER',
  );
  if (isReleaseEnvironment && identityProvider === 'mock') {
    throw new Error('Mock Auth is unavailable in production');
  }
  if (identityProvider === 'wechat' && !wechatLoginEnabled) {
    throw new Error('AUTH_PROVIDER=wechat requires WECHAT_LOGIN_ENABLED=true');
  }
  if (isProduction && !webCredentialAuthEnabled && !wechatLoginEnabled) {
    throw new Error('PRODUCTION requires at least one production identity provider');
  }
  if (isReleaseEnvironment && webCredentialAuthEnabled && apiOrigin !== applicationOrigin) {
    throw new Error('Web credential auth requires a same-origin Web/API deployment');
  }
  const paymentProvider = parseChoice<PaymentProvider>(
    values.PAYMENT_PROVIDER,
    isProduction ? 'disabled' : 'mock',
    ['disabled', 'mock'],
    'PAYMENT_PROVIDER',
  );
  if (isProduction && paymentProvider !== 'disabled') {
    throw new Error('PRODUCTION cannot enable a mock payment callback');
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
  const rateLimitStoreProvider = parseRateLimitStore(
    values.ANSWER_MYSTERY_RATE_LIMIT_STORE,
    answerMysteryEnvironment,
  );
  if (isProduction && rateLimitStoreProvider !== 'postgres') {
    throw new Error('PRODUCTION requires the PostgreSQL shared rate-limit store');
  }
  const instanceCount = parseInstanceCount(values.ANSWER_MYSTERY_INSTANCE_COUNT);
  const distributedMode = parseBoolean(
    values.ANSWER_MYSTERY_DISTRIBUTED_MODE,
    'ANSWER_MYSTERY_DISTRIBUTED_MODE',
    false,
  );
  const reviewApisRequested = parseBoolean(
    values.ANSWER_MYSTERY_REVIEW_APIS_ENABLED,
    'ANSWER_MYSTERY_REVIEW_APIS_ENABLED',
    false,
  );
  const testCredentialsEnabled = parseBoolean(
    values.ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED,
    'ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED',
    !isReleaseEnvironment,
  );
  if (isProduction && (reviewApisRequested || testCredentialsEnabled)) {
    throw new Error('PRODUCTION cannot enable review APIs or test credentials');
  }
  if (isProduction && values.MOCK_AUTH_SESSION_SECRET) {
    throw new Error('PRODUCTION cannot accept a mock authentication secret');
  }
  const reviewApisEnabled = isReviewSurfaceEnabled(values);
  let mockAuthTokenKey: Uint8Array | null = null;
  if (testCredentialsEnabled && identityProvider === 'mock') {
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
      answerMysteryEnvironment === 'PRODUCTION_FUTURE' ||
      answerMysteryEnvironment === 'PRODUCTION') &&
    logLevel === 'debug'
  ) {
    throw new Error('Future release environments cannot enable debug logging');
  }
  if (
    isProduction &&
    (wechatAppId === 'wx0000000000000000' ||
      /placeholder|replace|changeme|example|test-secret/i.test(wechatAppSecret ?? ''))
  ) {
    throw new Error('PRODUCTION WeChat credentials cannot be placeholders');
  }
  const buildMetadata = isProduction
    ? productionBuildMetadata(values)
    : {
        buildVersion: values.ANSWER_MYSTERY_BUILD_VERSION?.trim() || null,
        buildCommit: values.ANSWER_MYSTERY_BUILD_COMMIT?.trim() || null,
        buildSourceKind: null,
        baseCommit: values.ANSWER_MYSTERY_BASE_COMMIT?.trim() || null,
        sourceSnapshotSha256: values.ANSWER_MYSTERY_SOURCE_SNAPSHOT_SHA256?.trim() || null,
        buildTime: values.ANSWER_MYSTERY_BUILD_TIME?.trim() || null,
      };
  const publicPolicy = publicPolicyConfiguration(values, isProduction);

  return {
    environment,
    answerMysteryEnvironment,
    applicationOrigin,
    apiOrigin,
    assetBaseUrl,
    persistenceProvider,
    databaseUrl,
    databaseHosting,
    databaseTlsMode,
    guestTokenKeys,
    guestTokenCurrentVersion,
    authTokenKeys,
    authTokenCurrentVersion,
    webCredentialAuthEnabled,
    webCredentialPepper,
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
    identityProvider,
    paymentProvider,
    reviewApisEnabled,
    testCredentialsEnabled,
    publicPolicy,
    ...buildMetadata,
  };
}

import 'server-only';
import { createPublicKey, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { isAbsolute } from 'node:path';
import { isNonProductionStudioIdentity } from '@answer-mystery/application';
import { operatorLoopbackAccess } from '../../../../scripts/gate-14b/studio-operator-access.mjs';

export interface StudioIdentityConfig {
  readonly issuer: string;
  readonly loginUrl: string;
  readonly keyId: string;
  readonly publicKey: string;
  readonly bootstrapSubject: string | null;
}
export interface StudioServerConfig {
  readonly databaseUrl: string;
  readonly databaseTlsMode: 'disable' | 'verify-full';
  readonly appOrigin: string;
  readonly clientOrigin: string;
  readonly environment: 'development' | 'test' | 'production';
  readonly mockAdminEnabled: boolean;
  readonly identity: StudioIdentityConfig | null;
  readonly ownerBootstrapEnabled: boolean;
}
type Values = Readonly<Record<string, string | undefined>>;
const unsafe = /example|placeholder|replace|changeme|test-secret|synthetic|\.invalid$|\.test$/i;
function loopback(host: string) {
  return /^(localhost|127\..*|\[?::1\]?|0\.0\.0\.0)$|\.localhost$/i.test(host);
}
function origin(value: string | undefined, fallback: string, production: boolean): string {
  if (!value && production) throw new Error('Studio production requires explicit HTTPS origins');
  let url: URL;
  try {
    url = new URL(value ?? fallback);
  } catch {
    throw new Error('Studio origin is invalid');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.origin !== (value ?? fallback) ||
    url.username ||
    url.password ||
    (production &&
      (url.protocol !== 'https:' || loopback(url.hostname) || unsafe.test(url.hostname)))
  )
    throw new Error('Studio requires an exact, non-placeholder HTTPS production origin');
  return url.origin;
}
function databaseContract(values: Values, production: boolean): 'disable' | 'verify-full' {
  let db: URL;
  try {
    db = new URL(values.DATABASE_URL ?? '');
  } catch {
    throw new Error('Studio DATABASE_URL is required');
  }
  if (!['postgres:', 'postgresql:'].includes(db.protocol))
    throw new Error('Studio requires PostgreSQL');
  if (!production) {
    if (!loopback(db.hostname))
      throw new Error('Non-production Studio requires a loopback disposable database');
    return db.searchParams.get('sslmode') === 'verify-full' ? 'verify-full' : 'disable';
  }
  const hosting = values.ANSWER_MYSTERY_DATABASE_HOSTING;
  if (hosting !== 'SELF_HOSTED_SAME_HOST' && hosting !== 'MANAGED_REMOTE')
    throw new Error('Studio production requires an explicit database hosting contract');
  const selfHosted = hosting === 'SELF_HOSTED_SAME_HOST';
  const host = db.hostname.replace(/^\[|\]$/g, '');
  const ipv4 = host.split('.').map(Number);
  const privateHost =
    isIP(host) === 4
      ? ipv4[0] === 10 ||
        (ipv4[0] === 172 && ipv4[1] >= 16 && ipv4[1] <= 31) ||
        (ipv4[0] === 192 && ipv4[1] === 168)
      : isIP(host) === 6
        ? /^(fc|fd)[0-9a-f:]+$/i.test(host)
        : true;
  const mode = selfHosted ? 'disable' : 'verify-full';
  if (
    db.username !== 'answer_mystery_app' ||
    decodeURIComponent(db.pathname.slice(1)) !== 'answer_mystery' ||
    !db.password ||
    unsafe.test(decodeURIComponent(db.password)) ||
    /password|^(secret|test|postgres)$/i.test(decodeURIComponent(db.password)) ||
    db.hash ||
    host.includes(',') ||
    unsafe.test(host) ||
    ['db', 'postgres', 'host.docker.internal'].includes(host) ||
    (selfHosted
      ? host !== '127.0.0.1' || (db.port !== '' && db.port !== '5432')
      : loopback(host) || !privateHost) ||
    db.searchParams.getAll('sslmode').length !== 1 ||
    db.searchParams.get('sslmode') !== mode ||
    [...db.searchParams.keys()].some((key) => key !== 'sslmode') ||
    values.NODE_TLS_REJECT_UNAUTHORIZED === '0'
  )
    throw new Error('Studio production database role, host, database or TLS contract is invalid');
  if (!selfHosted) {
    const path = values.NODE_EXTRA_CA_CERTS;
    if (!path || !isAbsolute(path))
      throw new Error('Studio production requires an absolute CA PEM path');
    try {
      const pem = readFileSync(path, 'utf8');
      const certs = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
      if (
        !certs?.length ||
        pem.replaceAll(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g, '').trim()
      )
        throw new Error();
      for (const cert of certs) {
        const ca = new X509Certificate(cert);
        if (!ca.ca || Date.parse(ca.validTo) <= Date.now() || Date.parse(ca.validFrom) > Date.now())
          throw new Error();
      }
    } catch {
      throw new Error('Studio production CA must be readable and valid');
    }
  }
  return mode;
}
export function readStudioServerConfig(values: Values = process.env): StudioServerConfig {
  const environment =
    values.NODE_ENV === 'production'
      ? 'production'
      : values.NODE_ENV === 'test'
        ? 'test'
        : 'development';
  const production = environment === 'production';
  const operatorLoopback = operatorLoopbackAccess(values);
  if (
    production &&
    (values.ANSWER_MYSTERY_STUDIO_INTERACTIVE_PREVIEW === 'true' ||
      values.STUDIO_PREVIEW_STATE_PATH)
  )
    throw new Error('Production Studio cannot enable local interactive preview state');
  if (production && values.ANSWER_MYSTERY_ENV !== 'PRODUCTION')
    throw new Error('Studio production requires ANSWER_MYSTERY_ENV=PRODUCTION');
  if (
    !production &&
    values.ANSWER_MYSTERY_ENV &&
    !['LOCAL_REVIEW', 'TEST'].includes(values.ANSWER_MYSTERY_ENV)
  )
    throw new Error('Studio environment markers are inconsistent');
  const appOrigin = origin(
    values.ANSWER_MYSTERY_STUDIO_ORIGIN,
    'http://localhost:3001',
    production && !operatorLoopback,
  );
  const clientOrigin = origin(
    values.ANSWER_MYSTERY_APP_ORIGIN,
    'http://localhost:3000',
    production,
  );
  if (
    production &&
    (appOrigin === clientOrigin ||
      values.ANSWER_MYSTERY_STUDIO_MOCK_ADMIN !== 'false' ||
      values.ANSWER_MYSTERY_TRUST_PROXY !== '1' ||
      values.LOG_LEVEL === 'debug' ||
      values.PAYMENT_PROVIDER !== 'disabled' ||
      values.ANSWER_MYSTERY_REVIEW_APIS_ENABLED !== 'false' ||
      values.ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED !== 'false' ||
      [
        'MOCK_AUTH_SESSION_SECRET',
        'ANSWER_MYSTERY_STUDIO_BYPASS_AUTH',
        'ANSWER_MYSTERY_STUDIO_DEMO_DATA',
      ].some((key) => !!values[key]))
  )
    throw new Error(
      'Studio production rejects unsafe defaults, debug, mock identity and review bypasses',
    );
  if (values.LOG_LEVEL && !['debug', 'info', 'warn', 'error'].includes(values.LOG_LEVEL))
    throw new Error('Invalid Studio log level');
  if (
    values.ANSWER_MYSTERY_STUDIO_MOCK_ADMIN &&
    !['true', 'false'].includes(values.ANSWER_MYSTERY_STUDIO_MOCK_ADMIN)
  )
    throw new Error('Studio mock-admin flag must be true or false');
  const databaseTlsMode = databaseContract(values, production);
  const bootstrapFlag = values.STUDIO_OWNER_BOOTSTRAP_ENABLED;
  if (bootstrapFlag && !['true', 'false'].includes(bootstrapFlag))
    throw new Error('Studio Owner bootstrap flag must be true or false');
  const ownerBootstrapEnabled = bootstrapFlag === 'true';
  let identity: StudioIdentityConfig | null = null;
  const provider = values.ANSWER_MYSTERY_STUDIO_IDENTITY_PROVIDER;
  if (provider && provider !== 'signed_gateway' && provider !== 'disabled')
    throw new Error('Unknown Studio identity provider');
  if (provider === 'signed_gateway') {
    const issuer = operatorLoopback
      ? values.STUDIO_IDENTITY_ISSUER!
      : origin(values.STUDIO_IDENTITY_ISSUER, '', production);
    let login: URL;
    try {
      login = new URL(values.STUDIO_IDENTITY_LOGIN_URL ?? '');
    } catch {
      throw new Error('Studio identity login URL is required');
    }
    if (
      (!operatorLoopback && login.origin !== issuer) ||
      login.username ||
      login.password ||
      login.hash ||
      login.search
    )
      throw new Error('Studio identity login URL must belong to the trusted issuer');
    const publicKey = values.STUDIO_IDENTITY_PUBLIC_KEY ?? '';
    const keyId = values.STUDIO_IDENTITY_KEY_ID ?? '';
    try {
      if (
        !publicKey.startsWith('-----BEGIN PUBLIC KEY-----') ||
        createPublicKey(publicKey).asymmetricKeyType !== 'ed25519'
      )
        throw new Error();
    } catch {
      throw new Error('Studio identity requires an Ed25519 public key');
    }
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(keyId))
      throw new Error('Studio identity key ID is required');
    const bootstrapSubject = values.STUDIO_IDENTITY_BOOTSTRAP_SUBJECT?.trim() || null;
    if (
      bootstrapSubject &&
      (!/^[A-Za-z0-9._:@-]{1,200}$/.test(bootstrapSubject) ||
        isNonProductionStudioIdentity(bootstrapSubject))
    )
      throw new Error('Studio bootstrap subject is invalid');
    identity = { issuer, loginUrl: login.href, keyId, publicKey, bootstrapSubject };
  }
  if (production && !identity)
    throw new Error('Studio production requires a verified administrator identity provider');
  if (ownerBootstrapEnabled && !identity?.bootstrapSubject)
    throw new Error('Studio Owner bootstrap requires an explicit trusted bootstrap subject');
  return {
    databaseUrl: values.DATABASE_URL!,
    databaseTlsMode,
    appOrigin,
    clientOrigin,
    environment,
    mockAdminEnabled: !production && values.ANSWER_MYSTERY_STUDIO_MOCK_ADMIN !== 'false',
    identity,
    ownerBootstrapEnabled,
  };
}

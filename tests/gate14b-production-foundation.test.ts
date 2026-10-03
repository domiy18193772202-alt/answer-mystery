import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { resolve } from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { readStudioServerConfig } from '../apps/studio/app/_server/config';
import { verifyStudioIdentity } from '../packages/application/src/studio-identity';
import { StudioAuthService } from '../packages/application/src/studio-auth-service';
import { GET as publishedGET } from '../apps/studio/app/api/published/tests/[slug]/route';
import type {
  StudioAdminSession,
  StudioPersistence,
} from '../packages/domain/src/studio-authoring';
import { rbacHarness } from './fixtures/gate14a-rbac-harness';
import {
  GET as identityGET,
  POST as identityPOST,
} from '../apps/studio/app/api/studio/identity/route';
import {
  POST as devPOST,
  DELETE as sessionDELETE,
} from '../apps/studio/app/api/studio/session/route';

const holder = vi.hoisted(() => ({ runtime: {} as unknown }));
vi.mock('../apps/studio/app/_server/runtime', () => ({ getStudioRuntime: () => holder.runtime }));
const keys = generateKeyPairSync('ed25519');
const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const now = new Date('2026-10-02T08:00:00Z');
const nonce = 'n'.repeat(43);
const trust = {
  issuer: 'https://identity.answer.cn',
  audience: 'https://studio.answer.cn',
  keyId: 'v1',
  publicKey,
  bootstrapSubject: 'first-owner',
};
function assertion(
  overrides: Record<string, unknown> = {},
  headerOverrides: Record<string, unknown> = {},
) {
  const header = Buffer.from(
    JSON.stringify({ alg: 'EdDSA', typ: 'studio-login+jwt', kid: 'v1', ...headerOverrides }),
  ).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: trust.issuer,
      aud: trust.audience,
      sub: 'owner',
      nonce,
      jti: randomUUID(),
      iat: now.getTime() / 1000,
      exp: now.getTime() / 1000 + 120,
      ...overrides,
    }),
  ).toString('base64url');
  return `${header}.${payload}.${sign(null, Buffer.from(`${header}.${payload}`), keys.privateKey).toString('base64url')}`;
}
function configValues() {
  return {
    NODE_ENV: 'production',
    ANSWER_MYSTERY_ENV: 'PRODUCTION',
    DATABASE_URL:
      'postgres://answer_mystery_app:9De8Lf73Qm5Rw8z7@127.0.0.1:5432/answer_mystery?sslmode=disable',
    ANSWER_MYSTERY_DATABASE_HOSTING: 'SELF_HOSTED_SAME_HOST',
    ANSWER_MYSTERY_STUDIO_ORIGIN: trust.audience,
    ANSWER_MYSTERY_APP_ORIGIN: 'https://app.answer.cn',
    ANSWER_MYSTERY_STUDIO_MOCK_ADMIN: 'false',
    ANSWER_MYSTERY_TRUST_PROXY: '1',
    PAYMENT_PROVIDER: 'disabled',
    LOG_LEVEL: 'info',
    ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'false',
    ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'false',
    ANSWER_MYSTERY_STUDIO_IDENTITY_PROVIDER: 'signed_gateway',
    STUDIO_IDENTITY_ISSUER: trust.issuer,
    STUDIO_IDENTITY_LOGIN_URL: trust.issuer + '/login',
    STUDIO_IDENTITY_PUBLIC_KEY: publicKey,
    STUDIO_IDENTITY_KEY_ID: 'v1',
  };
}
function harness() {
  const h = rbacHarness();
  const sessions = new Map<string, StudioAdminSession>();
  const sessionMethods = {
    createAdminSession: async (session: StudioAdminSession) => {
      if ([...sessions.values()].some((row) => row.tokenHash === session.tokenHash))
        throw new Error('duplicate');
      sessions.set(session.id, session);
      return session;
    },
    findAdminSessionByTokenHash: async (hash: string) =>
      [...sessions.values()].find((row) => row.tokenHash === hash),
    revokeAdminSession: async (id: string, revokedAt: string) => {
      const row = sessions.get(id);
      if (row) sessions.set(id, { ...row, revokedAt });
    },
  };
  const persistence: StudioPersistence = {
    ...h.persistence,
    ...sessionMethods,
    unitOfWork: {
      run: async (work) => {
        const before = new Map(sessions);
        try {
          return await h.persistence.unitOfWork.run((tx) => work({ ...tx, ...sessionMethods }));
        } catch (error) {
          sessions.clear();
          for (const [id, row] of before) sessions.set(id, row);
          throw error;
        }
      },
    },
  };
  const admission = vi.fn(async () => {});
  const auth = new StudioAuthService({
    persistence,
    environment: 'production',
    mockAdminEnabled: false,
    identity: trust,
    productionAdmission: admission,
    now: () => now,
  });
  return { ...h, sessions, persistence, auth, admission };
}
describe('Gate14B production configuration contract (no network)', () => {
  it('admits explicit same-host and verified remote contracts without connecting', () => {
    expect(readStudioServerConfig(configValues())).toMatchObject({
      environment: 'production',
      mockAdminEnabled: false,
      databaseTlsMode: 'disable',
    });
    expect(
      readStudioServerConfig({
        ...configValues(),
        ANSWER_MYSTERY_DATABASE_HOSTING: 'MANAGED_REMOTE',
        DATABASE_URL:
          'postgres://answer_mystery_app:9De8Lf73Qm5Rw8z7@10.30.2.8/answer_mystery?sslmode=verify-full',
        NODE_EXTRA_CA_CERTS: resolve('tests/fixtures/production-ca.pem'),
      }),
    ).toMatchObject({ databaseTlsMode: 'verify-full' });
  });
  it.each([
    { ANSWER_MYSTERY_ENV: 'LOCAL_REVIEW' },
    { ANSWER_MYSTERY_ENV: undefined },
    { ANSWER_MYSTERY_STUDIO_ORIGIN: undefined },
    { ANSWER_MYSTERY_APP_ORIGIN: undefined },
    { ANSWER_MYSTERY_STUDIO_ORIGIN: 'https://localhost' },
    { ANSWER_MYSTERY_STUDIO_ORIGIN: 'https://studio.example.com' },
    { ANSWER_MYSTERY_STUDIO_ORIGIN: 'https://studio.answer.cn/' },
    { ANSWER_MYSTERY_STUDIO_ORIGIN: 'http://studio.answer.cn' },
    { ANSWER_MYSTERY_STUDIO_MOCK_ADMIN: 'true' },
    { ANSWER_MYSTERY_STUDIO_MOCK_ADMIN: undefined },
    { LOG_LEVEL: 'debug' },
    { LOG_LEVEL: 'unknown' },
    { PAYMENT_PROVIDER: 'mock' },
    { ANSWER_MYSTERY_TRUST_PROXY: '0' },
    { ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'true' },
    { ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'true' },
    { ANSWER_MYSTERY_STUDIO_BYPASS_AUTH: 'true' },
    { ANSWER_MYSTERY_STUDIO_DEMO_DATA: 'true' },
    { MOCK_AUTH_SESSION_SECRET: 'forbidden' },
    { DATABASE_URL: 'postgres://postgres:postgres@127.0.0.1/answer_mystery?sslmode=disable' },
    {
      DATABASE_URL:
        'postgres://answer_mystery_app:password@127.0.0.1/answer_mystery?sslmode=disable',
    },
    {
      DATABASE_URL:
        'postgres://answer_mystery_app:9De8Lf73Qm5Rw8z7@127.0.0.1/answer_mystery_test?sslmode=disable',
    },
    {
      DATABASE_URL:
        'postgres://answer_mystery_app:9De8Lf73Qm5Rw8z7@127.0.0.1/answer_mystery?sslmode=disable&sslmode=verify-full',
    },
    { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
    { ANSWER_MYSTERY_DATABASE_HOSTING: undefined },
    { ANSWER_MYSTERY_STUDIO_IDENTITY_PROVIDER: 'disabled' },
    { STUDIO_IDENTITY_PUBLIC_KEY: '' },
    { STUDIO_IDENTITY_KEY_ID: '' },
    { STUDIO_IDENTITY_LOGIN_URL: 'https://attacker.cn/login' },
  ])('fails closed for unsafe configuration %j', (change) => {
    expect(() => readStudioServerConfig({ ...configValues(), ...change })).toThrow();
  });
  it('rejects weak remote TLS and missing CA; local review cannot contact remote databases', () => {
    expect(() =>
      readStudioServerConfig({
        ...configValues(),
        ANSWER_MYSTERY_DATABASE_HOSTING: 'MANAGED_REMOTE',
        DATABASE_URL:
          'postgres://answer_mystery_app:9De8Lf73Qm5Rw8z7@10.30.2.8/answer_mystery?sslmode=require',
      }),
    ).toThrow();
    expect(() =>
      readStudioServerConfig({
        ...configValues(),
        ANSWER_MYSTERY_DATABASE_HOSTING: 'MANAGED_REMOTE',
        DATABASE_URL:
          'postgres://answer_mystery_app:9De8Lf73Qm5Rw8z7@10.30.2.8/answer_mystery?sslmode=verify-full',
      }),
    ).toThrow();
    expect(() =>
      readStudioServerConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgres://test:password@10.30.2.8/answer_mystery_test',
      }),
    ).toThrow();
  });
});
describe('Gate14B administrator identity and existing session contract', () => {
  it('verifies the pinned key and creates a role from persisted identity', async () => {
    const h = harness();
    const ticket = assertion();
    expect(verifyStudioIdentity(ticket, nonce, trust, now).sub).toBe('owner');
    const session = await h.auth.createIdentitySession(ticket, nonce);
    expect((await h.auth.authenticate(session.token)).role).toBe('owner');
    expect(h.sessions.size).toBe(2);
    expect([...h.sessions.values()].every((row) => row.tokenHash !== session.token)).toBe(true);
    expect(h.audit.at(-1)).toMatchObject({
      action: 'ADMIN_LOGIN',
      roleSnapshot: 'owner',
      requestId: expect.any(String),
    });
    expect(JSON.stringify(h.audit)).not.toContain(ticket);
    expect(JSON.stringify(h.audit)).not.toContain(session.token);
    await expect(h.auth.createIdentitySession(ticket, nonce)).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
  });
  it.each([
    { iss: 'https://attacker.cn' },
    { aud: 'https://other.answer.cn' },
    { nonce: 'x'.repeat(43) },
    { iat: now.getTime() / 1000 + 1 },
    { exp: now.getTime() / 1000 },
    { exp: now.getTime() / 1000 + 121 },
    { sub: 'studio-development-owner' },
    { role: 'owner' },
    { jti: 'not-a-uuid' },
  ])('rejects invalid signed claims %j', (change) =>
    expect(() => verifyStudioIdentity(assertion(change), nonce, trust, now)).toThrow(),
  );
  it('rejects algorithm/key substitution, malformed tickets and invalid signatures', () => {
    for (const header of [{ alg: 'none' }, { kid: 'other' }, { typ: 'JWT' }])
      expect(() => verifyStudioIdentity(assertion({}, header), nonce, trust, now)).toThrow();
    const ticket = assertion();
    for (const invalid of ['', 'x'.repeat(4097), ticket.slice(0, -12) + 'x'.repeat(12)])
      expect(() => verifyStudioIdentity(invalid, nonce, trust, now)).toThrow();
  });
  it('fails closed for unknown/disabled principals and production dev sessions', async () => {
    const h = harness();
    h.admins.set('editor', { ...h.admins.get('editor')!, status: 'disabled' });
    await expect(
      h.auth.createIdentitySession(assertion({ sub: 'editor' }), nonce),
    ).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    await expect(
      h.auth.createIdentitySession(assertion({ sub: 'unknown' }), nonce),
    ).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    await expect(h.auth.createDevelopmentSession()).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
    expect(h.sessions.size).toBe(0);
  });
  it('rolls back sessions and bootstrap together with audit failure', async () => {
    const h = harness();
    h.admins.clear();
    h.setAuditFailure(true);
    await expect(
      h.auth.createIdentitySession(assertion({ sub: 'first-owner' }), nonce),
    ).rejects.toThrow('audit failure');
    expect(h.sessions.size).toBe(0);
    expect(h.admins.size).toBe(0);
    h.setAuditFailure(false);
    const session = await h.auth.createIdentitySession(assertion({ sub: 'first-owner' }), nonce);
    expect(session.actor.role).toBe('owner');
    expect(h.audit.map((row) => row.action)).toEqual(['CREATE_ADMIN', 'ADMIN_LOGIN']);
  });
  it('propagates persisted role changes and revokes logout; production admission is mandatory', async () => {
    const h = harness();
    const session = await h.auth.createIdentitySession(assertion({ sub: 'editor' }), nonce);
    h.admins.set('editor', { ...h.admins.get('editor')!, role: 'analyst' });
    expect((await h.auth.authenticate(session.token)).role).toBe('analyst');
    await h.auth.revokeSession(session.token);
    await expect(h.auth.authenticate(session.token)).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
    expect(h.audit.at(-1)).toMatchObject({ action: 'ADMIN_LOGOUT', roleSnapshot: 'analyst' });
    h.admission.mockRejectedValue(new Error('schema admission denied'));
    await expect(h.auth.createIdentitySession(assertion(), nonce)).rejects.toThrow(
      'schema admission denied',
    );
    const closed = new StudioAuthService({
      persistence: h.persistence,
      environment: 'production',
      mockAdminEnabled: false,
    });
    await expect(closed.authenticate('anything')).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
  });
});
describe('Gate14B actual identity/session HTTP handlers (isolated)', () => {
  let h: ReturnType<typeof harness>;
  function request(
    path: string,
    body?: unknown,
    cookie = '',
    origin = trust.audience,
    method?: string,
  ) {
    return new Request(trust.audience + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        host: 'studio.answer.cn',
        'x-forwarded-proto': 'https',
        origin,
        'content-type': 'application/json',
        cookie,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  beforeEach(() => {
    h = harness();
    holder.runtime = { config: readStudioServerConfig(configValues()), auth: h.auth };
  });
  it('starts browser-bound login, verifies nonce, issues secure cookies and revokes the session', async () => {
    expect(await (await identityGET(request('/api/studio/identity'))).json()).toEqual({
      ok: true,
      mode: 'identity',
    });
    const challenge = await identityPOST(request('/api/studio/identity?start=true', {}));
    expect(challenge.status).toBe(200);
    const challengeCookie = challenge.headers.get('set-cookie')!;
    expect(challengeCookie).toContain('HttpOnly');
    expect(challengeCookie).toContain('Secure');
    const payload = await challenge.json();
    const actualNonce = new URL(payload.redirectUrl).searchParams.get('nonce')!;
    const response = await identityPOST(
      request(
        '/api/studio/identity',
        { assertion: assertion({ nonce: actualNonce }) },
        challengeCookie.split(';')[0],
      ),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('SameSite=Strict');
    const token = response.headers
      .get('set-cookie')!
      .match(/answer_mystery_studio_session=([^;]+)/)![1];
    expect(h.sessions.size).toBe(2);
    const logout = await sessionDELETE(
      request(
        '/api/studio/session',
        undefined,
        `answer_mystery_studio_session=${token}`,
        trust.audience,
        'DELETE',
      ),
    );
    expect(logout.status).toBe(200);
    const hash = createHash('sha256').update(token).digest('hex');
    expect([...h.sessions.values()].find((row) => row.tokenHash === hash)?.revokedAt).toBeTruthy();
  });
  it('denies missing nonce, cross-origin requests, malformed input and dev login in production', async () => {
    expect(
      (await identityPOST(request('/api/studio/identity', { assertion: assertion() }))).status,
    ).toBe(401);
    expect(
      (
        await identityPOST(
          request('/api/studio/identity?start=true', {}, '', 'https://attacker.cn'),
        )
      ).status,
    ).toBe(403);
    expect(
      (await identityPOST(request('/api/studio/identity?start=true', { role: 'owner' }))).status,
    ).toBe(400);
    expect((await devPOST(request('/api/studio/session', {}))).status).toBe(401);
    expect(h.sessions.size).toBe(0);
  });
  it('denies poisoned host/proxy headers without issuing any session', async () => {
    const poisoned = request('/api/studio/identity?start=true', {});
    poisoned.headers.set('x-forwarded-host', 'attacker.cn');
    expect((await identityPOST(poisoned)).status).toBe(403);
    expect(h.sessions.size).toBe(0);
  });
  it('protects the legacy Studio published-data route in production before any content read', async () => {
    const find = vi.fn();
    holder.runtime = {
      config: readStudioServerConfig(configValues()),
      auth: h.auth,
      published: { find },
    };
    const context = { params: Promise.resolve({ slug: 'isolated-content' }) };
    expect(
      (await publishedGET(request('/api/published/tests/isolated-content'), context)).status,
    ).toBe(401);
    const session = await h.auth.createIdentitySession(assertion({ sub: 'editor' }), nonce);
    h.admins.set('editor', { ...h.admins.get('editor')!, role: 'support' });
    expect(
      (
        await publishedGET(
          request(
            '/api/published/tests/isolated-content',
            undefined,
            `answer_mystery_studio_session=${session.token}`,
          ),
          context,
        )
      ).status,
    ).toBe(403);
    expect(find).not.toHaveBeenCalled();
  });
  it('serves authorized published-data reads with private no-store caching in production', async () => {
    const session = await h.auth.createIdentitySession(assertion({ sub: 'editor' }), nonce);
    const find = vi.fn().mockResolvedValue({
      publication: { id: 'isolated' },
      testVersion: {},
      modelVersion: {},
      resultTemplateVersion: {},
    });
    holder.runtime = {
      config: readStudioServerConfig(configValues()),
      auth: h.auth,
      published: { find },
    };
    const response = await publishedGET(
      request(
        '/api/published/tests/isolated-content?version=1',
        undefined,
        `answer_mystery_studio_session=${session.token}`,
      ),
      { params: Promise.resolve({ slug: 'isolated-content' }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store, max-age=0');
    expect(find).toHaveBeenCalledWith('isolated-content', 1);
  });
});

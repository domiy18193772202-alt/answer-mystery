import { NextRequest } from 'next/server';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GET as publicPolicy } from '../apps/client/app/api/public/policy/route';
import {
  loadServerRuntimeConfig,
  type ServerEnvironmentValues,
} from '../apps/client/app/_server/config';
import {
  requireCanonicalRequestHost,
  requireSameOriginJsonMutation,
  WEB_AUTH_SESSION_COOKIE,
} from '../apps/client/app/_server/http';
import { redactProductionLogValue } from '../apps/client/app/_server/production-logging';
import {
  closeServerRuntimeForTests,
  createServerRuntime,
  installServerRuntimeForTests,
} from '../apps/client/app/_server/runtime';
import { POST as deleteAccount } from '../apps/client/app/api/account/delete/route';
import { POST as exportAccount } from '../apps/client/app/api/account/data-export/route';
import { POST as claimHistory } from '../apps/client/app/api/claim/route';
import { GET as identityStatus } from '../apps/client/app/api/identity/status/route';
import { POST as loginAccount } from '../apps/client/app/api/web-account/login/route';
import { POST as logoutAccount } from '../apps/client/app/api/web-account/logout/route';
import { POST as recoverAccount } from '../apps/client/app/api/web-account/recover/route';
import { POST as registerAccount } from '../apps/client/app/api/web-account/register/route';
import {
  createAccountLifecycleService,
  createInMemoryApplicationRateLimiter,
  FORMAL_THREE_KINGDOMS_CONTENT,
} from '../packages/application/src';
import { ANALYTICS_EVENTS, CLIENT_ANALYTICS_EVENTS } from '../packages/domain/src/growth';

const ORIGIN = 'http://localhost:3000';
const NOW = '2026-09-20T08:00:00.000Z';
const CLIENT_SUBJECT = 'gate13-web-credential-client';

function localWebConfig() {
  return loadServerRuntimeConfig({
    NODE_ENV: 'test',
    ANSWER_MYSTERY_ENV: 'TEST',
    ANSWER_MYSTERY_APP_ORIGIN: ORIGIN,
    ANSWER_MYSTERY_API_ORIGIN: ORIGIN,
    ANSWER_MYSTERY_ASSET_BASE_URL: ORIGIN,
    AUTH_PROVIDER: 'disabled',
    ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'false',
    WEB_CREDENTIAL_AUTH_ENABLED: 'true',
    WEB_CREDENTIAL_PEPPER: 'gate13-test-web-credential-pepper-material',
    LOG_LEVEL: 'error',
  });
}

function productionWebValues(overrides: ServerEnvironmentValues = {}): ServerEnvironmentValues {
  return {
    NODE_ENV: 'production',
    ANSWER_MYSTERY_ENV: 'PRODUCTION',
    ANSWER_MYSTERY_APP_ORIGIN: 'https://daanmijing.cn',
    ANSWER_MYSTERY_API_ORIGIN: 'https://daanmijing.cn',
    ANSWER_MYSTERY_ASSET_BASE_URL: 'https://daanmijing.cn',
    ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'postgres',
    ANSWER_MYSTERY_DATABASE_HOSTING: 'MANAGED_REMOTE',
    DATABASE_URL:
      'postgresql://answer_mystery_app:Strong-Pass-2026@db.internal/answer_mystery?sslmode=verify-full',
    NODE_EXTRA_CA_CERTS: resolve('tests/fixtures/production-ca.pem'),
    GUEST_SESSION_HMAC_KEYS: `guest-v1:${'g'.repeat(40)}`,
    GUEST_SESSION_HMAC_CURRENT_VERSION: 'guest-v1',
    AUTH_SESSION_HMAC_KEYS: `auth-v1:${'a'.repeat(40)}`,
    AUTH_SESSION_HMAC_CURRENT_VERSION: 'auth-v1',
    WEB_CREDENTIAL_AUTH_ENABLED: 'true',
    WEB_CREDENTIAL_PEPPER: 'p'.repeat(40),
    WECHAT_LOGIN_ENABLED: 'false',
    AUTH_PROVIDER: 'disabled',
    PAYMENT_PROVIDER: 'disabled',
    ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY: 'r'.repeat(40),
    ANSWER_MYSTERY_RATE_LIMIT_STORE: 'postgres',
    ANSWER_MYSTERY_TRUST_PROXY: '1',
    ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'false',
    ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'false',
    ANSWER_MYSTERY_BUILD_VERSION: 'gate13-f1.1',
    ANSWER_MYSTERY_BUILD_COMMIT: 'd5fca1b5ac4ca9e0302207c1c9b425585bf8c61e',
    ANSWER_MYSTERY_BUILD_TIME: NOW,
    ANSWER_MYSTERY_LEGAL_OPERATOR_NAME: 'Human Confirmed Operator',
    ANSWER_MYSTERY_SUPPORT_EMAIL: 'support@answer-mystery.cn',
    ANSWER_MYSTERY_POLICY_EFFECTIVE_DATE: '2026-09-20',
    LOG_LEVEL: 'info',
    ...overrides,
  };
}

function mutationRequest(path: string, body: unknown, cookies?: string) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: {
      host: 'localhost:3000',
      origin: ORIGIN,
      'content-type': 'application/json',
      'x-answer-mystery-client-subject': CLIENT_SUBJECT,
      ...(cookies ? { cookie: cookies } : {}),
    },
    body: JSON.stringify(body),
  });
}

function getRequest(path: string, cookies?: string) {
  return new NextRequest(`${ORIGIN}${path}`, {
    headers: { host: 'localhost:3000', ...(cookies ? { cookie: cookies } : {}) },
  });
}

function cookiePair(response: Response, name: string): string {
  const header = response.headers.get('set-cookie') ?? '';
  const match = new RegExp(`(?:^|,\\s*)${name}=([^;]*)`).exec(header);
  if (!match) throw new Error(`Missing ${name} cookie`);
  return `${name}=${match[1]}`;
}

afterEach(async () => {
  await closeServerRuntimeForTests();
});

describe('Gate 13 final public policy and ICP rendering', () => {
  const policy = {
    operatorName: '嘉峪关市望旬电子商务店（个体工商户）',
    supportEmail: '194968882@qq.com',
    effectiveDate: '2026-09-30',
    icpNumber: null,
  };

  it.each([undefined, '', '   ', '测试备案fixture-20260930'])(
    'normalizes the public ICP configuration without a fallback: %s',
    async (value) => {
      const config = loadServerRuntimeConfig({
        NODE_ENV: 'test',
        ANSWER_MYSTERY_ENV: 'TEST',
        ANSWER_MYSTERY_APP_ORIGIN: ORIGIN,
        ANSWER_MYSTERY_SUPPORT_EMAIL: policy.supportEmail,
        ANSWER_MYSTERY_ICP_NUMBER: value,
      });
      installServerRuntimeForTests(createServerRuntime(config));
      const response = await publicPolicy(getRequest('/api/public/policy'));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        supportEmail: policy.supportEmail,
        icpNumber: value?.trim() || null,
      });
    },
  );
});

describe('Gate 13 production Web credential identity', () => {
  it('completes guest claim, registration, login, export, recovery, logout, and deletion on one canonical account', async () => {
    const runtime = createServerRuntime(localWebConfig(), () => NOW);
    installServerRuntimeForTests(runtime);
    const guest = await runtime.guestSessions.issue();
    const anonymousPrincipal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const attempt = await runtime.attempts.startAttempt({ principal: anonymousPrincipal });
    for (const [index, question] of FORMAL_THREE_KINGDOMS_CONTENT.test.questions.entries()) {
      const option = question.options[index % question.options.length]!;
      await runtime.attempts.saveAnswer({
        principal: anonymousPrincipal,
        attemptId: attempt.id,
        questionId: question.questionId,
        optionId: option.optionId,
      });
    }
    await runtime.attempts.completeAttempt({
      principal: anonymousPrincipal,
      attemptId: attempt.id,
    });

    const registrationResponse = await registerAccount(
      mutationRequest('/api/web-account/register', {
        displayName: '秘境旅人',
        loginName: 'gate13.user',
        password: 'Correct-Horse-13',
        passwordConfirmation: 'Correct-Horse-13',
      }),
    );
    expect(registrationResponse.status).toBe(201);
    const registrationBody = (await registrationResponse.json()) as {
      recoveryKey: string;
      account: { loginName: string };
    };
    expect(registrationBody.recoveryKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(registrationBody.account.loginName).toBe('gate13.user');
    const firstSession = cookiePair(registrationResponse, WEB_AUTH_SESSION_COOKIE);
    const registeredStatus = await identityStatus(getRequest('/api/identity/status', firstSession));
    expect(registeredStatus.status).toBe(200);
    expect(await registeredStatus.json()).toMatchObject({
      state: 'AUTHENTICATED',
      credentialAuthKind: 'web',
    });

    const duplicate = await registerAccount(
      mutationRequest('/api/web-account/register', {
        displayName: '另一个人',
        loginName: 'GATE13.USER',
        password: 'Another-Pass-13',
        passwordConfirmation: 'Another-Pass-13',
      }),
    );
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toEqual({ error: 'registration_unavailable' });

    const guestCookie = `answer_mystery_guest=${guest.rawToken}`;
    const claimBody = { idempotencyKey: 'gate13-claim-request-0001' };
    const claim = await claimHistory(
      mutationRequest('/api/claim', claimBody, `${guestCookie}; ${firstSession}`),
    );
    expect(claim.status).toBe(200);
    expect(await claim.json()).toMatchObject({ saved: true, claimedAttemptCount: 1 });
    const repeatedClaim = await claimHistory(
      mutationRequest('/api/claim', claimBody, `${guestCookie}; ${firstSession}`),
    );
    expect(repeatedClaim.status).toBe(200);
    expect(await repeatedClaim.json()).toMatchObject({ saved: true, claimedAttemptCount: 1 });

    const principal = await runtime.webCredentialAuth!.resolve(firstSession.split('=')[1]);
    expect(principal).not.toBeNull();
    expect((await runtime.archive.getHistory(principal)).attempts).toHaveLength(1);
    const storedCredential = await runtime.repositories.unitOfWork.run((repositories) =>
      repositories.webCredentials.findByLoginName('gate13.user'),
    );
    expect(storedCredential?.passwordHash).not.toContain('Correct-Horse-13');
    expect(storedCredential?.recoveryHash).not.toContain(registrationBody.recoveryKey);

    const exportResponse = await exportAccount(
      mutationRequest('/api/account/data-export', {}, firstSession),
    );
    expect(exportResponse.status).toBe(200);
    expect(await exportResponse.text()).toContain(attempt.id);

    const wrongPassword = await loginAccount(
      mutationRequest('/api/web-account/login', {
        loginName: 'gate13.user',
        password: 'Wrong-Password-13',
      }),
    );
    const unknownUser = await loginAccount(
      mutationRequest('/api/web-account/login', {
        loginName: 'unknown.user',
        password: 'Wrong-Password-13',
      }),
    );
    expect(wrongPassword.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownUser.json());

    const repeatedLogin = await loginAccount(
      mutationRequest('/api/web-account/login', {
        loginName: 'gate13.user',
        password: 'Correct-Horse-13',
      }),
    );
    expect(repeatedLogin.status).toBe(200);
    const secondSession = cookiePair(repeatedLogin, WEB_AUTH_SESSION_COOKIE);

    const recovery = await recoverAccount(
      mutationRequest('/api/web-account/recover', {
        loginName: 'gate13.user',
        recoveryKey: registrationBody.recoveryKey,
        newPassword: 'Replacement-Pass-13',
        passwordConfirmation: 'Replacement-Pass-13',
      }),
    );
    expect(recovery.status).toBe(200);
    const recoveryBody = (await recovery.json()) as { recoveryKey: string };
    expect(recoveryBody.recoveryKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(recoveryBody.recoveryKey).not.toBe(registrationBody.recoveryKey);
    expect(await runtime.webCredentialAuth!.resolve(firstSession.split('=')[1])).toBeNull();
    expect(await runtime.webCredentialAuth!.resolve(secondSession.split('=')[1])).toBeNull();
    expect((await identityStatus(getRequest('/api/identity/status', firstSession))).status).toBe(
      401,
    );

    const oldRecovery = await recoverAccount(
      mutationRequest('/api/web-account/recover', {
        loginName: 'gate13.user',
        recoveryKey: registrationBody.recoveryKey,
        newPassword: 'Another-Replacement-13',
        passwordConfirmation: 'Another-Replacement-13',
      }),
    );
    expect(oldRecovery.status).toBe(401);
    const unknownRecovery = await recoverAccount(
      mutationRequest('/api/web-account/recover', {
        loginName: 'unknown.user',
        recoveryKey: registrationBody.recoveryKey,
        newPassword: 'Another-Replacement-13',
        passwordConfirmation: 'Another-Replacement-13',
      }),
    );
    expect(unknownRecovery.status).toBe(401);
    expect(await oldRecovery.json()).toEqual(await unknownRecovery.json());

    const oldPassword = await loginAccount(
      mutationRequest('/api/web-account/login', {
        loginName: 'gate13.user',
        password: 'Correct-Horse-13',
      }),
    );
    expect(oldPassword.status).toBe(401);
    const newLogin = await loginAccount(
      mutationRequest('/api/web-account/login', {
        loginName: 'gate13.user',
        password: 'Replacement-Pass-13',
      }),
    );
    expect(newLogin.status).toBe(200);
    const currentSession = cookiePair(newLogin, WEB_AUTH_SESSION_COOKIE);

    const logout = await logoutAccount(
      mutationRequest('/api/web-account/logout', {}, currentSession),
    );
    expect(logout.status).toBe(200);
    expect(await runtime.webCredentialAuth!.resolve(currentSession.split('=')[1])).toBeNull();

    const finalLogin = await loginAccount(
      mutationRequest('/api/web-account/login', {
        loginName: 'gate13.user',
        password: 'Replacement-Pass-13',
      }),
    );
    const deletionSession = cookiePair(finalLogin, WEB_AUTH_SESSION_COOKIE);
    const deletionToken = deletionSession.split('=')[1];
    const lifecycle = createAccountLifecycleService({
      persistence: runtime.repositories.accountLifecycle,
      authority: runtime.webCredentialAuth!,
      now: () => NOW,
    });
    const deletion = await deleteAccount(
      mutationRequest(
        '/api/account/delete',
        {
          idempotencyKey: 'gate13-delete-request-0001',
          loginName: 'gate13.user',
          confirmation: 'DELETE',
        },
        deletionSession,
      ),
    );
    expect(deletion.status).toBe(200);
    expect(await deletion.json()).toMatchObject({ state: 'ACCOUNT_DELETED', outcome: 'deleted' });
    expect(await runtime.webCredentialAuth!.resolve(deletionToken)).toBeNull();
    await expect(
      lifecycle.requestDeletion({
        rawSessionToken: deletionToken,
        idempotencyKey: 'gate13-delete-request-0001',
      }),
    ).resolves.toMatchObject({ outcome: 'already_deleted' });
  }, 30_000);

  it('keeps Web production readiness independent from WeChat and fails closed on secrets, legal metadata, and origins', () => {
    expect(loadServerRuntimeConfig(productionWebValues())).toMatchObject({
      webCredentialAuthEnabled: true,
      wechatLoginEnabled: false,
      paymentProvider: 'disabled',
      identityProvider: 'disabled',
      applicationOrigin: 'https://daanmijing.cn',
      apiOrigin: 'https://daanmijing.cn',
    });
    expect(() =>
      loadServerRuntimeConfig(productionWebValues({ WEB_CREDENTIAL_PEPPER: undefined })),
    ).toThrow(/WEB_CREDENTIAL_PEPPER is required/);
    expect(() =>
      loadServerRuntimeConfig(
        productionWebValues({ WEB_CREDENTIAL_PEPPER: 'replace-this-secret-value-1234567890' }),
      ),
    ).toThrow(/placeholder/);
    expect(() =>
      loadServerRuntimeConfig(productionWebValues({ AUTH_SESSION_HMAC_KEYS: undefined })),
    ).toThrow(/Auth session HMAC keys/);
    expect(() =>
      loadServerRuntimeConfig(
        productionWebValues({ ANSWER_MYSTERY_API_ORIGIN: 'https://api.answer-mystery.cn' }),
      ),
    ).toThrow(/daanmijing.cn/);
    expect(() =>
      loadServerRuntimeConfig(productionWebValues({ ANSWER_MYSTERY_LEGAL_OPERATOR_NAME: '待定' })),
    ).toThrow(/placeholder/);
  });

  it('requires explicit same-host hosting and accepts only loopback PostgreSQL without network TLS', () => {
    const local = productionWebValues({
      ANSWER_MYSTERY_DATABASE_HOSTING: 'SELF_HOSTED_SAME_HOST',
      DATABASE_URL:
        'postgresql://answer_mystery_app:Strong-Pass-2026@127.0.0.1:5432/answer_mystery?sslmode=disable',
      NODE_EXTRA_CA_CERTS: undefined,
    });
    expect(loadServerRuntimeConfig(local)).toMatchObject({
      databaseHosting: 'SELF_HOSTED_SAME_HOST',
      databaseTlsMode: 'disable',
    });
    expect(() =>
      loadServerRuntimeConfig({ ...local, ANSWER_MYSTERY_DATABASE_HOSTING: undefined }),
    ).toThrow(/explicit ANSWER_MYSTERY_DATABASE_HOSTING/);
    for (const host of [
      'localhost',
      '[::1]',
      '127.0.0.2',
      '10.0.0.8',
      '192.168.1.8',
      '8.8.8.8',
      'db.internal',
    ]) {
      expect(() =>
        loadServerRuntimeConfig({
          ...local,
          DATABASE_URL: local.DATABASE_URL!.replace('127.0.0.1', host),
        }),
      ).toThrow(/SELF_HOSTED_SAME_HOST/);
    }
    expect(() =>
      loadServerRuntimeConfig({
        ...local,
        DATABASE_URL: local.DATABASE_URL!.replace(':5432/', ':55433/'),
      }),
    ).toThrow(/127\.0\.0\.1:5432/);
    expect(() =>
      loadServerRuntimeConfig({
        ...local,
        DATABASE_URL: local.DATABASE_URL!.replace('sslmode=disable', 'sslmode=verify-full'),
      }),
    ).toThrow(/sslmode=disable/);
    expect(() => loadServerRuntimeConfig({ ...local, NODE_TLS_REJECT_UNAUTHORIZED: '0' })).toThrow(
      /verify TLS/,
    );
  });

  it('keeps managed remote verification and trusted CA mandatory', () => {
    expect(loadServerRuntimeConfig(productionWebValues())).toMatchObject({
      databaseHosting: 'MANAGED_REMOTE',
      databaseTlsMode: 'verify-full',
    });
    expect(() =>
      loadServerRuntimeConfig(
        productionWebValues({
          DATABASE_URL: productionWebValues().DATABASE_URL!.replace('db.internal', '127.0.0.1'),
        }),
      ),
    ).toThrow(/non-local/);
    expect(() =>
      loadServerRuntimeConfig(
        productionWebValues({
          DATABASE_URL: productionWebValues().DATABASE_URL!.replace('verify-full', 'disable'),
        }),
      ),
    ).toThrow(/verify-full/);
    expect(() =>
      loadServerRuntimeConfig(productionWebValues({ NODE_EXTRA_CA_CERTS: undefined })),
    ).toThrow(/NODE_EXTRA_CA_CERTS/);
  });

  it.each([
    [
      'old Web hostname',
      { ANSWER_MYSTERY_APP_ORIGIN: 'https://web.answer-mystery.cn' },
      /daanmijing.cn/,
    ],
    [
      'duplicate TLS mode',
      { DATABASE_URL: `${productionWebValues().DATABASE_URL}&sslmode=disable` },
      /sslmode=verify-full/,
    ],
    [
      'conflicting TLS option',
      { DATABASE_URL: `${productionWebValues().DATABASE_URL}&ssl=require` },
      /permits only/,
    ],
    [
      'local database hostname',
      { DATABASE_URL: productionWebValues().DATABASE_URL?.replace('db.internal', 'postgres') },
      /non-local/,
    ],
    ['missing CA', { NODE_EXTRA_CA_CERTS: undefined }, /NODE_EXTRA_CA_CERTS/],
    ['invalid CA', { NODE_EXTRA_CA_CERTS: resolve('package.json') }, /valid CA PEM/],
    ['certificate bypass', { NODE_TLS_REJECT_UNAUTHORIZED: '0' }, /verify TLS/],
  ] as const)('rejects production drift: %s', (_label, overrides, reason) => {
    expect(() => loadServerRuntimeConfig(productionWebValues(overrides))).toThrow(reason);
  });

  it('identifies an uncommitted release by its baseline and source snapshot, without a false build commit', () => {
    const snapshot = productionWebValues({
      ANSWER_MYSTERY_BUILD_SOURCE_KIND: 'WORKTREE_SNAPSHOT',
      ANSWER_MYSTERY_BUILD_COMMIT: undefined,
      ANSWER_MYSTERY_BASE_COMMIT: 'd5fca1b5ac4ca9e0302207c1c9b425585bf8c61e',
      ANSWER_MYSTERY_SOURCE_SNAPSHOT_SHA256: 'a'.repeat(64),
    });
    expect(loadServerRuntimeConfig(snapshot)).toMatchObject({
      buildSourceKind: 'WORKTREE_SNAPSHOT',
      buildCommit: null,
      baseCommit: 'd5fca1b5ac4ca9e0302207c1c9b425585bf8c61e',
      sourceSnapshotSha256: 'a'.repeat(64),
    });
    expect(() =>
      loadServerRuntimeConfig({
        ...snapshot,
        ANSWER_MYSTERY_BUILD_COMMIT: 'd5fca1b5ac4ca9e0302207c1c9b425585bf8c61e',
      }),
    ).toThrow(/without BUILD_COMMIT/);
    expect(() =>
      loadServerRuntimeConfig({ ...snapshot, ANSWER_MYSTERY_SOURCE_SNAPSHOT_SHA256: undefined }),
    ).toThrow(/SOURCE_SNAPSHOT_SHA256/);
    expect(() =>
      loadServerRuntimeConfig({ ...snapshot, ANSWER_MYSTERY_BUILD_SOURCE_KIND: 'COMMIT' }),
    ).toThrow(/worktree snapshot fields/);
  });

  it('enforces canonical Host/proxy boundaries and cross-origin mutation rejection', () => {
    const direct = mutationRequest('/api/example', {});
    expect(() =>
      requireSameOriginJsonMutation(direct, {
        applicationOrigin: ORIGIN,
        trustedProxy: false,
      }),
    ).not.toThrow();
    const spoofed = new NextRequest(`${ORIGIN}/api/example`, {
      method: 'POST',
      headers: {
        host: 'attacker.invalid',
        origin: ORIGIN,
        'content-type': 'application/json',
        'x-forwarded-host': 'attacker.invalid',
      },
      body: '{}',
    });
    expect(() =>
      requireCanonicalRequestHost(spoofed, {
        applicationOrigin: ORIGIN,
        trustedProxy: false,
      }),
    ).toThrowError(expect.objectContaining({ code: 'host_rejected' }));
    const trusted = new NextRequest('http://internal:3000/api/example', {
      headers: {
        host: 'internal:3000',
        'x-forwarded-host': 'daanmijing.cn',
        'x-forwarded-proto': 'https',
      },
    });
    expect(() =>
      requireCanonicalRequestHost(trusted, {
        applicationOrigin: 'https://daanmijing.cn',
        trustedProxy: true,
      }),
    ).not.toThrow();
    const foreign = new NextRequest(`${ORIGIN}/api/example`, {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: 'https://foreign.invalid',
        'content-type': 'application/json',
      },
      body: '{}',
    });
    expect(() =>
      requireSameOriginJsonMutation(foreign, {
        applicationOrigin: ORIGIN,
        trustedProxy: false,
      }),
    ).toThrowError(expect.objectContaining({ code: 'origin_rejected' }));
    const pathfulOrigin = new NextRequest(`${ORIGIN}/api/example`, {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: `${ORIGIN}/path`,
        'content-type': 'application/json',
      },
      body: '{}',
    });
    expect(() =>
      requireSameOriginJsonMutation(pathfulOrigin, {
        applicationOrigin: ORIGIN,
        trustedProxy: false,
      }),
    ).toThrowError(expect.objectContaining({ code: 'origin_rejected' }));
  });

  it('rate-limits credential and recovery attempts without using usernames as subjects', async () => {
    const limiter = createInMemoryApplicationRateLimiter({
      limits: { web_credential_login: 2, web_credential_recovery: 1 },
    });
    await limiter.consume('web_credential_login', 'network-hash');
    await limiter.consume('web_credential_login', 'network-hash');
    expect(() => limiter.consume('web_credential_login', 'network-hash')).toThrowError(
      expect.objectContaining({ code: 'RATE_LIMITED' }),
    );
    await limiter.consume('web_credential_recovery', 'network-hash');
    expect(() => limiter.consume('web_credential_recovery', 'network-hash')).toThrowError(
      expect.objectContaining({ code: 'RATE_LIMITED' }),
    );
  });

  it('redacts every credential secret and exposes only safe identity event names', () => {
    expect(
      redactProductionLogValue({
        password: 'never-log-password',
        recoveryKey: 'never-log-recovery',
        sessionToken: 'never-log-session',
        answers: ['never-log-answers'],
        failureClass: 'invalid_credentials',
      }),
    ).toEqual({
      password: '[REDACTED]',
      recoveryKey: '[REDACTED]',
      sessionToken: '[REDACTED]',
      answers: '[REDACTED]',
      failureClass: 'invalid_credentials',
    });
    expect(CLIENT_ANALYTICS_EVENTS).toContain('account_prompt_viewed');
    expect(ANALYTICS_EVENTS).toEqual(
      expect.arrayContaining([
        'registration_succeeded',
        'registration_failed',
        'login_succeeded',
        'login_failed',
        'guest_claim_succeeded',
        'guest_claim_failed',
        'logout_completed',
        'account_delete_started',
        'account_delete_succeeded',
        'account_delete_failed',
      ]),
    );
  });
});

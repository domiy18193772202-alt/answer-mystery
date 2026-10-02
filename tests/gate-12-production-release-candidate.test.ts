import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GATE12_PRODUCTION_ANONYMOUS_RETENTION_POLICY,
  UserDataExportApplicationError,
  createUserDataExportService,
  type RateLimitStore,
} from '../packages/application/src';
import type { UserDataExportRecords } from '../packages/domain/src/cloud-identity';
import {
  isReviewSurfaceEnabled,
  loadServerRuntimeConfig,
  type ServerEnvironmentValues,
} from '../apps/client/app/_server/config';
import {
  closeServerRuntimeForTests,
  createServerRuntime,
  installServerRuntimeForTests,
} from '../apps/client/app/_server/runtime';
import { TestWeChatIdentityProvider } from '../apps/client/app/_server/wechat-identity';
import { POST as registerLocalAccount } from '../apps/client/app/api/local-account/register/route';
import { POST as exportWebData } from '../apps/client/app/api/account/data-export/route';
import { POST as exportMiniappData } from '../apps/client/app/api/miniapp/account/data-export/route';
import { runtimeWorldFromCatalog } from '../apps/client/app/_lib/published-client';
import { productionSafeCharacterAsset } from '../apps/client/app/_lib/production-character-assets';

const ORIGIN = 'http://localhost:3000';
const FIXED_NOW = '2026-09-09T12:00:00.000Z';
const BASELINE_COMMIT = 'da1618b97878f8cda389f177090b1bbec28f0dc3';

function emptyRecords(): UserDataExportRecords {
  return {
    account: { status: 'active', createdAt: FIXED_NOW },
    authIdentities: [],
    authSessions: [],
    webCredentialProfiles: [],
    claims: [],
    attempts: [],
    answers: [],
    resultSnapshots: [],
    profileSnapshots: [],
    profileSources: [],
    shares: [],
    referrals: [],
    analyticsEvents: [],
    orders: [],
    paymentMetadata: [],
    rewardLedger: [],
    entitlements: [],
    accountLifecycle: [],
  };
}

function localRequest(path: string, body: unknown, cookie?: string) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'content-type': 'application/json',
      'x-answer-mystery-client-subject': 'gate12-unit-client-a',
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function responseCookie(response: Response): { readonly cookie: string; readonly token: string } {
  const value = /answer_mystery_mock_auth=([^;]+)/.exec(
    response.headers.get('set-cookie') ?? '',
  )?.[1];
  if (!value) throw new Error('Local auth cookie was not issued');
  return { cookie: `answer_mystery_mock_auth=${value}`, token: value };
}

function localConfig() {
  return loadServerRuntimeConfig({
    NODE_ENV: 'test',
    ANSWER_MYSTERY_ENV: 'TEST',
    ANSWER_MYSTERY_APP_ORIGIN: ORIGIN,
    ANSWER_MYSTERY_API_ORIGIN: ORIGIN,
    ANSWER_MYSTERY_ASSET_BASE_URL: ORIGIN,
    ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'memory',
    AUTH_PROVIDER: 'mock',
    LOG_LEVEL: 'error',
  });
}

function productionValues(overrides: ServerEnvironmentValues = {}): ServerEnvironmentValues {
  return {
    NODE_ENV: 'production',
    ANSWER_MYSTERY_ENV: 'PRODUCTION',
    ANSWER_MYSTERY_APP_ORIGIN: 'https://daanmijing.cn',
    ANSWER_MYSTERY_API_ORIGIN: 'https://daanmijing.cn',
    ANSWER_MYSTERY_ASSET_BASE_URL: 'https://daanmijing.cn',
    ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'postgres',
    ANSWER_MYSTERY_DATABASE_HOSTING: 'MANAGED_REMOTE',
    DATABASE_URL:
      'postgresql://answer_mystery_app:R4nd0m-Pass-2026@db.internal/answer_mystery?sslmode=verify-full',
    NODE_EXTRA_CA_CERTS: resolve('tests/fixtures/production-ca.pem'),
    GUEST_SESSION_HMAC_KEYS: `prod-v1:${'g'.repeat(40)}`,
    GUEST_SESSION_HMAC_CURRENT_VERSION: 'prod-v1',
    AUTH_SESSION_HMAC_KEYS: `auth-v1:${'a'.repeat(40)}`,
    AUTH_SESSION_HMAC_CURRENT_VERSION: 'auth-v1',
    ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY: 'r'.repeat(40),
    ANSWER_MYSTERY_RATE_LIMIT_STORE: 'postgres',
    ANSWER_MYSTERY_TRUST_PROXY: '1',
    AUTH_PROVIDER: 'wechat',
    WECHAT_LOGIN_ENABLED: 'true',
    WECHAT_APP_ID: 'wx1234567890abcdef',
    WECHAT_APP_SECRET: 'w'.repeat(40),
    PAYMENT_PROVIDER: 'disabled',
    ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'false',
    ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'false',
    ANSWER_MYSTERY_BUILD_VERSION: 'gate12-rc.1',
    ANSWER_MYSTERY_BUILD_COMMIT: BASELINE_COMMIT,
    ANSWER_MYSTERY_BUILD_TIME: FIXED_NOW,
    ANSWER_MYSTERY_LEGAL_OPERATOR_NAME: 'Gate 12 Test Operator',
    ANSWER_MYSTERY_SUPPORT_EMAIL: 'support@answer-mystery-rc.cn',
    ANSWER_MYSTERY_POLICY_EFFECTIVE_DATE: '2026-09-10',
    LOG_LEVEL: 'info',
    ...overrides,
  };
}

afterEach(async () => {
  await closeServerRuntimeForTests();
  vi.unstubAllEnvs();
});

describe('Gate 12 deterministic user data export boundary', () => {
  it('pins schema/version/ordering and fails closed on collection or byte bounds', async () => {
    const records = emptyRecords();
    const service = createUserDataExportService({
      reader: { readUserData: async () => records },
      now: () => FIXED_NOW,
    });
    const first = await service.exportFor({ userId: 'user-a' });
    const second = await service.exportFor({ userId: 'user-a' });
    expect(first.serialized).toBe(second.serialized);
    expect(first.document).toMatchObject({
      schemaVersion: 2,
      kind: 'ANSWER_MYSTERY_USER_DATA',
      generatedAt: FIXED_NOW,
    });
    expect(first.filename).toBe('answer-mystery-data-2026-09-09.json');
    await expect(service.exportFor(null)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });

    const tooMany = createUserDataExportService({
      reader: {
        readUserData: async () => ({
          ...records,
          authSessions: [
            { createdAt: FIXED_NOW, expiresAt: FIXED_NOW, revokedAt: null },
            { createdAt: FIXED_NOW, expiresAt: FIXED_NOW, revokedAt: null },
          ],
        }),
      },
      maximumRecordsPerCollection: 1,
      now: () => FIXED_NOW,
    });
    await expect(tooMany.exportFor({ userId: 'user-a' })).rejects.toMatchObject({
      code: 'PAYLOAD_LIMIT_EXCEEDED',
    });

    const tooLarge = createUserDataExportService({
      reader: {
        readUserData: async () => ({
          ...records,
          profileSnapshots: [
            {
              id: 'profile-a',
              profileVersion: 'STAGE_PROFILE_V2',
              data: 'x'.repeat(2_000),
              generatedAt: FIXED_NOW,
            },
          ],
        }),
      },
      maximumPayloadBytes: 1_024,
      now: () => FIXED_NOW,
    });
    await expect(tooLarge.exportFor({ userId: 'user-a' })).rejects.toBeInstanceOf(
      UserDataExportApplicationError,
    );
  });

  it('derives the Web export owner from the opaque cookie and rejects forged owners', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    let now = FIXED_NOW;
    const runtime = createServerRuntime(localConfig(), () => now);
    installServerRuntimeForTests(runtime);

    const aRegistration = await registerLocalAccount(
      localRequest('/api/local-account/register', {
        displayName: '甲用户',
        loginName: 'gate12-user-a',
        password: 'safe-local-password-a',
      }),
    );
    const bRegistration = await registerLocalAccount(
      localRequest('/api/local-account/register', {
        displayName: '乙用户',
        loginName: 'gate12-user-b',
        password: 'safe-local-password-b',
      }),
    );
    const a = responseCookie(aRegistration);
    const b = responseCookie(bRegistration);
    const principalA = await runtime.mockAuth?.resolve(a.token);
    const principalB = await runtime.mockAuth?.resolve(b.token);
    if (!principalA || !principalB) throw new Error('Controlled accounts were not resolved');

    await runtime.repositories.testAttempts.create({
      id: 'gate12-attempt-a',
      worldId: 'world-a',
      testId: 'test-a',
      testVersion: 'v1',
      modelVersion: 'model-v1',
      resultTemplateVersion: 'template-v1',
      anonymousIdentityId: null,
      userId: principalA.userId,
      originAnonymousIdentityId: null,
      ownershipClaimId: null,
      status: 'in_progress',
      locale: 'zh-CN',
      startedAt: FIXED_NOW,
      completedAt: null,
    });
    await runtime.repositories.testAttempts.create({
      id: 'gate12-attempt-b',
      worldId: 'world-b',
      testId: 'test-b',
      testVersion: 'v1',
      modelVersion: 'model-v1',
      resultTemplateVersion: 'template-v1',
      anonymousIdentityId: null,
      userId: principalB.userId,
      originAnonymousIdentityId: null,
      ownershipClaimId: null,
      status: 'in_progress',
      locale: 'zh-CN',
      startedAt: FIXED_NOW,
      completedAt: null,
    });

    const forged = await exportWebData(
      localRequest('/api/account/data-export', { userId: principalB.userId }, a.cookie),
    );
    expect(forged.status).toBe(400);
    const exported = await exportWebData(localRequest('/api/account/data-export', {}, a.cookie));
    expect(exported.status).toBe(200);
    expect(exported.headers.get('content-disposition')).toContain(
      'answer-mystery-data-2026-09-09.json',
    );
    const body = (await exported.json()) as { readonly data: UserDataExportRecords };
    expect(body.data.attempts.map((attempt) => attempt.id)).toEqual(['gate12-attempt-a']);
    expect(JSON.stringify(body)).not.toContain('gate12-attempt-b');
    expect(JSON.stringify(body)).not.toContain(principalB.userId);
    expect(await exportWebData(localRequest('/api/account/data-export', {}))).toMatchObject({
      status: 401,
    });

    now = '2026-09-11T12:00:00.000Z';
    expect(
      await exportWebData(localRequest('/api/account/data-export', {}, a.cookie)),
    ).toMatchObject({ status: 401 });
  });

  it('denies a deleted account session on the Mini Program export route', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const runtime = createServerRuntime(localConfig(), () => FIXED_NOW, {
      wechatIdentityProvider: new TestWeChatIdentityProvider(async () => ({
        openId: 'controlled-gate12-openid',
        unionId: null,
      })),
    });
    const authentication = await runtime.wechatIdentity.authenticate('gate12-code-001');
    await runtime.accountLifecycle.requestDeletion({
      rawSessionToken: authentication.rawSessionToken,
      idempotencyKey: 'gate12-delete-idempotency-001',
    });
    installServerRuntimeForTests(runtime);
    const response = await exportMiniappData(
      new NextRequest(`${ORIGIN}/api/miniapp/account/data-export`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-answer-mystery-miniapp': 'wechat-miniapp-v1',
          authorization: `WeChat ${authentication.rawSessionToken}`,
        },
        body: '{}',
      }),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'authentication_required' });
  });
});

describe('Gate 12 PRODUCTION configuration', () => {
  it('accepts an explicit code-only fixture and reports immutable build metadata', () => {
    expect(loadServerRuntimeConfig(productionValues())).toMatchObject({
      answerMysteryEnvironment: 'PRODUCTION',
      persistenceProvider: 'postgres',
      databaseTlsMode: 'verify-full',
      rateLimitStoreProvider: 'postgres',
      identityProvider: 'wechat',
      paymentProvider: 'disabled',
      reviewApisEnabled: false,
      testCredentialsEnabled: false,
      buildVersion: 'gate12-rc.1',
      buildCommit: BASELINE_COMMIT,
      buildTime: FIXED_NOW,
    });
  });

  it.each([
    ['reserved domain', { ANSWER_MYSTERY_APP_ORIGIN: 'https://release.invalid' }],
    ['loopback domain', { ANSWER_MYSTERY_API_ORIGIN: 'https://127.0.0.1' }],
    ['mock identity', { AUTH_PROVIDER: 'mock' }],
    ['mock payment', { PAYMENT_PROVIDER: 'mock' }],
    ['memory limiter', { ANSWER_MYSTERY_RATE_LIMIT_STORE: 'memory' }],
    [
      'missing database TLS verification',
      {
        DATABASE_URL: 'postgresql://answer_mystery_app:R4nd0m-Pass-2026@db.internal/answer_mystery',
      },
    ],
    [
      'weak database TLS mode',
      {
        DATABASE_URL:
          'postgresql://answer_mystery_app:R4nd0m-Pass-2026@db.internal/answer_mystery?sslmode=require',
      },
    ],
    ['debug logging', { LOG_LEVEL: 'debug' }],
    ['review API', { ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'true' }],
    ['test credential', { ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'true' }],
    ['mock authentication secret', { MOCK_AUTH_SESSION_SECRET: 'm'.repeat(40) }],
    ['placeholder WeChat ID', { WECHAT_APP_ID: 'wx0000000000000000' }],
    ['missing build version', { ANSWER_MYSTERY_BUILD_VERSION: undefined }],
  ] as const)('fails closed for %s', (_label, overrides) => {
    expect(() => loadServerRuntimeConfig(productionValues(overrides))).toThrow();
  });

  it('keeps the checked-in production environment inventory deliberately unusable', () => {
    const example = readFileSync('.env.production.example', 'utf8');
    expect(example).toContain('ANSWER_MYSTERY_ENV=PRODUCTION');
    expect(example).toContain('ANSWER_MYSTERY_RATE_LIMIT_STORE=postgres');
    expect(example).toContain('ANSWER_MYSTERY_DATABASE_HOSTING=SELF_HOSTED_SAME_HOST');
    expect(example).toContain('SSLMODE_DISABLE');
    expect(example).not.toMatch(/APPSECRET|openid|postgresql:\/\/[^\s]*:[^\s]*@/i);
  });

  it('defaults a production Node process to the exact Gate 12 environment', () => {
    expect(() =>
      loadServerRuntimeConfig({
        ...productionValues(),
        ANSWER_MYSTERY_ENV: undefined,
      }),
    ).not.toThrow();
  });

  it('excludes the Studio review surface from the exact production profile', () => {
    expect(isReviewSurfaceEnabled(productionValues())).toBe(false);
    expect(
      isReviewSurfaceEnabled({
        NODE_ENV: 'test',
        ANSWER_MYSTERY_ENV: 'TEST',
        ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'true',
      }),
    ).toBe(true);
    expect(readFileSync('apps/client/app/studio-preview/page.tsx', 'utf8')).toContain(
      'if (!isReviewSurfaceEnabled()) notFound();',
    );
    expect(readFileSync('apps/client/app/[...slug]/page.tsx', 'utf8')).toContain(
      "if (slug[0] === 'assets') notFound();",
    );
    expect(readFileSync('apps/client/app/api/commerce/orders/[id]/pay/route.ts', 'utf8')).toContain(
      "runtime.config.paymentProvider !== 'mock'",
    );
  });

  it('uses an explicit production retention policy without silently changing its windows', () => {
    expect(GATE12_PRODUCTION_ANONYMOUS_RETENTION_POLICY).toMatchObject({
      label: 'GATE 12 PRODUCTION',
      guestCredentialLifetimeMs: 30 * 24 * 60 * 60 * 1_000,
      completedGuestAttemptLifetimeMs: 90 * 24 * 60 * 60 * 1_000,
    });
    expect(readFileSync('apps/client/app/_server/runtime.ts', 'utf8')).toContain(
      "retentionPolicy.label === 'GATE 12 PRODUCTION'",
    );
  });

  it('exports Mini Program data as a bounded temporary file instead of a large clipboard value', () => {
    const accountPage = readFileSync(
      'apps/wechat-miniapp/src/package-profile/pages/account/index.tsx',
      'utf8',
    );
    expect(accountPage).toContain('Taro.shareFileMessage');
    expect(accountPage).toContain('fileSystem.unlinkSync(filePath)');
    expect(accountPage).not.toContain('Taro.setClipboardData');
  });

  it('replaces local review fixtures in every non-local Mini Program build', () => {
    const miniappConfig = readFileSync('apps/wechat-miniapp/config/index.ts', 'utf8');
    const releaseFixtures = readFileSync(
      'apps/wechat-miniapp/src/generated/release-local-review-fixtures.ts',
      'utf8',
    );
    expect(miniappConfig).toContain("miniappEnvironment !== 'LOCAL_REVIEW'");
    expect(miniappConfig).toContain('gate12-release-local-review-fixtures');
    expect(miniappConfig).toContain('release-local-review-fixtures.ts');
    expect(releaseFixtures).toContain('LOCAL_REVIEW_FIXTURES = []');
    expect(releaseFixtures).not.toContain('assets/gate-7');
  });

  it('closes the configured shared-resource boundary exactly once during hosting shutdown', async () => {
    const close = vi.fn(async () => undefined);
    const store: RateLimitStore = {
      kind: 'test',
      shared: true,
      consume: () => true,
      ping: () => undefined,
      reset: () => undefined,
      close,
    };
    const runtime = createServerRuntime(localConfig(), () => FIXED_NOW, {
      rateLimitStore: store,
    });
    installServerRuntimeForTests(runtime);

    await closeServerRuntimeForTests();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('uses local Gate 7 review art only outside production and falls back when unapproved', () => {
    try {
      vi.stubEnv('NODE_ENV', 'test');
      expect(productionSafeCharacterAsset('/assets/gate-7/character.webp')).toBe(
        '/assets/gate-7/character.webp',
      );
      vi.stubEnv('NODE_ENV', 'production');
      expect(productionSafeCharacterAsset('/assets/gate-7/character.webp')).toBeNull();
      expect(productionSafeCharacterAsset('/assets/gate-1b/world.png')).toBe(
        '/assets/gate-1b/world.png',
      );
      const world = runtimeWorldFromCatalog({
        publicationId: 'gate12-production-world',
        publicationVersion: 1,
        availability: 'available',
        questionCount: 18,
        world: {
          id: 'gate12-production-world',
          slug: 'three-kingdoms',
          name: '三国秘境',
          shortDescription: '世界说明',
          longDescription: '世界完整说明',
          themeKey: 'echo-threshold',
          coverAsset: '/assets/gate-7/zhuge-liang.webp',
          heroAsset: '/assets/gate-7/zhuge-liang.webp',
        },
        test: {
          id: 'gate12-production-test',
          worldId: 'gate12-production-world',
          slug: 'three-kingdoms-rebuild',
          name: '乱世之中，你怎样成事？',
          subtitle: '',
          description: '测试说明',
          estimatedMinutes: 8,
          coverAsset: '/assets/gate-7/zhuge-liang.webp',
          heroAsset: '/assets/gate-7/zhuge-liang.webp',
          locale: 'zh-CN',
        },
      });
      expect(world.image).toBe('/assets/gate-1b/world-three-kingdoms-threshold.png');
      expect(world.image).not.toContain('/assets/gate-7/');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

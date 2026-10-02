import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ServerEnvironmentValues } from '../apps/client/app/_server/config';
import { loadServerRuntimeConfig } from '../apps/client/app/_server/config';
import {
  createProductionLogger,
  redactProductionLogValue,
} from '../apps/client/app/_server/production-logging';
import {
  RealWeChatIdentityProvider,
  TestWeChatIdentityProvider,
  WeChatIdentityError,
} from '../apps/client/app/_server/wechat-identity';
import {
  createServerRuntime,
  installServerRuntimeForTests,
  resetServerRuntimeForTests,
  type ServerRuntime,
} from '../apps/client/app/_server/runtime';
import { GET as liveness } from '../apps/client/app/api/health/live/route';
import { GET as readiness } from '../apps/client/app/api/health/ready/route';
import { resolveMiniappAuthority } from '../apps/client/app/api/miniapp/_server';
import { POST as exchangeWeChatCode } from '../apps/client/app/api/miniapp/identity/wechat/exchange/route';
import { resolveMiniappAssetUrl } from '../apps/wechat-miniapp/src/services/api/http-contract';
import { FORMAL_THREE_KINGDOMS_CONTENT } from '../packages/application/src/three-kingdoms';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ORIGIN = 'http://localhost:3000';
const FIXED_NOW = '2026-09-09T08:00:00.000Z';

const productionBase: ServerEnvironmentValues = {
  NODE_ENV: 'production',
  ANSWER_MYSTERY_ENV: 'PRODUCTION_FUTURE',
  ANSWER_MYSTERY_APP_ORIGIN: 'https://www.example.cn',
  ANSWER_MYSTERY_API_ORIGIN: 'https://api.example.cn',
  ANSWER_MYSTERY_ASSET_BASE_URL: 'https://assets.example.cn',
  ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'postgres',
  DATABASE_URL: 'postgresql://service:placeholder@db.example.cn/answer_mystery',
  GUEST_SESSION_HMAC_KEYS: `prod-v1:${'g'.repeat(32)}`,
  GUEST_SESSION_HMAC_CURRENT_VERSION: 'prod-v1',
  ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY: 'r'.repeat(32),
  ANSWER_MYSTERY_TRUST_PROXY: '1',
  LOG_LEVEL: 'info',
};

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function exchangeRequest(body: unknown, guestToken?: string, authorization?: string) {
  return new NextRequest(`${ORIGIN}/api/miniapp/identity/wechat/exchange`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-answer-mystery-miniapp': 'wechat-miniapp-v1',
      'x-answer-mystery-client-subject': 'gate10-wechat-exchange-client',
      ...(authorization
        ? { authorization }
        : guestToken
          ? { authorization: `Guest ${guestToken}` }
          : {}),
    },
    body: JSON.stringify(body),
  });
}

async function createTwoGuestResults(runtime: ServerRuntime, rawGuestToken: string) {
  const guest = await runtime.guestSessions.resolve(rawGuestToken);
  const principal = {
    kind: 'anonymous' as const,
    anonymousIdentityId: guest.anonymousIdentity.id,
  };
  const attemptIds: string[] = [];
  for (let retake = 0; retake < 2; retake += 1) {
    const attempt = await runtime.attempts.startAttempt({ principal });
    attemptIds.push(attempt.id);
    for (const [index, question] of FORMAL_THREE_KINGDOMS_CONTENT.test.questions.entries()) {
      const option = question.options[(index + retake) % question.options.length]!;
      await runtime.attempts.saveAnswer({
        principal,
        attemptId: attempt.id,
        questionId: question.questionId,
        optionId: option.optionId,
      });
    }
    await runtime.attempts.completeAttempt({ principal, attemptId: attempt.id });
  }
  const snapshots = await runtime.repositories.resultSnapshots.findByAttemptIds(attemptIds);
  return {
    anonymousIdentityId: guest.anonymousIdentity.id,
    attemptIds,
    snapshotJson: JSON.stringify(snapshots),
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  resetServerRuntimeForTests();
});

describe('Gate 10 production environment and client boundaries', () => {
  it('accepts only future-production HTTPS origins and rejects insecure or ambiguous inputs', () => {
    expect(loadServerRuntimeConfig(productionBase).answerMysteryEnvironment).toBe(
      'PRODUCTION_FUTURE',
    );
    for (const rejectedOrigin of [
      'http://production.example.cn',
      'http://127.0.0.1:3000',
      'https://example.cn/path',
      'https://user:password@example.cn',
      'not a url',
    ]) {
      expect(() =>
        loadServerRuntimeConfig({
          ...productionBase,
          ANSWER_MYSTERY_API_ORIGIN: rejectedOrigin,
        }),
      ).toThrow();
    }
    expect(() =>
      loadServerRuntimeConfig({
        ...productionBase,
        ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'memory',
      }),
    ).toThrow(/memory|postgres/i);
    expect(() => loadServerRuntimeConfig({ ...productionBase, LOG_LEVEL: 'debug' })).toThrow(
      /debug/i,
    );
    expect(() =>
      loadServerRuntimeConfig({
        ...productionBase,
        WECHAT_LOGIN_ENABLED: 'true',
        WECHAT_APP_ID: 'wx0000000000000000',
        AUTH_SESSION_HMAC_KEYS: `auth-v1:${'a'.repeat(32)}`,
        AUTH_SESSION_HMAC_CURRENT_VERSION: 'auth-v1',
      }),
    ).toThrow(/APP_SECRET/i);
  });

  it('fails closed when a future environment omits its origins even under a test process', () => {
    expect(() =>
      loadServerRuntimeConfig({
        NODE_ENV: 'test',
        ANSWER_MYSTERY_ENV: 'STAGING_FUTURE',
        ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'memory',
        LOG_LEVEL: 'info',
      }),
    ).toThrow(/origin|required/i);
  });

  it('allows no current local-review image into the production manifest resolver', () => {
    const manifest = JSON.parse(
      readFileSync(`${ROOT}/apps/wechat-miniapp/config/production-assets.json`, 'utf8'),
    ) as unknown;
    expect(Array.isArray(manifest)).toBe(true);
    expect(manifest).toHaveLength(0);
    expect(
      (manifest as Array<Record<string, unknown>>).every(
        (entry) => entry.reviewStatus === 'approved' && entry.commercialUseApproved === true,
      ),
    ).toBe(true);
    expect(
      resolveMiniappAssetUrl(
        '/assets/gate-7/zhuge-liang.webp',
        'https://assets.example.cn',
        'PRODUCTION_FUTURE',
      ),
    ).toBeNull();
    expect(
      resolveMiniappAssetUrl(
        '/assets/gate-7/zhuge-liang.webp',
        'https://assets.example.cn',
        'STAGING_FUTURE',
      ),
    ).toBe('https://assets.example.cn/assets/gate-7/zhuge-liang.webp');
  });

  it('keeps server credentials and forbidden platform widgets out of Mini Program sources', () => {
    const files = [
      'apps/wechat-miniapp/src',
      'apps/wechat-miniapp/config',
      'apps/wechat-miniapp/project.config.json',
    ];
    const source = files
      .flatMap((entry) => {
        if (entry.endsWith('.json')) return [readFileSync(`${ROOT}/${entry}`, 'utf8')];
        const listing = readFileSync(
          `${ROOT}/scripts/gate-10/check-production-readiness.mjs`,
          'utf8',
        );
        return [listing.includes(entry) ? entry : ''];
      })
      .join('\n');
    const directFiles = [
      'apps/wechat-miniapp/src/services/api/http-client.ts',
      'apps/wechat-miniapp/src/services/identity/index.ts',
      'apps/wechat-miniapp/config/index.ts',
      'apps/wechat-miniapp/project.config.json',
    ]
      .map((entry) => readFileSync(`${ROOT}/${entry}`, 'utf8'))
      .join('\n');
    expect(source).not.toContain('touristappid');
    expect(directFiles).not.toMatch(/WECHAT_APP_SECRET|DATABASE_URL|session_key|vConsole|eruda/i);
    expect(directFiles).not.toMatch(/<web-view|\bWebView\b/i);
  });
});

describe('Gate 10 real WeChat provider parsing and redaction', () => {
  it('parses official identity fields but never returns session_key or the upstream body', async () => {
    let requestedUrl = '';
    const provider = new RealWeChatIdentityProvider({
      appId: 'wx0000000000000000',
      appSecret: 'server-only-test-secret-32-bytes',
      fetchImplementation: (async (input) => {
        requestedUrl = String(input);
        return response({
          openid: 'provider-subject-001',
          unionid: 'optional-union-001',
          session_key: 'must-not-leave-server',
        });
      }) as typeof fetch,
    });
    const identity = await provider.exchangeCode('valid-code-001');
    expect(identity).toEqual({ openId: 'provider-subject-001', unionId: 'optional-union-001' });
    expect(identity).not.toHaveProperty('session_key');
    expect(requestedUrl).toContain('https://api.weixin.qq.com/sns/jscode2session');
  });

  it('classifies malformed codes, provider errors, invalid JSON, and missing openid', async () => {
    const providerFor = (fetchImplementation: typeof fetch) =>
      new RealWeChatIdentityProvider({
        appId: 'wx0000000000000000',
        appSecret: 'server-only-test-secret-32-bytes',
        fetchImplementation,
      });
    await expect(
      providerFor((async () => response({})) as typeof fetch).exchangeCode('short'),
    ).rejects.toMatchObject({
      code: 'INVALID_CODE',
    });
    await expect(
      providerFor((async () => response({ errcode: 40029 })) as typeof fetch).exchangeCode(
        'valid-code-002',
      ),
    ).rejects.toMatchObject({ code: 'UPSTREAM_REJECTED' });
    await expect(
      providerFor((async () => new Response('{invalid')) as typeof fetch).exchangeCode(
        'valid-code-003',
      ),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await expect(
      providerFor((async () => response({ unionid: 'only-union' })) as typeof fetch).exchangeCode(
        'valid-code-004',
      ),
    ).rejects.toMatchObject({ code: 'MISSING_OPENID' });
  });

  it('times out the provider once without retrying a single-use code', async () => {
    let calls = 0;
    const provider = new RealWeChatIdentityProvider({
      appId: 'wx0000000000000000',
      appSecret: 'server-only-test-secret-32-bytes',
      timeoutMs: 100,
      fetchImplementation: ((_, init) => {
        calls += 1;
        return new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        });
      }) as typeof fetch,
    });
    await expect(provider.exchangeCode('valid-code-005')).rejects.toEqual(
      expect.objectContaining<Partial<WeChatIdentityError>>({
        code: 'EXCHANGE_TIMEOUT',
        retryable: true,
      }),
    );
    expect(calls).toBe(1);
  });

  it('bounds chunked responses and keeps the timeout active while reading the body', async () => {
    const oversized = new RealWeChatIdentityProvider({
      appId: 'wx0000000000000000',
      appSecret: 'server-only-test-secret-32-bytes',
      fetchImplementation: (async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(8 * 1024 + 1));
              controller.close();
            },
          }),
        )) as typeof fetch,
    });
    await expect(oversized.exchangeCode('valid-code-006')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });

    const stalled = new RealWeChatIdentityProvider({
      appId: 'wx0000000000000000',
      appSecret: 'server-only-test-secret-32-bytes',
      timeoutMs: 100,
      fetchImplementation: (async (_, init) =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
            },
          }),
        )) as typeof fetch,
    });
    await expect(stalled.exchangeCode('valid-code-007')).rejects.toMatchObject({
      code: 'EXCHANGE_TIMEOUT',
      retryable: true,
    });
  });

  it('redacts codes, credentials, tokens, answers, and full profiles from structured logs', () => {
    const lines: string[] = [];
    const logger = createProductionLogger('debug', (line) => lines.push(line));
    logger.record('info', 'safe_event', {
      correlationId: 'request-0001',
      code: 'temporary-wx-code',
      authorization: 'WeChat opaque-token',
      databaseUrl: 'postgresql://secret',
      nested: { session_key: 'session-secret', answers: ['private-answer'] },
      fullProfile: { label: 'private-profile' },
    });
    const serialized = lines.join('\n');
    expect(serialized).toContain('request-0001');
    expect(serialized).not.toMatch(
      /temporary-wx-code|opaque-token|postgresql:\/\/secret|session-secret|private-answer|private-profile/,
    );
    expect(redactProductionLogValue({ appSecret: 'never-log' })).toEqual({
      appSecret: '[REDACTED]',
    });
  });
});

describe.sequential('Gate 10 guest to WeChat continuity', () => {
  it('claims two immutable guest results once and accepts an idempotent retry', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const reconciliations: Array<{ userId: string; reason: string }> = [];
    const growth = {
      lifecycle: {
        reconcileUser: async (userId: string, reason: string) => {
          reconciliations.push({ userId, reason });
        },
      },
    } as unknown as NonNullable<ServerRuntime['growth']>;
    const runtime = createServerRuntime(
      loadServerRuntimeConfig({
        NODE_ENV: 'test',
        ANSWER_MYSTERY_ENV: 'WECHAT_DEV',
        ANSWER_MYSTERY_APP_ORIGIN: ORIGIN,
        ANSWER_MYSTERY_API_ORIGIN: ORIGIN,
        ANSWER_MYSTERY_ASSET_BASE_URL: ORIGIN,
        ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'memory',
        LOG_LEVEL: 'error',
      }),
      () => FIXED_NOW,
      {
        growth,
        wechatIdentityProvider: new TestWeChatIdentityProvider(async () => ({
          openId: 'test-openid-one',
          unionId: null,
        })),
      },
    );
    const guest = await runtime.guestSessions.issue();
    const before = await createTwoGuestResults(runtime, guest.rawToken);
    installServerRuntimeForTests(runtime);

    const first = await exchangeWeChatCode(
      exchangeRequest(
        { code: 'controlled-code-001', idempotencyKey: 'wechat-claim-idempotency-001' },
        guest.rawToken,
      ),
    );
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as Record<string, unknown>;
    expect(firstBody).toMatchObject({
      state: 'AUTHENTICATED',
      claimOutcome: 'claimed',
      claimedAttemptCount: 2,
    });
    expect(firstBody).not.toHaveProperty('openid');
    expect(firstBody).not.toHaveProperty('session_key');
    expect(firstBody).not.toHaveProperty('appSecret');
    expect(firstBody.sessionToken).toMatch(/^[A-Za-z0-9_-]{43,128}$/);

    const authority = await resolveMiniappAuthority(
      exchangeRequest({}, undefined, `WeChat ${String(firstBody.sessionToken)}`),
    );
    expect(authority.principal.kind).toBe('user');
    const userId = authority.owner.id;
    const owned = await runtime.repositories.testAttempts.findByUserOwner(userId);
    expect(owned.map((attempt) => attempt.id).sort()).toEqual([...before.attemptIds].sort());
    expect(owned.every((attempt) => attempt.ownershipClaimId !== null)).toBe(true);
    expect(
      await runtime.repositories.resultSnapshots.findByAttemptIds(before.attemptIds),
    ).toHaveLength(2);
    expect(
      JSON.stringify(
        await runtime.repositories.resultSnapshots.findByAttemptIds(before.attemptIds),
      ),
    ).toBe(before.snapshotJson);

    const retry = await exchangeWeChatCode(
      exchangeRequest(
        { code: 'controlled-code-002', idempotencyKey: 'wechat-claim-idempotency-001' },
        guest.rawToken,
      ),
    );
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({
      state: 'AUTHENTICATED',
      claimOutcome: 'already_claimed',
      claimedAttemptCount: 2,
    });
    const returning = await runtime.wechatIdentity.authenticate('controlled-code-returning');
    expect(returning.principal.userId).toBe(userId);
    const returningAuthority = await resolveMiniappAuthority(
      exchangeRequest({}, undefined, `WeChat ${returning.rawSessionToken}`),
    );
    expect(returningAuthority.owner.id).toBe(userId);
    expect(
      (await runtime.repositories.testAttempts.findByUserOwner(returningAuthority.owner.id))
        .map((attempt) => attempt.id)
        .sort(),
    ).toEqual([...before.attemptIds].sort());
    expect(reconciliations).toEqual([
      { userId, reason: 'CLAIM_RECONCILIATION' },
      { userId, reason: 'CLAIM_RECONCILIATION' },
    ]);
  });

  it('rejects malformed, oversized, secret-bearing, and unauthenticated exchanges', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const runtime = createServerRuntime(undefined, () => FIXED_NOW, {
      wechatIdentityProvider: new TestWeChatIdentityProvider(async () => ({
        openId: 'test-openid-two',
        unionId: null,
      })),
    });
    installServerRuntimeForTests(runtime);
    const guest = await runtime.guestSessions.issue();

    const malformed = await exchangeWeChatCode(
      exchangeRequest({ code: '', idempotencyKey: 'wechat-claim-idempotency-002' }, guest.rawToken),
    );
    expect(malformed.status).toBe(400);
    const secretBearing = await exchangeWeChatCode(
      exchangeRequest(
        {
          code: 'controlled-code-003',
          idempotencyKey: 'wechat-claim-idempotency-002',
          appSecret: 'forbidden',
        },
        guest.rawToken,
      ),
    );
    expect(secretBearing.status).toBe(400);
    expect(await secretBearing.json()).toEqual({ error: 'unexpected_body_field' });
    const oversized = await exchangeWeChatCode(
      exchangeRequest(
        { code: 'x'.repeat(2_000), idempotencyKey: 'wechat-claim-idempotency-002' },
        guest.rawToken,
      ),
    );
    expect(oversized.status).toBe(413);
    const noGuest = await exchangeWeChatCode(
      exchangeRequest({
        code: 'controlled-code-004',
        idempotencyKey: 'wechat-claim-idempotency-002',
      }),
    );
    expect(noGuest.status).toBe(401);
  });

  it('exposes separate, no-secret liveness and readiness surfaces', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    installServerRuntimeForTests(createServerRuntime());
    const live = liveness();
    const ready = await readiness();
    expect(await live.json()).toEqual({ status: 'live', service: 'answer-mystery-client' });
    expect(ready.status).toBe(200);
    const body = JSON.stringify(await ready.json());
    expect(body).toContain('ready');
    expect(body).not.toMatch(/password|secret|databaseUrl|postgresql:\/\//i);
  });
});

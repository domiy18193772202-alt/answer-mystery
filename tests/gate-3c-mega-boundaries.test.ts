import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadServerRuntimeConfig,
  type ServerEnvironmentValues,
} from '../apps/client/app/_server/config';
import {
  HttpBoundaryError,
  parseExactJsonObject,
  requestRateSubject,
  requireSameOriginJsonMutation,
} from '../apps/client/app/_server/http';
import { resetServerRuntimeForTests } from '../apps/client/app/_server/runtime';
import { PUT as saveAnswer } from '../apps/client/app/api/attempt/answer/route';
import { POST as completeAttempt } from '../apps/client/app/api/attempt/complete/route';
import { POST as startAttempt } from '../apps/client/app/api/attempt/start/route';
import { POST as claimGuestHistory } from '../apps/client/app/api/claim/route';
import { POST as ensureGuestSession } from '../apps/client/app/api/guest/session/route';
import { GET as getCollection } from '../apps/client/app/api/me/collection/route';
import { GET as getHistory } from '../apps/client/app/api/me/attempts/route';
import { POST as registerMockAuth } from '../apps/client/app/api/mock-auth/register/route';
import { createMockAuthAdapter, createOpaqueTokenCodec } from '../packages/auth/src';
import {
  createAnonymousAttemptService,
  createAnonymousRetentionService,
  createCollectingSecurityEventSink,
  createGuestSessionService,
  createInMemoryApplicationRateLimiter,
  createUserArchiveService,
  FORMAL_THREE_KINGDOMS_CONTENT,
  type AnonymousRetentionPolicy,
} from '../packages/application/src';
import { createInMemoryCloudIdentityRepositories } from '../packages/database/src';
import { GATE_3A_GOLDEN_PROFILES } from './gate-3a-three-kingdoms-helpers';

const ORIGIN = 'http://localhost:3000';
const CREATED_AT = '2026-08-23T04:00:00.000Z';
const EXPIRES_AT = '2026-09-23T04:00:00.000Z';
const KEY_A = 'boundary-only-key-a-with-at-least-thirty-two-bytes';
const KEY_B = 'boundary-only-key-b-with-at-least-thirty-two-bytes';
const RATE_LIMIT_KEY = 'boundary-rate-limit-key-with-at-least-thirty-two-bytes';

function productionValues(overrides: ServerEnvironmentValues = {}): ServerEnvironmentValues {
  return {
    NODE_ENV: 'production',
    ANSWER_MYSTERY_ENV: 'PRODUCTION_FUTURE',
    ANSWER_MYSTERY_APP_ORIGIN: 'https://answer-mystery.example',
    ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'postgres',
    DATABASE_URL: 'postgresql://local-example:local-example@localhost:5432/answer_mystery',
    GUEST_SESSION_HMAC_KEYS: `v2:${KEY_B},v1:${KEY_A}`,
    GUEST_SESSION_HMAC_CURRENT_VERSION: 'v2',
    ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY: RATE_LIMIT_KEY,
    ANSWER_MYSTERY_TRUST_PROXY: '1',
    ...overrides,
  };
}

function mutationRequest(
  path: string,
  body: string,
  cookie?: string,
  headers: Record<string, string> = {},
) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method: path.endsWith('/answer') ? 'PUT' : 'POST',
    headers: {
      origin: ORIGIN,
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
      'x-answer-mystery-client-subject': 'boundary-client-default',
      ...headers,
    },
    body,
  });
}

function getRequest(path: string, cookie?: string) {
  return new NextRequest(`${ORIGIN}${path}`, {
    headers: cookie ? { cookie } : undefined,
  });
}

function cookiePair(response: Response, name: string): string {
  const header = response.headers.get('set-cookie') ?? '';
  const match = new RegExp(`(?:^|,\\s*)${name}=([^;]*)`).exec(header);
  if (!match?.[1]) throw new Error(`Cookie ${name} was not issued`);
  return `${name}=${match[1]}`;
}

interface ApiBody {
  readonly attempt: {
    readonly attemptId: string;
    readonly saved: boolean;
    readonly claimedFromGuest: boolean;
  };
  readonly total: number;
  readonly entries: readonly { readonly acquiredCount: number }[];
  readonly [key: string]: unknown;
}

async function json(response: Response): Promise<ApiBody> {
  return (await response.json()) as ApiBody;
}

async function saveProfile(cookie: string, attemptId: string, profileIndex = 0) {
  const profile = GATE_3A_GOLDEN_PROFILES[profileIndex];
  for (const [index, optionId] of profile.optionIds.entries()) {
    const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[index];
    const response = await saveAnswer(
      mutationRequest(
        '/api/attempt/answer',
        JSON.stringify({ attemptId, questionId: question.questionId, optionId }),
        cookie,
      ),
    );
    expect(response.status).toBe(200);
  }
  const completed = await completeAttempt(
    mutationRequest('/api/attempt/complete', JSON.stringify({ attemptId }), cookie),
  );
  expect(completed.status).toBe(200);
  return completed;
}

async function claimedJourney() {
  const guestResponse = await ensureGuestSession(mutationRequest('/api/guest/session', '{}'));
  const guestCookie = cookiePair(guestResponse, 'answer_mystery_guest');
  const startedResponse = await startAttempt(
    mutationRequest('/api/attempt/start', '{}', guestCookie),
  );
  const started = await json(startedResponse);
  const attemptId = String(started.attempt.attemptId);
  await saveProfile(guestCookie, attemptId);
  const registration = await registerMockAuth(mutationRequest('/api/mock-auth/register', '{}'));
  const authCookie = cookiePair(registration, 'answer_mystery_mock_auth');
  const claimed = await claimGuestHistory(
    mutationRequest(
      '/api/claim',
      JSON.stringify({ idempotencyKey: 'boundary-claim-key-0001' }),
      `${guestCookie}; ${authCookie}`,
    ),
  );
  expect(claimed.status).toBe(200);
  return { authCookie, attemptId };
}

describe('Gate 3C MEGA production configuration fail-closed matrix', () => {
  it('loads an explicit PostgreSQL production configuration with two Guest digest keys', () => {
    const config = loadServerRuntimeConfig(productionValues());
    expect(config).toMatchObject({
      environment: 'production',
      persistenceProvider: 'postgres',
      guestTokenCurrentVersion: 'v2',
      mockAuthTokenKey: null,
      trustedProxy: true,
    });
    expect(config.guestTokenKeys.map((key) => key.version)).toEqual(['v2', 'v1']);
  });

  it.each([
    [
      'unsupported persistence',
      { ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'sqlite' },
      /memory or postgres/i,
    ],
    [
      'memory in production',
      { ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'memory' },
      /must use postgres/i,
    ],
    ['missing database URL', { DATABASE_URL: undefined }, /DATABASE_URL is required/i],
    [
      'duplicate key versions',
      {
        GUEST_SESSION_HMAC_KEYS: `v1:${KEY_A},v1:${KEY_B}`,
        GUEST_SESSION_HMAC_CURRENT_VERSION: 'v1',
      },
      /unique/i,
    ],
    ['unknown current key', { GUEST_SESSION_HMAC_CURRENT_VERSION: 'v9' }, /not present/i],
    [
      'short Guest key',
      { GUEST_SESSION_HMAC_KEYS: 'v1:short', GUEST_SESSION_HMAC_CURRENT_VERSION: 'v1' },
      /256 bits/i,
    ],
    ['pathful origin', { ANSWER_MYSTERY_APP_ORIGIN: 'https://example.com/path' }, /without path/i],
    [
      'credentialed origin',
      { ANSWER_MYSTERY_APP_ORIGIN: 'https://u:p@example.com' },
      /without path or credentials/i,
    ],
    ['Mock Auth provider', { AUTH_PROVIDER: 'mock' }, /Mock Auth is unavailable/i],
    [
      'missing production rate-limit HMAC key',
      { ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY: undefined },
      /rate-limit HMAC key.*production/i,
    ],
    [
      'missing production trusted proxy boundary',
      { ANSWER_MYSTERY_TRUST_PROXY: undefined },
      /trusted proxy.*production/i,
    ],
    ['invalid trusted proxy switch', { ANSWER_MYSTERY_TRUST_PROXY: 'yes' }, /TRUST_PROXY.*0 or 1/i],
  ] as const)('rejects %s', (_label, overrides, expected) => {
    expect(() => loadServerRuntimeConfig(productionValues(overrides))).toThrow(expected);
  });

  it('rejects a short development Mock Auth session secret', () => {
    expect(() =>
      loadServerRuntimeConfig({
        NODE_ENV: 'development',
        MOCK_AUTH_SESSION_SECRET: 'short',
      }),
    ).toThrow(/MOCK_AUTH_SESSION_SECRET.*256 bits/i);
  });
});

describe('Gate 3C MEGA HTTP boundary matrix', () => {
  it.each([
    ['application/json', true],
    ['application/json; charset=utf-8', true],
    ['application/json; charset="utf-8"', true],
    ['application/json-patch+json', false],
    ['application/jsonfoo', false],
    ['text/plain', false],
  ])('handles Content-Type %s with allow=%s', (contentType, allowed) => {
    const request = mutationRequest('/api/example', '{}', undefined, {
      'content-type': contentType,
    });
    if (allowed) {
      expect(() =>
        requireSameOriginJsonMutation(request, {
          applicationOrigin: ORIGIN,
          trustedProxy: false,
        }),
      ).not.toThrow();
    } else {
      expect(() =>
        requireSameOriginJsonMutation(request, {
          applicationOrigin: ORIGIN,
          trustedProxy: false,
        }),
      ).toThrowError(expect.objectContaining({ status: 415, code: 'json_required' }));
    }
  });

  it.each([
    ['missing', undefined],
    ['null', 'null'],
    ['foreign', 'https://foreign.example'],
    ['wrong port', 'http://localhost:3001'],
    ['wrong protocol', 'https://localhost:3000'],
  ])('rejects %s Origin', (_label, origin) => {
    const request = new NextRequest(`${ORIGIN}/api/example`, {
      method: 'POST',
      headers: {
        ...(origin ? { origin } : {}),
        'content-type': 'application/json',
      },
      body: '{}',
    });
    expect(() =>
      requireSameOriginJsonMutation(request, {
        applicationOrigin: ORIGIN,
        trustedProxy: false,
      }),
    ).toThrowError(expect.objectContaining({ status: 403 }));
  });

  it('rejects attacker-controlled Host and forwarded Host headers', () => {
    const request = mutationRequest('/api/example', '{}', undefined, {
      host: 'attacker.example',
      'x-forwarded-host': 'attacker.example',
      'x-forwarded-proto': 'https',
    });
    expect(() =>
      requireSameOriginJsonMutation(request, {
        applicationOrigin: ORIGIN,
        trustedProxy: false,
      }),
    ).toThrowError(expect.objectContaining({ status: 400, code: 'host_rejected' }));
  });

  it('rejects declared and actual JSON bodies above the 4 KiB boundary', async () => {
    const declared = mutationRequest('/api/example', '{}', undefined, {
      'content-length': '5000',
    });
    await expect(parseExactJsonObject(declared, [])).rejects.toMatchObject({
      status: 413,
      code: 'request_too_large',
    });
    const actual = mutationRequest('/api/example', JSON.stringify({ value: 'x'.repeat(5000) }));
    await expect(parseExactJsonObject(actual, ['value'])).rejects.toMatchObject({
      status: 413,
      code: 'request_too_large',
    });
  });

  it('rejects unknown sensitive fields instead of silently ignoring them', async () => {
    const sensitiveKeys = [
      'userId',
      'anonymousIdentityId',
      'owner',
      'finalCharacterId',
      'matchScore',
      'result',
      'snapshot',
      'guestToken',
    ];
    for (const key of sensitiveKeys) {
      await expect(
        parseExactJsonObject(
          mutationRequest('/api/example', JSON.stringify({ [key]: 'attacker-controlled' })),
          [],
        ),
      ).rejects.toMatchObject({ status: 400, code: 'unexpected_body_field' });
    }
  });

  it('reports invalid Content-Length independently of JSON parsing', async () => {
    const request = mutationRequest('/api/example', '{}', undefined, {
      'content-length': '-1',
    });
    await expect(parseExactJsonObject(request, [])).rejects.toBeInstanceOf(HttpBoundaryError);
  });

  it('isolates non-production clients with privacy-safe derived rate subjects', () => {
    const config = loadServerRuntimeConfig(
      {
        NODE_ENV: 'test',
        ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY: RATE_LIMIT_KEY,
      },
      () => Buffer.alloc(32, 7),
    );
    const clientA = mutationRequest('/api/guest/session', '{}', undefined, {
      'x-answer-mystery-client-subject': 'isolated-client-a',
    });
    const clientB = mutationRequest('/api/guest/session', '{}', undefined, {
      'x-answer-mystery-client-subject': 'isolated-client-b',
    });
    const subjectA = requestRateSubject(clientA, config);
    const subjectB = requestRateSubject(clientB, config);
    expect(subjectA).not.toBe(subjectB);
    expect(subjectA).not.toContain('isolated-client-a');
    expect(subjectB).not.toContain('isolated-client-b');

    const limiter = createInMemoryApplicationRateLimiter({
      limits: { guest_session_issuance: 1, answer_mutation: 1, claim_attempt: 1 },
    });
    limiter.consume('guest_session_issuance', subjectA);
    expect(() => limiter.consume('guest_session_issuance', subjectA)).toThrow();
    expect(() => limiter.consume('guest_session_issuance', subjectB)).not.toThrow();
  });

  it('uses only an explicit trusted-proxy client IP boundary in production', () => {
    const config = loadServerRuntimeConfig(productionValues());
    const forwardedOnly = mutationRequest('/api/guest/session', '{}', undefined, {
      'x-forwarded-for': '203.0.113.7',
      'x-answer-mystery-client-subject': 'attacker-controlled',
    });
    expect(() => requestRateSubject(forwardedOnly, config)).toThrowError(
      expect.objectContaining({ status: 503, code: 'rate_limit_subject_unavailable' }),
    );

    const trusted = mutationRequest('/api/guest/session', '{}', undefined, {
      'x-real-ip': '203.0.113.8',
      'x-forwarded-for': '198.51.100.2',
    });
    const subject = requestRateSubject(trusted, config);
    expect(subject).not.toContain('203.0.113.8');
    expect(subject).not.toContain('198.51.100.2');
  });
});

describe('Gate 3C MEGA durable Auth/attempt/archive boundaries in memory parity adapter', () => {
  function harness() {
    const repositories = createInMemoryCloudIdentityRepositories();
    let currentTime = CREATED_AT;
    let id = 0;
    const nextId = (kind: string) => `${kind}-${++id}`;
    const tokenCodec = createOpaqueTokenCodec({
      keys: [{ version: 'v1', secret: KEY_A }],
      activeKeyVersion: 'v1',
    });
    const guests = createGuestSessionService({
      unitOfWork: repositories.unitOfWork,
      tokenCodec,
      now: () => currentTime,
      anonymousIdentityExpiresAt: () => EXPIRES_AT,
      credentialExpiresAt: () => EXPIRES_AT,
      nextId,
    });
    const attempts = createAnonymousAttemptService({
      unitOfWork: repositories.unitOfWork,
      now: () => currentTime,
      anonymousIdentityExpiresAt: () => EXPIRES_AT,
      nextId,
    });
    const auth = createMockAuthAdapter({
      environment: 'test',
      unitOfWork: repositories.unitOfWork,
      tokenCodec,
      now: () => currentTime,
      sessionExpiresAt: () => EXPIRES_AT,
      nextId,
    });
    return {
      archive: createUserArchiveService(repositories.unitOfWork),
      attempts,
      auth,
      guests,
      repositories,
      setTime(value: string) {
        currentTime = value;
      },
    };
  }

  it('resolves a durable Mock Auth session from a fresh adapter and revokes it on logout', async () => {
    const first = harness();
    const registration = await first.auth.register({ providerSubject: 'durable-subject' });
    const fresh = createMockAuthAdapter({
      environment: 'test',
      unitOfWork: first.repositories.unitOfWork,
      tokenCodec: createOpaqueTokenCodec({
        keys: [{ version: 'v1', secret: KEY_A }],
        activeKeyVersion: 'v1',
      }),
      now: () => CREATED_AT,
      sessionExpiresAt: () => EXPIRES_AT,
      nextId: (kind) => `${kind}-fresh`,
    });
    await expect(fresh.resolve(registration.rawSessionToken)).resolves.toEqual(
      registration.principal,
    );
    await fresh.revoke(registration.rawSessionToken);
    await expect(fresh.resolve(registration.rawSessionToken)).resolves.toBeNull();
  });

  it('reuses an authenticated active attempt and requires an explicit retake only after completion', async () => {
    const state = harness();
    const registration = await state.auth.register();
    const principal = { kind: 'user' as const, userId: registration.principal.userId };
    const first = await state.attempts.startOrResumeAttempt({ principal });
    await expect(state.attempts.startOrResumeAttempt({ principal })).resolves.toMatchObject({
      id: first.id,
    });
    await expect(state.attempts.startAttempt({ principal })).rejects.toMatchObject({
      code: 'ATTEMPT_NOT_IN_PROGRESS',
    });
  });

  it('requires authentication for both history and collection projections', async () => {
    const state = harness();
    await expect(state.archive.getHistory(null)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    await expect(state.archive.getCollection(null)).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
  });

  it('retention dry-run stays non-mutating and preserves fresh active data', async () => {
    const state = harness();
    const guest = await state.guests.issue();
    const attempt = await state.attempts.startOrResumeAttempt({
      principal: { kind: 'anonymous', anonymousIdentityId: guest.anonymousIdentity.id },
    });
    const policy: AnonymousRetentionPolicy = {
      label: 'test',
      guestCredentialLifetimeMs: 86_400_000,
      unclaimedIdentityLifetimeMs: 86_400_000,
      inProgressAttemptLifetimeMs: 86_400_000,
      completedGuestAttemptLifetimeMs: 86_400_000,
      credentialTombstoneLifetimeMs: 86_400_000,
    };
    const retention = createAnonymousRetentionService({
      unitOfWork: state.repositories.unitOfWork,
      policy,
      now: () => CREATED_AT,
    });
    await expect(retention.cleanupExpiredAnonymousData({ dryRun: true })).resolves.toMatchObject({
      staleDraftAttemptsToDelete: 0,
      credentialsToRevoke: 0,
    });
    await expect(state.repositories.testAttempts.findById(attempt.id)).resolves.toBeDefined();
  });

  it('emits an invalid-credential event without storing the raw bearer token', async () => {
    const repositories = createInMemoryCloudIdentityRepositories();
    const events = createCollectingSecurityEventSink();
    const guests = createGuestSessionService({
      unitOfWork: repositories.unitOfWork,
      tokenCodec: createOpaqueTokenCodec({
        keys: [{ version: 'v1', secret: KEY_A }],
        activeKeyVersion: 'v1',
      }),
      now: () => CREATED_AT,
      anonymousIdentityExpiresAt: () => EXPIRES_AT,
      credentialExpiresAt: () => EXPIRES_AT,
      nextId: (kind) => kind,
      securityEvents: events,
    });
    const raw = 'attacker-controlled-token';
    await expect(guests.resolve(raw)).rejects.toMatchObject({ code: 'GUEST_TOKEN_MALFORMED' });
    expect(events.events).toEqual([
      {
        type: 'invalid_credential',
        credentialKind: 'guest',
        reason: 'GUEST_TOKEN_MALFORMED',
      },
    ]);
    expect(JSON.stringify(events.events)).not.toContain(raw);
  });

  it('emits a rate-limit event containing only the operation class', () => {
    const events = createCollectingSecurityEventSink();
    const limiter = createInMemoryApplicationRateLimiter({
      limits: { guest_session_issuance: 1, answer_mutation: 1, claim_attempt: 1 },
      securityEvents: events,
    });
    limiter.consume('claim_attempt', 'private-subject');
    expect(() => limiter.consume('claim_attempt', 'private-subject')).toThrow();
    expect(events.events).toEqual([{ type: 'rate_limit', operation: 'claim_attempt' }]);
    expect(JSON.stringify(events.events)).not.toContain('private-subject');
  });
});

describe('Gate 3C MEGA authenticated archive API', () => {
  beforeEach(() => resetServerRuntimeForTests());

  it('returns 401 and private no-store semantics without an AuthPrincipal', async () => {
    const response = await getHistory(getRequest('/api/me/attempts'));
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('rejects userId and every other query override on private archive endpoints', async () => {
    const history = await getHistory(getRequest('/api/me/attempts?userId=attacker'));
    const collection = await getCollection(getRequest('/api/me/collection?userId=attacker'));
    expect(history.status).toBe(400);
    expect(collection.status).toBe(400);
  });

  it('returns the claimed canonical result through history and collection DTOs', async () => {
    const journey = await claimedJourney();
    const historyResponse = await getHistory(getRequest('/api/me/attempts', journey.authCookie));
    const collectionResponse = await getCollection(
      getRequest('/api/me/collection', journey.authCookie),
    );
    expect(await json(historyResponse)).toMatchObject({
      total: 1,
      exploredWorldCount: 1,
      attempts: [{ attemptId: journey.attemptId }],
    });
    expect(await json(collectionResponse)).toMatchObject({
      totalIdentities: 1,
      entries: [{ acquiredCount: 1 }],
    });
  });

  it('creates a distinct authenticated retake and aggregates the repeated identity count', async () => {
    const journey = await claimedJourney();
    const retakeResponse = await startAttempt(
      mutationRequest('/api/attempt/start', '{"retake":true}', journey.authCookie),
    );
    expect(retakeResponse.status).toBe(200);
    const retake = await json(retakeResponse);
    expect(retake.attempt.attemptId).not.toBe(journey.attemptId);
    expect(retake.attempt.saved).toBe(true);
    expect(retake.attempt.claimedFromGuest).toBe(false);
    await saveProfile(journey.authCookie, String(retake.attempt.attemptId));
    const history = await json(
      await getHistory(getRequest('/api/me/attempts', journey.authCookie)),
    );
    const collection = await json(
      await getCollection(getRequest('/api/me/collection', journey.authCookie)),
    );
    expect(history.total).toBe(2);
    expect(collection.entries.reduce((sum, entry) => sum + entry.acquiredCount, 0)).toBe(2);
  });
});

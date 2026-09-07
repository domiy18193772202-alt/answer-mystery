import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GET as profileGET } from '../../apps/client/app/api/me/profile/route';
import { GET as timelineGET } from '../../apps/client/app/api/me/timeline/route';
import { GET as historicalResultGET } from '../../apps/client/app/api/me/results/[attemptId]/route';
import { GET as resultEvolutionGET } from '../../apps/client/app/api/me/results/[attemptId]/evolution/route';
import { GET as identitiesGET } from '../../apps/client/app/api/me/identities/route';
import { GET as rewardsGET } from '../../apps/client/app/api/me/rewards/route';
import { GET as entitlementsGET } from '../../apps/client/app/api/me/entitlements/route';
import { GET as identityGET } from '../../apps/client/app/api/identity/status/route';
import { GET as worldAccessGET } from '../../apps/client/app/api/worlds/access/route';
import { GET as accessGET } from '../../apps/client/app/api/access/route';
import { POST as sharePOST } from '../../apps/client/app/api/share/route';
import { GET as publicShareGET } from '../../apps/client/app/api/share/[code]/route';
import { POST as shareOpenPOST } from '../../apps/client/app/api/share/[code]/open/route';
import { POST as analyticsPOST } from '../../apps/client/app/api/analytics/events/route';
import { POST as orderPOST } from '../../apps/client/app/api/commerce/orders/route';
import { GET as orderGET } from '../../apps/client/app/api/commerce/orders/[id]/route';
import { POST as payPOST } from '../../apps/client/app/api/commerce/orders/[id]/pay/route';
import { POST as redeemPOST } from '../../apps/client/app/api/commerce/redeem/route';
import { POST as callbackPOST } from '../../apps/client/app/api/payments/mock/callback/route';
import { POST as guestPOST } from '../../apps/client/app/api/guest/session/route';
import { POST as registerPOST } from '../../apps/client/app/api/mock-auth/register/route';
import { POST as claimPOST } from '../../apps/client/app/api/claim/route';
import { POST as startPOST } from '../../apps/client/app/api/attempt/start/route';
import { PUT as answerPUT } from '../../apps/client/app/api/attempt/answer/route';
import { POST as completePOST } from '../../apps/client/app/api/attempt/complete/route';
import {
  closeServerRuntimeForTests,
  getServerRuntime,
} from '../../apps/client/app/_server/runtime';
import { GUEST_SESSION_COOKIE, MOCK_AUTH_SESSION_COOKIE } from '../../apps/client/app/_server/http';
import { GrowthOperationsService } from '../../packages/application/src';
import {
  GATE6_TEST_SECRET,
  LOCAL_REPORT_PRODUCT,
  publishGate6Worlds,
} from '../fixtures/gate-6-harness';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';

const ORIGIN = 'http://localhost:3106';
const key = () => randomUUID();
const suite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
type RequestOptions = {
  cookie?: string;
  body?: unknown;
  origin?: string;
  contentType?: string;
  subject?: string;
  method?: string;
};
function request(path: string, options: RequestOptions = {}) {
  const headers: Record<string, string> = {
    'x-answer-mystery-client-subject': options.subject ?? key(),
  };
  if (options.cookie) headers.cookie = options.cookie;
  if (options.body !== undefined) {
    headers.origin = options.origin ?? ORIGIN;
    headers['content-type'] = options.contentType ?? 'application/json';
  }
  return new NextRequest(ORIGIN + path, {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}
function cookieFrom(response: Response, name: string) {
  const header = response.headers.getSetCookie().find((value) => value.startsWith(name + '='));
  if (!header) throw new Error('Protected cookie missing');
  expect(header).toMatch(/httponly/i);
  expect(header).toMatch(/samesite=lax/i);
  return header.split(';')[0]!;
}
async function authenticated() {
  const response = await registerPOST(request('/api/mock-auth/register', { body: {} }));
  expect(response.status).toBe(201);
  return cookieFrom(response, MOCK_AUTH_SESSION_COOKIE);
}
async function newGuest() {
  const response = await guestPOST(request('/api/guest/session', { body: {} }));
  expect(response.status).toBe(201);
  return cookieFrom(response, GUEST_SESSION_COOKIE);
}

suite.sequential('Gate 6 actual Next HTTP boundary security', () => {
  let db: Gate6Database;
  let content: Awaited<ReturnType<typeof publishGate6Worlds>>;
  beforeAll(async () => {
    db = await openGate6Database();
    content = await publishGate6Worlds(db.studio);
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('DATABASE_URL', db.url);
    vi.stubEnv('ANSWER_MYSTERY_PERSISTENCE_PROVIDER', 'postgres');
    vi.stubEnv('ANSWER_MYSTERY_APP_ORIGIN', ORIGIN);
    vi.stubEnv('AUTH_PROVIDER', 'mock');
    vi.stubEnv('GUEST_SESSION_HMAC_KEYS', `gate6-local:${GATE6_TEST_SECRET}`);
    vi.stubEnv('GUEST_SESSION_HMAC_CURRENT_VERSION', 'gate6-local');
    vi.stubEnv('MOCK_AUTH_SESSION_SECRET', GATE6_TEST_SECRET);
    await closeServerRuntimeForTests();
    const ops = new GrowthOperationsService(db.growth.unitOfWork);
    await ops.execute(content.actor, {
      action: 'saveProduct',
      value: LOCAL_REPORT_PRODUCT,
      expectedRevision: 0,
      reason: 'Isolated HTTP commerce fixture',
      confirmed: true,
    });
  }, 60000);
  afterAll(async () => {
    await closeServerRuntimeForTests();
    vi.unstubAllEnvs();
    await db?.close();
  });

  it('supports an empty guest without invented records, while money and rewards require an account', async () => {
    expect(await (await identityGET(request('/api/identity/status'))).json()).toMatchObject({
      state: 'EMPTY',
    });
    expect(await (await profileGET(request('/api/me/profile'))).json()).toEqual({
      profile: null,
      authenticated: false,
    });
    expect(await (await identitiesGET(request('/api/me/identities'))).json()).toMatchObject({
      entries: [],
      totalIdentities: 0,
    });
    const cookie = await newGuest();
    for (const route of [rewardsGET, entitlementsGET])
      expect((await route(request('/api/me/private', { cookie }))).status).toBe(401);
    const available = await worldAccessGET(request('/api/worlds/access'));
    expect(available.status).toBe(200);
    expect((await available.json()).entries).toHaveLength(6);
  });
  it('returns private no-store responses for real profile, collection, ledger and entitlements', async () => {
    const cookie = await authenticated();
    for (const [path, route] of [
      ['/api/me/profile', profileGET],
      ['/api/me/identities', identitiesGET],
      ['/api/me/rewards', rewardsGET],
      ['/api/me/entitlements', entitlementsGET],
    ] as const) {
      const response = await route(request(path, { cookie }));
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store, max-age=0');
      expect(response.headers.get('vary')).toBe('Cookie');
    }
  });
  it('completes and claims through the actual routes without losing or duplicating the canonical result', async () => {
    const guestCookie = await newGuest();
    const started = await startPOST(
      request('/api/attempt/start', { cookie: guestCookie, body: { testSlug: 'three-kingdoms' } }),
    );
    expect(started.status).toBe(200);
    const { attempt } = await started.json();
    const definition = (await content.published.find('three-kingdoms'))!;
    for (const question of definition.testVersion.snapshot.questions) {
      const response = await answerPUT(
        request('/api/attempt/answer', {
          method: 'PUT',
          cookie: guestCookie,
          body: {
            attemptId: attempt.attemptId,
            questionId: question.id,
            optionId: question.options[0]!.id,
          },
        }),
      );
      expect(response.status).toBe(200);
    }
    const complete = await completePOST(
      request('/api/attempt/complete', {
        cookie: guestCookie,
        body: { attemptId: attempt.attemptId },
      }),
    );
    expect(complete.status).toBe(200);
    const result = (await complete.json()).attempt.result;
    const userCookie = await authenticated();
    const body = { idempotencyKey: key() };
    const claimed = await claimPOST(
      request('/api/claim', { cookie: `${guestCookie}; ${userCookie}`, body }),
    );
    expect(claimed.status).toBe(200);
    const replay = await claimPOST(
      request('/api/claim', { cookie: `${guestCookie}; ${userCookie}`, body }),
    );
    expect(replay.status).toBe(200);
    const profile = await (
      await profileGET(request('/api/me/profile', { cookie: userCookie }))
    ).json();
    expect(profile.profile.completedTestCount).toBe(1);
    const snapshots = await db.cloud.unitOfWork.run((tx) =>
      tx.resultSnapshots.findByAttemptId(attempt.attemptId),
    );
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]?.resultContentSnapshot.displayName).toBe(result.displayName);
    expect((await profileGET(request('/api/me/profile', { cookie: guestCookie }))).status).toBe(
      401,
    );
    const stranger = await authenticated();
    expect(
      (await (await profileGET(request('/api/me/profile', { cookie: stranger }))).json()).profile
        .completedTestCount,
    ).toBe(0);
  });
  it('serves strict owner-isolated V2 profile, timeline, evolution, historical result and PROFILE share contracts', async () => {
    const cookie = await authenticated();
    const started = await startPOST(
      request('/api/attempt/start', {
        cookie,
        body: { testSlug: 'three-kingdoms' },
      }),
    );
    const { attempt } = await started.json();
    const definition = (await content.published.find('three-kingdoms'))!;
    for (const question of definition.testVersion.snapshot.questions)
      expect(
        (
          await answerPUT(
            request('/api/attempt/answer', {
              method: 'PUT',
              cookie,
              body: {
                attemptId: attempt.attemptId,
                questionId: question.id,
                optionId: question.options[0]!.id,
              },
            }),
          )
        ).status,
      ).toBe(200);
    expect(
      (
        await completePOST(
          request('/api/attempt/complete', {
            cookie,
            body: { attemptId: attempt.attemptId },
          }),
        )
      ).status,
    ).toBe(200);
    const profileResponse = await profileGET(request('/api/me/profile', { cookie }));
    expect(profileResponse.status).toBe(200);
    const profile = (await profileResponse.json()).profile;
    expect(profile).toMatchObject({
      profileVersion: 'STAGE_PROFILE_V2',
      checkpointReason: 'RESULT_COMPLETED',
      completedTestFamilyCount: 1,
      canonicalResultIds: expect.any(Array),
    });
    expect((await profileGET(request('/api/me/profile?profileId=forged', { cookie }))).status).toBe(
      400,
    );
    const timelineResponse = await timelineGET(request('/api/me/timeline?limit=2', { cookie }));
    expect(timelineResponse.status).toBe(200);
    const timeline = await timelineResponse.json();
    expect(timeline.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'TEST_COMPLETED',
          attemptId: attempt.attemptId,
          resultPath: `/my-mystery/results/${attempt.attemptId}`,
        }),
      ]),
    );
    const resultContext = { params: Promise.resolve({ attemptId: attempt.attemptId }) };
    const historical = await historicalResultGET(
      request(`/api/me/results/${attempt.attemptId}`, { cookie }),
      resultContext,
    );
    expect(historical.status).toBe(200);
    const historicalPayload = await historical.json();
    expect(historicalPayload).toMatchObject({
      attemptId: attempt.attemptId,
      testVersion: expect.any(String),
      result: { displayName: expect.any(String) },
    });
    expect(historicalPayload).not.toHaveProperty('answers');
    const evolution = await resultEvolutionGET(
      request(`/api/me/results/${attempt.attemptId}/evolution`, { cookie }),
      resultContext,
    );
    expect(evolution.status).toBe(200);
    expect(await evolution.json()).toMatchObject({
      attemptId: attempt.attemptId,
      checkpointProfileId: profile.profileId,
      checkpointReason: 'RESULT_COMPLETED',
      firstObservationForTestFamily: true,
      retake: null,
    });
    const shareResponse = await sharePOST(
      request('/api/share', {
        cookie,
        body: { kind: 'PROFILE', requestId: key() },
      }),
    );
    expect(shareResponse.status).toBe(201);
    const share = await shareResponse.json();
    const publicProfile = await publicShareGET(request(`/api/share/${share.code}`), {
      params: Promise.resolve({ code: share.code }),
    });
    expect(await publicProfile.json()).toMatchObject({
      schemaVersion: 2,
      kind: 'PROFILE',
      profileSummary: {
        completedTestFamilyCount: 1,
        exploredWorldCount: 1,
      },
    });
    const stranger = await authenticated();
    expect(
      (
        await historicalResultGET(
          request(`/api/me/results/${attempt.attemptId}`, { cookie: stranger }),
          resultContext,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await resultEvolutionGET(
          request(`/api/me/results/${attempt.attemptId}/evolution`, { cookie: stranger }),
          resultContext,
        )
      ).status,
    ).toBe(404);
    if (timeline.nextCursor) {
      const foreignCursor = await timelineGET(
        request(`/api/me/timeline?cursor=${timeline.nextCursor}`, { cookie: stranger }),
      );
      expect(foreignCursor.status).toBe(200);
      expect((await foreignCursor.json()).events).toEqual([]);
    }
  });
  it.each(['https://attacker.invalid', 'http://localhost:3106.attacker.invalid', 'null', ''])(
    'rejects mutation Origin %s before any side effect',
    async (origin) => {
      const cookie = await authenticated();
      const inputs = [
        ['/api/share', sharePOST, { kind: 'PRODUCT', requestId: key() }],
        ['/api/analytics/events', analyticsPOST, { name: 'landing_view', requestId: key() }],
        [
          '/api/commerce/orders',
          orderPOST,
          { productId: LOCAL_REPORT_PRODUCT.id, requestId: key() },
        ],
        [
          '/api/commerce/redeem',
          redeemPOST,
          { productId: LOCAL_REPORT_PRODUCT.id, requestId: key() },
        ],
      ] as const;
      for (const [path, route, body] of inputs)
        expect((await route(request(path, { cookie, body, origin }))).status).toBe(403);
    },
  );
  it.each(['text/plain', 'application/jsonx', 'application/json; charset=gbk'])(
    'rejects invalid JSON content type %s',
    async (contentType) => {
      const cookie = await authenticated();
      const response = await orderPOST(
        request('/api/commerce/orders', {
          cookie,
          body: { productId: LOCAL_REPORT_PRODUCT.id, requestId: key() },
          contentType,
        }),
      );
      expect(response.status).toBe(415);
    },
  );
  it('rejects owner, price, entitlement and provider-subject injection from route bodies', async () => {
    const cookie = await authenticated();
    for (const extra of [
      { price: 1 },
      { priceCents: 1 },
      { buyerId: 'victim' },
      { entitlement: { type: 'MEMBERSHIP' } },
    ])
      expect(
        (
          await orderPOST(
            request('/api/commerce/orders', {
              cookie,
              body: { productId: LOCAL_REPORT_PRODUCT.id, requestId: key(), ...extra },
            }),
          )
        ).status,
      ).toBe(400);
    expect(
      (
        await registerPOST(
          request('/api/mock-auth/register', { body: { providerSubject: 'victim' } }),
        )
      ).status,
    ).toBe(400);
    for (const extra of [{ answers: [1, 2] }, { token: 'synthetic-secret' }, { userId: 'victim' }])
      expect(
        (
          await analyticsPOST(
            request('/api/analytics/events', {
              cookie,
              body: { name: 'landing_view', requestId: key(), ...extra },
            }),
          )
        ).status,
      ).toBe(400);
    expect(
      (
        await analyticsPOST(
          request('/api/analytics/events', {
            cookie,
            body: { name: 'referral_qualified', requestId: key() },
          }),
        )
      ).status,
    ).toBe(400);
  });
  it('keeps public share response allowlisted and denies invalid or unrelated private identifiers', async () => {
    const cookie = await authenticated();
    const response = await sharePOST(
      request('/api/share', { cookie, body: { kind: 'PRODUCT', requestId: key() } }),
    );
    expect(response.status).toBe(201);
    const share = await response.json();
    const publicResponse = await publicShareGET(request(`/api/share/${share.code}`), {
      params: Promise.resolve({ code: share.code }),
    });
    expect(publicResponse.status).toBe(200);
    const payload = await publicResponse.json();
    expect(payload.brand).toBe('答案秘境');
    expect(Object.keys(payload)).not.toEqual(
      expect.arrayContaining(['ownerId', 'attemptId', 'sourceResultId']),
    );
    for (const code of ['a'.repeat(43), key(), '../../profile'])
      expect(
        (await publicShareGET(request('/api/share/invalid'), { params: Promise.resolve({ code }) }))
          .status,
      ).toBe(404);
    const guestCookie = await newGuest();
    expect(
      (
        await shareOpenPOST(
          request('/api/share/open', { cookie: guestCookie, body: { ownerId: 'forged' } }),
          { params: Promise.resolve({ code: share.code }) },
        )
      ).status,
    ).toBe(400);
  });
  it('uses owner-bound order reads, server-signed local payment and idempotent entitlement granting', async () => {
    const owner = await authenticated();
    const stranger = await authenticated();
    const created = await orderPOST(
      request('/api/commerce/orders', {
        cookie: owner,
        body: { productId: LOCAL_REPORT_PRODUCT.id, requestId: key() },
      }),
    );
    const order = await created.json();
    expect(created.status).toBe(201);
    const context = { params: Promise.resolve({ id: order.id }) };
    expect(
      (await orderGET(request('/api/commerce/orders/' + order.id, { cookie: stranger }), context))
        .status,
    ).toBe(404);
    expect(
      (
        await payPOST(
          request('/api/commerce/orders/' + order.id + '/pay', { cookie: stranger, body: {} }),
          context,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await payPOST(
          request('/api/commerce/orders/' + order.id + '/pay', {
            cookie: owner,
            body: { success: true },
          }),
          context,
        )
      ).status,
    ).toBe(400);
    for (let i = 0; i < 2; i++) {
      const paid = await payPOST(
        request('/api/commerce/orders/' + order.id + '/pay', { cookie: owner, body: {} }),
        context,
      );
      expect(paid.status).toBe(200);
      expect((await paid.json()).status).toBe('PAID');
    }
    const rights = await (
      await entitlementsGET(request('/api/me/entitlements', { cookie: owner }))
    ).json();
    expect(rights.entitlements).toHaveLength(1);
    expect(
      await (
        await accessGET(
          request('/api/access?type=REPORT_ACCESS&resource=gate6-report-slot', { cookie: owner }),
        )
      ).json(),
    ).toMatchObject({ allowed: true });
    expect(
      await (
        await accessGET(
          request('/api/access?type=REPORT_ACCESS&resource=gate6-report-slot', {
            cookie: stranger,
          }),
        )
      ).json(),
    ).toMatchObject({ allowed: false });
  });
  it('rejects fake callback success and insufficient energy without private data in errors', async () => {
    const cookie = await authenticated();
    const callback = await callbackPOST(
      request('/api/payments/mock/callback', { body: { success: true } }),
    );
    expect(callback.status).toBe(400);
    const redeem = await redeemPOST(
      request('/api/commerce/redeem', {
        cookie,
        body: { productId: LOCAL_REPORT_PRODUCT.id, requestId: key() },
      }),
    );
    expect(redeem.status).toBe(409);
    expect(await redeem.json()).toEqual({ error: 'insufficient_energy', retryable: false });
    expect(redeem.headers.get('cache-control')).toContain('no-store');
  });
  it('rate-limits repeated public share probes and requires exactly valid resource queries', async () => {
    const subject = key();
    let limited = false;
    for (let i = 0; i < 301; i++) {
      const response = await publicShareGET(request('/api/share/invalid', { subject }), {
        params: Promise.resolve({ code: 'invalid' }),
      });
      if (response.status === 429) {
        limited = true;
        expect(await response.json()).toMatchObject({ error: 'rate_limited' });
        break;
      }
      expect(response.status).toBe(404);
    }
    expect(limited).toBe(true);
    const cookie = await authenticated();
    expect(
      (await accessGET(request('/api/access?type=ADMIN&resource=all', { cookie }))).status,
    ).toBe(400);
  });
  it('preserves expired credential errors and follows the explicit guest-session recovery contract', async () => {
    const cookie = `${GUEST_SESSION_COOKIE}=invalid-local-test-token`;
    const status = await identityGET(request('/api/identity/status', { cookie }));
    expect(status.status).toBe(401);
    expect(await status.json()).toEqual({ error: 'guest_session_unavailable' });
    const expired = await guestPOST(request('/api/guest/session', { cookie, body: {} }));
    expect(expired.status).toBe(401);
    expect(
      expired.headers.getSetCookie().some((value) => /expires=Thu, 01 Jan 1970/i.test(value)),
    ).toBe(true);
    expect((await guestPOST(request('/api/guest/session', { body: {} }))).status).toBe(201);
    getServerRuntime().rateLimiter.reset();
  });
});

import { describe, expect, it } from 'vitest';
import { summarizeAnalytics } from '../packages/analytics/src';
import {
  aggregateStageProfile,
  entitlementActive,
  orderCanTransition,
} from '../packages/application/src';
import {
  GrowthApplicationError,
  ORDER_STATUSES,
  type AnalyticsEvent,
  type Entitlement,
  type ProfileObservation,
  type RewardRule,
} from '../packages/domain/src/growth';
import { GLOBAL_DIMENSION_IDS } from '../packages/personality-engine/src';
import { MockPaymentProvider } from '../packages/payments/src';
import { activeReferralRule } from '../packages/referrals/src';
import {
  clientAnalyticsSchema,
  orderCreateSchema,
  productValueSchema,
  publicShareSnapshotSchema,
} from '../packages/schemas/src';
import { routeErrorResponse } from '../apps/client/app/_server/route-support';
import { GATE6_TEST_SECRET, LOCAL_REPORT_PRODUCT } from './fixtures/gate-6-harness';

const owner = { kind: 'user' as const, id: 'profile-owner' };
const now = '2026-08-28T08:00:00.000Z';
function observation(index: number, value = 40, worldId = 'world-a'): ProfileObservation {
  const at = `2026-08-${String(index + 1).padStart(2, '0')}T08:00:00.000Z`;
  return {
    attempt: {
      id: `attempt-${index}`,
      userId: owner.id,
      anonymousIdentityId: null,
      originAnonymousIdentityId: null,
      ownershipClaimId: null,
      worldId,
      testId: `test-${worldId}`,
      testVersion: 'test-v1',
      modelVersion: 'model-v1',
      resultTemplateVersion: 'result-v1',
      status: 'completed',
      locale: 'zh-CN',
      startedAt: at,
      completedAt: at,
    },
    snapshot: {
      schemaVersion: 1,
      id: `snapshot-${index}`,
      attemptId: `attempt-${index}`,
      testVersion: 'test-v1',
      modelVersion: 'model-v1',
      resultTemplateVersion: 'result-v1',
      answerSetDigest: 'fixture-digest',
      rawDimensionScores: { schemaVersion: 1, entries: [] },
      normalizedDimensionScores: {
        schemaVersion: 1,
        entries: GLOBAL_DIMENSION_IDS.map((dimensionId) => ({
          dimensionId,
          normalized: value,
          measured: true,
          coverage: 1,
        })),
      },
      localDimensionScores: { schemaVersion: 1, entries: [] },
      topMatches: { schemaVersion: 1, entries: [] },
      finalCharacterId: 'fixture-character',
      matchScore: 65,
      resultContentSnapshot: {
        schemaVersion: 1,
        locale: 'zh-CN',
        characterId: 'fixture-character',
        displayName: '单元测试身份',
        fourKeywords: ['观察', '选择', '阶段', '探索'],
        oneLineResult: '仅限单元测试的快照输入。',
        threeReasons: ['原因一', '原因二', '原因三'],
        worldName: worldId,
        worldSlug: worldId,
      },
      supersedesResultSnapshotId: null,
      createdAt: at,
    },
  };
}
describe('Gate 6 canonical stage profile', () => {
  it('has no invented observations for zero results', () => {
    const profile = aggregateStageProfile(owner, [], now);
    expect(profile.completedTestCount).toBe(0);
    expect(profile.dimensionObservationCount).toBe(0);
    expect(profile.globalDimensions.every((entry) => entry.value === null)).toBe(true);
    expect(profile.trendAvailability).toBe('TREND_NOT_ENOUGH_DATA');
  });
  it('uses measured normalized output for one observation without guessing from the character', () => {
    const profile = aggregateStageProfile(owner, [observation(0, 31)], now);
    expect(profile.globalDimensions[0]).toMatchObject({ value: 31, observationCount: 1 });
    expect(profile.profileConfidence).toBe('LOW_OBSERVATION');
    expect(profile.sourceResultIds).toEqual(['snapshot-0']);
  });
  it('uses an equal result mean and counts world coverage independently', () => {
    const profile = aggregateStageProfile(
      owner,
      [observation(0, 20), observation(1, 60), observation(2, 70, 'world-b')],
      now,
    );
    expect(profile.globalDimensions[0]?.value).toBe(50);
    expect(profile.exploredWorldCount).toBe(2);
    expect(profile.profileConfidence).toBe('MULTI_WORLD');
    expect(profile.dimensionObservationCount).toBe(24);
  });
  it.each([1, 2, 3, 4, 5])('does not invent a trend from %i results', (count) => {
    expect(
      aggregateStageProfile(
        owner,
        Array.from({ length: count }, (_, i) => observation(i)),
        now,
      ).trendAvailability,
    ).toBe('TREND_NOT_ENOUGH_DATA');
  });
  it('requires temporal coverage as well as six observations', () => {
    const sameDay = Array.from({ length: 6 }, (_, i) => {
      const row = observation(i);
      return { ...row, attempt: { ...row.attempt, completedAt: now } };
    });
    expect(aggregateStageProfile(owner, sameDay, now).trendAvailability).toBe(
      'TREND_NOT_ENOUGH_DATA',
    );
  });
  it('compares the latest three with the preceding three deterministically', () => {
    const rows = Array.from({ length: 6 }, (_, i) => observation(i, i < 3 ? 25 : 65));
    const profile = aggregateStageProfile(owner, rows, now, 'fixed-profile');
    expect(profile.globalDimensions[0]?.recentDelta).toBe(40);
    expect(profile).toEqual(
      aggregateStageProfile(owner, [...rows].reverse(), now, 'fixed-profile'),
    );
  });
  it('excludes unmeasured and zero-coverage defaults', () => {
    const row = observation(0);
    const profile = aggregateStageProfile(
      owner,
      [
        {
          ...row,
          snapshot: {
            ...row.snapshot,
            normalizedDimensionScores: {
              schemaVersion: 1,
              entries: [
                { dimensionId: 'socialEnergy', normalized: 50, coverage: 0, measured: false },
              ],
            },
          },
        },
      ],
      now,
    );
    expect(profile.dimensionObservationCount).toBe(0);
    expect(profile.globalDimensions[0]?.value).toBeNull();
  });
  it.each(['other-owner', 'incomplete', 'superseded', 'duplicate', 'invalid-measurement'])(
    'rejects %s sources',
    (kind) => {
      const row = observation(0);
      const candidate =
        kind === 'other-owner'
          ? {
              ...row,
              attempt: { ...row.attempt, anonymousIdentityId: null, userId: 'another-user' },
            }
          : kind === 'incomplete'
            ? {
                ...row,
                attempt: { ...row.attempt, status: 'in_progress' as const, completedAt: null },
              }
            : kind === 'superseded'
              ? { ...row, snapshot: { ...row.snapshot, supersedesResultSnapshotId: 'older' } }
              : kind === 'invalid-measurement'
                ? observation(0, 101)
                : row;
      expect(() =>
        aggregateStageProfile(owner, kind === 'duplicate' ? [row, row] : [candidate], now),
      ).toThrow(GrowthApplicationError);
    },
  );
  it('preserves historical input bytes and records stable observation-based confidence', () => {
    const rows = Array.from({ length: 8 }, (_, i) => observation(i, 40, `world-${i % 3}`));
    const before = JSON.stringify(rows);
    expect(aggregateStageProfile(owner, rows, now).profileConfidence).toBe('ESTABLISHED');
    expect(JSON.stringify(rows)).toBe(before);
  });
});
describe('Gate 6 payment and access contracts', () => {
  const provider = new MockPaymentProvider(Buffer.from(GATE6_TEST_SECRET), 'test');
  const payment = {
    provider: 'mock' as const,
    providerTransactionId: 'mock-order-1',
    orderId: 'order-1',
    buyerId: 'buyer-1',
    amountCents: 390,
    currency: 'CNY',
  };
  it('verifies a server-signed callback and accepts identical verification replays', () => {
    const signed = provider.createCallback(payment);
    expect(provider.verifyCallback(signed.body, signed.signature)).toEqual(payment);
    expect(provider.verifyCallback(signed.body, signed.signature)).toEqual(payment);
  });
  it.each(['amount', 'currency', 'owner', 'signature', 'success'])(
    'rejects unsigned %s tampering',
    (field) => {
      const signed = provider.createCallback(payment);
      const body =
        field === 'amount'
          ? signed.body.replace('390', '1')
          : field === 'currency'
            ? signed.body.replace('CNY', 'USD')
            : field === 'owner'
              ? signed.body.replace('buyer-1', 'buyer-2')
              : field === 'success'
                ? '{"success":true}'
                : signed.body;
      expect(() =>
        provider.verifyCallback(body, field === 'signature' ? '0'.repeat(64) : signed.signature),
      ).toThrow(GrowthApplicationError);
    },
  );
  it('does not construct a production mock provider', () => {
    expect(() => new MockPaymentProvider(Buffer.from(GATE6_TEST_SECRET), 'production')).toThrow();
  });
  it.each([19.9, -1, Number.NaN, Number.POSITIVE_INFINITY, 2147483648])(
    'rejects non-integer or invalid money %s',
    (priceCents) => {
      expect(productValueSchema.safeParse({ ...LOCAL_REPORT_PRODUCT, priceCents }).success).toBe(
        false,
      );
    },
  );
  it('rejects client price and owner fields on order creation', () => {
    expect(
      orderCreateSchema.safeParse({
        productId: 'product',
        requestId: 'request-id-123456',
        price: 1,
      }).success,
    ).toBe(false);
    expect(
      orderCreateSchema.safeParse({
        productId: 'product',
        requestId: 'request-id-123456',
        buyerId: 'victim',
      }).success,
    ).toBe(false);
  });
  it.each(ORDER_STATUSES)('has explicit transitions out of %s', (from) => {
    const expected = {
      CREATED: ['PENDING_PAYMENT', 'CANCELLED', 'EXPIRED'],
      PENDING_PAYMENT: ['PAID', 'CANCELLED', 'EXPIRED'],
      PAID: ['REFUNDED'],
      CANCELLED: [],
      EXPIRED: [],
      REFUNDED: [],
    };
    expect(ORDER_STATUSES.filter((to) => orderCanTransition(from, to))).toEqual(expected[from]);
  });
  it('treats expiration as exclusive and revocation as immediate', () => {
    const entitlement: Entitlement = {
      id: 'e',
      ownerId: 'u',
      productId: 'p',
      type: 'MEMBERSHIP',
      resourceId: 'membership',
      startsAt: '2026-08-01T00:00:00.000Z',
      expiresAt: now,
      sourceType: 'ORDER',
      sourceId: 'order',
      revokedAt: null,
      createdAt: '2026-08-01T00:00:00.000Z',
    };
    expect(entitlementActive(entitlement, now)).toBe(false);
    expect(entitlementActive({ ...entitlement, expiresAt: null }, now)).toBe(true);
    expect(entitlementActive({ ...entitlement, expiresAt: null, revokedAt: now }, now)).toBe(false);
  });
});
describe('Gate 6 analytics, privacy and typed failures', () => {
  it.each(['password', 'authToken', 'guestSecret', 'answers', 'userId', 'metadata'])(
    'rejects %s from client events',
    (field) => {
      expect(
        clientAnalyticsSchema.safeParse({
          name: 'landing_view',
          requestId: 'event-request-123456',
          [field]: 'forbidden',
        }).success,
      ).toBe(false);
    },
  );
  it.each([
    'test_completed',
    'identity_claimed',
    'reward_earned',
    'mock_payment_completed',
    'entitlement_granted',
  ])('rejects forged critical event %s', (name) => {
    expect(
      clientAnalyticsSchema.safeParse({ name, requestId: 'event-request-123456' }).success,
    ).toBe(false);
  });
  it('counts an ordered guest-to-user funnel without joining different visitors', () => {
    const names = [
      'landing_view',
      'world_view',
      'test_started',
      'test_completed',
      'result_viewed',
      'save_archive_cta_viewed',
      'identity_claimed',
    ] as const;
    const events: AnalyticsEvent[] = names.map((name, index) => ({
      id: String(index),
      name,
      userId: index === 6 ? 'user-1' : null,
      anonymousId: index === 6 ? null : 'guest-1',
      worldId: 'world',
      testId: 'test',
      version: '1',
      shareId: null,
      dedupeKey: String(index),
      occurredAt: `2026-08-27T08:00:0${index}.000Z`,
    }));
    events.push({
      ...events[0]!,
      id: 'return',
      name: 'profile_viewed',
      userId: 'user-1',
      anonymousId: null,
      dedupeKey: 'return',
      occurredAt: now,
    });
    const summary = summarizeAnalytics(events, [{ anonymousId: 'guest-1', userId: 'user-1' }], now);
    expect(summary.funnel.every((step) => step.count === 1)).toBe(true);
    expect(summary.claimConversion).toBe(1);
    expect(summary.returningUsers).toBe(1);
    expect(
      summarizeAnalytics(events, [], now).funnel.find((step) => step.name === 'identity_claimed')
        ?.count,
    ).toBe(0);
  });
  it('uses null for undefined conversions, not a fabricated zero success rate', () => {
    expect(summarizeAnalytics([], [], now)).toMatchObject({
      claimConversion: null,
      shareConversion: null,
      newUsers: 0,
    });
  });
  it('does not inflate the final funnel step with unrelated returning users', () => {
    const events: AnalyticsEvent[] = ['2026-08-27T08:00:00.000Z', now].map((occurredAt, index) => ({
      id: `return-only-${index}`,
      name: 'profile_viewed',
      userId: 'returning-only',
      anonymousId: null,
      worldId: null,
      testId: null,
      version: null,
      shareId: null,
      dedupeKey: `return-only-${index}`,
      occurredAt,
    }));
    const summary = summarizeAnalytics(events, [], now);
    expect(summary.returningUsers).toBe(1);
    expect(summary.funnel.at(-1)).toEqual({ name: 'return', count: 0 });
  });
  it('public share schema cannot accept a private snapshot or identity reference', () => {
    const safe = {
      schemaVersion: 1,
      kind: 'PRODUCT',
      brand: '答案秘境',
      worldName: null,
      worldSlug: null,
      testSlug: null,
      identityName: null,
      description: '探索',
      image: null,
      cta: '在不同世界里，发现不同侧面的自己',
    };
    expect(publicShareSnapshotSchema.safeParse(safe).success).toBe(true);
    expect(publicShareSnapshotSchema.safeParse({ ...safe, userId: 'private-owner' }).success).toBe(
      false,
    );
    expect(publicShareSnapshotSchema.safeParse(observation(0).snapshot).success).toBe(false);
  });
  it('advertises rewards only with a current active rule', () => {
    const rule: RewardRule = {
      id: 'r',
      title: '邀请',
      event: 'REFERRAL_QUALIFIED',
      amount: 10,
      active: false,
      startsAt: now,
      expiresAt: null,
      perInviterLimit: 10,
      revision: 1,
      updatedAt: now,
    };
    expect(activeReferralRule([rule], now)).toBeNull();
    expect(activeReferralRule([{ ...rule, active: true }], now)?.amount).toBe(10);
    expect(activeReferralRule([{ ...rule, active: true, expiresAt: now }], now)).toBeNull();
  });
  it.each([
    ['AUTH_REQUIRED', 401],
    ['FORBIDDEN', 403],
    ['NOT_FOUND', 404],
    ['VALIDATION', 400],
    ['INSUFFICIENT_ENERGY', 409],
    ['PAYMENT_INVALID', 400],
    ['PERSISTENCE_UNAVAILABLE', 503],
  ] as const)('maps %s without pretending the response is empty data', (code, status) => {
    expect(routeErrorResponse(new GrowthApplicationError(code)).status).toBe(status);
  });
  it('does not trust a plain object impersonating a typed error', () => {
    expect(
      routeErrorResponse({ name: 'GrowthApplicationError', code: 'AUTH_REQUIRED' }).status,
    ).toBe(500);
  });
});

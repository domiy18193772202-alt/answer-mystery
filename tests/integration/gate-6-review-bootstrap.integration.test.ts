import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GrowthOperationsService } from '../../packages/application/src';
import {
  createPostgresGrowthPersistence,
  createPostgresStudioPersistence,
} from '../../packages/database/src';
import {
  LOCAL_MEMBERSHIP_PRODUCT,
  LOCAL_REPORT_PRODUCT,
  publishGate6Worlds,
} from '../fixtures/gate-6-harness';

const databaseUrl = process.env.GATE6_REVIEW_DATABASE_URL;
const run = databaseUrl ? describe : describe.skip;
run.sequential('Gate 6 explicit local review bootstrap', () => {
  let studio: ReturnType<typeof createPostgresStudioPersistence>;
  let growth: ReturnType<typeof createPostgresGrowthPersistence>;
  beforeAll(() => {
    const url = new URL(databaseUrl!);
    if (
      url.hostname !== '127.0.0.1' ||
      url.port !== '55436' ||
      url.pathname !== '/answer_mystery_gate6_test_review'
    )
      throw new Error('Dedicated Gate 6 review database required');
    studio = createPostgresStudioPersistence({ databaseUrl: databaseUrl!, maximumConnections: 6 });
    growth = createPostgresGrowthPersistence({ databaseUrl: databaseUrl!, maximumConnections: 4 });
  });
  afterAll(async () => {
    await studio?.close();
    await growth?.close();
  });
  it('reuses six existing worlds and explicitly seeds only local test offers and rules', async () => {
    const { actor, published } = await publishGate6Worlds(studio);
    const operations = new GrowthOperationsService(growth.unitOfWork);
    const current = await operations.snapshot(actor);
    for (const value of [LOCAL_REPORT_PRODUCT, LOCAL_MEMBERSHIP_PRODUCT]) {
      if (!current.products.some((product) => product.id === value.id))
        await operations.execute(actor, {
          action: 'saveProduct',
          value,
          expectedRevision: 0,
          confirmed: true,
          reason: 'Explicit dedicated local review product; never a final price or real sale.',
        });
    }
    if (!current.rewardRules.length)
      await operations.execute(actor, {
        action: 'saveRewardRule',
        value: {
          id: 'gate6-local-direct-referral',
          title: '新旅人完成探索并保存',
          event: 'REFERRAL_QUALIFIED',
          amount: 10,
          active: true,
          startsAt: '2026-01-01T00:00:00.000Z',
          expiresAt: null,
          perInviterLimit: 100,
        },
        expectedRevision: 0,
        confirmed: true,
        reason: 'Explicit local referral reward test configuration, non-withdrawable.',
      });
    if (!current.offers.length)
      await operations.execute(actor, {
        action: 'saveOffer',
        value: {
          id: 'gate6-local-report-offer',
          productId: LOCAL_REPORT_PRODUCT.id,
          title: '本地报告位置体验',
          priceCents: 390,
          active: true,
          startsAt: '2026-01-01T00:00:00.000Z',
          expiresAt: null,
        },
        expectedRevision: 0,
        confirmed: true,
        reason: 'Local review offer only; no real payment or production pricing.',
      });
    expect(await published.catalog()).toHaveLength(6);
    const state = await operations.snapshot(actor);
    expect(state.products).toHaveLength(2);
    expect(state.products.every((product) => product.localTestOnly)).toBe(true);
    expect(state.rewardRules[0]?.amount).toBe(10);
  }, 120000);
});

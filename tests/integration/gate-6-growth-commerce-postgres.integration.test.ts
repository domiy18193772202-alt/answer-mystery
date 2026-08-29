import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CommerceService,
  GrowthOperationsService,
  createGrowthServices,
} from '../../packages/application/src';
import { appendReward } from '../../packages/application/src/reward-ledger-service';
import { requireGrowthOwner } from '../../packages/application/src/growth-support';
import { createPostgresGrowthPersistence } from '../../packages/database/src';
import type {
  GrowthOwner,
  GrowthUnitOfWork,
  Order,
  Product,
  RewardLedgerEntry,
} from '../../packages/domain/src/growth';
import type { StudioActor } from '../../packages/domain/src/studio-authoring';
import { MockPaymentProvider } from '../../packages/payments/src';
import {
  GATE6_TEST_SECRET,
  LOCAL_MEMBERSHIP_PRODUCT,
  LOCAL_REPORT_PRODUCT,
  gate6Harness,
  publishGate6Worlds,
} from '../fixtures/gate-6-harness';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';

const postgresSuite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
type Harness = ReturnType<typeof gate6Harness>;
const key = () => randomUUID();
const userOwner = (id: string): GrowthOwner => ({ kind: 'user', id });
const guestOwner = (id: string): GrowthOwner => ({ kind: 'anonymous', id });
const provider = new MockPaymentProvider(Buffer.from(GATE6_TEST_SECRET), 'test');

postgresSuite.sequential('Gate 6 real PostgreSQL growth, commerce and abuse matrix', () => {
  let db: Gate6Database;
  let published: Awaited<ReturnType<typeof publishGate6Worlds>>['published'];
  let actor: StudioActor;
  let h: Harness;
  let ops: GrowthOperationsService;
  beforeAll(async () => {
    db = await openGate6Database();
    ({ published, actor } = await publishGate6Worlds(db.studio));
  }, 60000);
  beforeEach(async () => {
    h = gate6Harness(db.cloud.unitOfWork, db.growth.unitOfWork, published);
    ops = new GrowthOperationsService(db.growth.unitOfWork, h.now);
    await setProduct(LOCAL_REPORT_PRODUCT);
    await setProduct(LOCAL_MEMBERSHIP_PRODUCT);
    await setRule(true, 10, 100);
  });
  afterAll(async () => {
    await db?.close();
  });

  async function register() {
    const registration = await h.mockAuth.register();
    return { registration, owner: userOwner(registration.principal.userId) };
  }
  async function guest() {
    const issued = await h.guestSessions.issue();
    return { issued, owner: guestOwner(issued.anonymousIdentity.id) };
  }
  async function setProduct(
    value:
      | typeof LOCAL_REPORT_PRODUCT
      | typeof LOCAL_MEMBERSHIP_PRODUCT
      | Omit<Product, 'revision' | 'createdAt' | 'updatedAt'>,
  ) {
    const prior = await db.growth.unitOfWork.run((tx) => tx.commerce.findProduct(value.id));
    await ops.execute(actor, {
      action: 'saveProduct',
      value,
      expectedRevision: prior?.revision ?? 0,
      reason: 'Gate 6 isolated integration fixture configuration',
      confirmed: true,
    });
  }
  async function setRule(active: boolean, amount = 10, perInviterLimit = 100) {
    const prior = await db.growth.unitOfWork.run(async (tx) =>
      (await tx.rewards.rules()).find((row) => row.id === 'integration-referral-rule'),
    );
    await ops.execute(actor, {
      action: 'saveRewardRule',
      value: {
        id: 'integration-referral-rule',
        title: 'Isolated test referral rule',
        event: 'REFERRAL_QUALIFIED',
        amount,
        active,
        perInviterLimit,
        startsAt: '2026-08-01T00:00:00.000Z',
        expiresAt: null,
      },
      expectedRevision: prior?.revision ?? 0,
      reason: 'Gate 6 explicit local test reward rule',
      confirmed: true,
    });
  }
  async function gift(owner: GrowthOwner, amount: number, requestId = key()) {
    return db.growth.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, h.now());
      return appendReward(tx, {
        ownerId: owner.id,
        kind: 'EARN',
        amount,
        reason: 'TEST ONLY official gift fixture',
        sourceType: 'OFFICIAL_GIFT',
        sourceId: requestId,
        idempotencyKey: requestId,
        reversesEntryId: null,
        createdAt: h.now(),
      });
    });
  }
  async function createReferral(inviter: GrowthOwner, concurrent = false) {
    const share = await h.growth.sharing.create(inviter, { kind: 'PRODUCT', requestId: key() });
    h.advance();
    const visitor = await guest();
    await h.growth.sharing.open(visitor.owner, share.code);
    h.advance();
    const completed = await h.complete(visitor.owner, 'shanhai-spirit');
    h.advance();
    const invitee = await register();
    const command = {
      principal: invitee.registration.principal,
      rawGuestToken: visitor.issued.rawToken,
      idempotencyKey: key(),
    };
    const claim = async () => {
      await h.claims.claimGuestHistory(command);
      await h.growth.lifecycle.reconcileUser(invitee.owner.id);
    };
    if (concurrent) await Promise.all(Array.from({ length: 8 }, claim));
    else await claim();
    return { share, visitor, invitee, completed };
  }
  async function orderFor(owner: GrowthOwner, productId = LOCAL_REPORT_PRODUCT.id) {
    return h.growth.commerce.createOrder(owner, { productId, requestId: key() });
  }
  const callback = (order: Order, patch: Record<string, unknown> = {}) =>
    provider.createCallback({
      provider: 'mock',
      providerTransactionId: `mock-${order.id}`,
      orderId: order.id,
      buyerId: order.buyerId,
      amountCents: order.amountCents,
      currency: order.currency,
      ...patch,
    });
  async function pending(owner: GrowthOwner) {
    const order = await orderFor(owner);
    await db.growth.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, h.now());
      await tx.commerce.transitionOrder(order.id, 'CREATED', 'PENDING_PAYMENT', null);
      await tx.commerce.savePayment({
        id: key(),
        orderId: order.id,
        provider: 'mock',
        providerTransactionId: `mock-${order.id}`,
        status: 'PENDING',
        createdAt: h.now(),
        completedAt: null,
      });
    });
    return order;
  }

  it('migrates a clean database with all 12 relational growth tables and six unchanged free worlds', async () => {
    const tables = await db.sql<
      { tablename: string }[]
    >`select tablename from pg_tables where schemaname='public'`;
    for (const name of [
      'profile_snapshots',
      'profile_sources',
      'share_links',
      'referral_attributions',
      'reward_rules',
      'reward_ledger',
      'products',
      'offers',
      'orders',
      'payment_attempts',
      'entitlements',
      'analytics_events',
    ])
      expect(tables.some((row) => row.tablename === name)).toBe(true);
    const catalog = await published.catalog();
    expect(catalog).toHaveLength(6);
    for (const entry of catalog)
      expect(await h.growth.access.resolve(null, 'TEST_ACCESS', entry.test.id)).toMatchObject({
        allowed: true,
        reason: 'FREE',
      });
  });
  it('has no profile snapshot or fabricated vectors for an empty guest', async () => {
    const g = await guest();
    expect(await h.growth.profiles.get(g.owner)).toMatchObject({
      completedTestCount: 0,
      exploredWorldCount: 0,
      dimensionObservationCount: 0,
      trendAvailability: 'TREND_NOT_ENOUGH_DATA',
    });
    expect(
      await db.sql`select id from profile_snapshots where anonymous_owner_id=${g.owner.id}`,
    ).toHaveLength(0);
  });
  it('preserves multiple guest results, appends profile history and merges with existing account history once', async () => {
    const g = await guest();
    const first = await h.complete(g.owner);
    const profile1 = await h.growth.profiles.get(g.owner);
    h.advance();
    const second = await h.complete(g.owner, 'shanhai-spirit');
    const profile2 = await h.growth.profiles.get(g.owner);
    const account = await register();
    h.advance();
    await h.complete(account.owner, 'jianghu-role');
    const command = {
      principal: account.registration.principal,
      rawGuestToken: g.issued.rawToken,
      idempotencyKey: key(),
    };
    await Promise.all(Array.from({ length: 6 }, () => h.claims.claimGuestHistory(command)));
    await h.growth.lifecycle.reconcileUser(account.owner.id);
    const profile = await h.growth.profiles.get(account.owner);
    expect(profile).toMatchObject({
      completedTestCount: 3,
      exploredWorldCount: 3,
      profileConfidence: 'MULTI_WORLD',
    });
    expect(profile.sourceResultIds).toContain(first.resultSnapshot.id);
    expect(profile.sourceResultIds).toContain(second.resultSnapshot.id);
    expect(profile1.profileId).not.toBe(profile2.profileId);
    expect(
      (
        await db.sql<
          { data: unknown }[]
        >`select data from profile_snapshots where id=${profile1.profileId}`
      )[0]?.data,
    ).toEqual(profile1);
    const originals = await db.cloud.unitOfWork.run((tx) =>
      tx.resultSnapshots.findByAttemptIds([first.attempt.id, second.attempt.id]),
    );
    expect(originals.find((row) => row.id === first.resultSnapshot.id)).toEqual(
      first.resultSnapshot,
    );
    expect(originals.find((row) => row.id === second.resultSnapshot.id)).toEqual(
      second.resultSnapshot,
    );
    expect(await h.growth.profiles.collection(account.owner)).toMatchObject({
      authenticated: true,
      totalIdentities: 3,
    });
    await expect(h.growth.profiles.get(g.owner)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    const stranger = await register();
    await expect(
      h.claims.claimGuestHistory({
        ...command,
        principal: stranger.registration.principal,
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(Error);
    expect((await h.growth.profiles.get(stranger.owner)).completedTestCount).toBe(0);
  });
  it('reuses an existing server-controlled auth subject without replacing the archive', async () => {
    const subject = `local-existing-${key()}`;
    const first = await h.mockAuth.register({ providerSubject: subject });
    const completed = await h.complete(userOwner(first.principal.userId));
    const second = await h.mockAuth.register({ providerSubject: subject });
    expect(second.principal.userId).toBe(first.principal.userId);
    expect(
      (await h.growth.profiles.get(userOwner(second.principal.userId))).sourceResultIds,
    ).toEqual([completed.resultSnapshot.id]);
  });
  it('returns the same persisted profile after a fresh persistence connection', async () => {
    const account = await register();
    await h.complete(account.owner);
    const profile = await h.growth.profiles.get(account.owner);
    const reopened = createPostgresGrowthPersistence({ databaseUrl: db.url });
    try {
      const fresh = createGrowthServices({
        unitOfWork: reopened.unitOfWork,
        published,
        environment: 'test',
        paymentSecret: Buffer.from(GATE6_TEST_SECRET),
        now: h.now,
      });
      expect(await fresh.profiles.get(account.owner)).toEqual(profile);
    } finally {
      await reopened.close();
    }
  });
  it('enforces immutable profile rows, source rows and owner-constrained canonical sources', async () => {
    const a = await register();
    await h.complete(a.owner);
    const profile = await h.growth.profiles.get(a.owner);
    const b = await register();
    const foreign = await h.complete(b.owner, 'shanhai-spirit');
    await expect(
      db.sql`update profile_snapshots set data='{}'::jsonb where id=${profile.profileId}`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      db.sql`delete from profile_sources where profile_id=${profile.profileId}`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      db.sql`insert into profile_sources (profile_id,result_id) values (${profile.profileId},${foreign.resultSnapshot.id})`,
    ).rejects.toMatchObject({ code: '23514' });
  });
  it('publishes only allowlisted immutable fields for world, result, identity and product shares', async () => {
    const a = await register();
    const completed = await h.complete(a.owner);
    const inputs = [
      { kind: 'WORLD', worldSlug: 'three-kingdoms' },
      { kind: 'RESULT', attemptId: completed.attempt.id },
      { kind: 'IDENTITY', attemptId: completed.attempt.id },
      { kind: 'PRODUCT' },
    ] as const;
    for (const target of inputs) {
      const requestId = key();
      const share = await h.growth.sharing.create(a.owner, { ...target, requestId });
      expect(share.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(await h.growth.sharing.create(a.owner, { ...target, requestId })).toEqual(share);
      const publicData = await h.growth.sharing.publicSnapshot(share.code);
      expect(Object.keys(publicData).sort()).toEqual(
        [
          'brand',
          'cta',
          'description',
          'identityName',
          'image',
          'kind',
          'schemaVersion',
          'testSlug',
          'worldName',
          'worldSlug',
        ].sort(),
      );
      const serialized = JSON.stringify(publicData);
      for (const secret of [
        a.owner.id,
        completed.attempt.id,
        completed.resultSnapshot.id,
        a.registration.rawSessionToken,
      ])
        expect(serialized).not.toContain(secret);
    }
    const stranger = await register();
    await expect(
      h.growth.sharing.create(stranger.owner, {
        kind: 'RESULT',
        attemptId: completed.attempt.id,
        requestId: key(),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(h.growth.sharing.publicSnapshot('a'.repeat(43))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
  it('preserves first attribution across duplicates and rejects a different inviter', async () => {
    const a = await register();
    const b = await register();
    const g = await guest();
    const first = await h.growth.sharing.create(a.owner, { kind: 'PRODUCT', requestId: key() });
    const second = await h.growth.sharing.create(b.owner, { kind: 'PRODUCT', requestId: key() });
    expect(await h.growth.sharing.open(g.owner, first.code)).toEqual({ attribution: 'attributed' });
    expect(await h.growth.sharing.open(g.owner, first.code)).toEqual({
      attribution: 'already_attributed',
    });
    await expect(h.growth.sharing.open(g.owner, second.code)).rejects.toMatchObject({
      code: 'REFERRAL_CONFLICT',
    });
    const row = await db.growth.unitOfWork.run((tx) => tx.referrals.findByVisitor(g.owner));
    expect(row?.inviterId).toBe(a.owner.id);
    const events =
      await db.sql`select id from analytics_events where name='share_opened' and anonymous_id=${g.owner.id}`;
    expect(events).toHaveLength(1);
  });
  it('blocks user, guest and claimed-identity self invitations', async () => {
    const g = await guest();
    const share = await h.growth.sharing.create(g.owner, { kind: 'PRODUCT', requestId: key() });
    expect(await h.growth.sharing.open(g.owner, share.code)).toEqual({
      attribution: 'not_eligible',
    });
    const a = await register();
    await h.claims.claimGuestHistory({
      principal: a.registration.principal,
      rawGuestToken: g.issued.rawToken,
      idempotencyKey: key(),
    });
    expect(await h.growth.sharing.open(a.owner, share.code)).toEqual({
      attribution: 'not_eligible',
    });
    expect((await h.growth.rewards.summary(a.owner)).balance).toBe(0);
  });
  it('qualifies once and awards once under concurrent claim and reconciliation replays', async () => {
    const inviter = await register();
    const { invitee } = await createReferral(inviter.owner, true);
    await Promise.all(
      Array.from({ length: 10 }, () => h.growth.lifecycle.reconcileUser(invitee.owner.id)),
    );
    const reward = await h.growth.rewards.summary(inviter.owner);
    expect(reward.balance).toBe(10);
    expect(reward.entries).toHaveLength(1);
    expect(reward.withdrawable).toBe(false);
    expect(
      await db.sql`select id from referral_attributions where invitee_id=${invitee.owner.id} and status='QUALIFIED'`,
    ).toHaveLength(1);
    for (const name of ['identity_claimed', 'referral_qualified', 'share_claimed'])
      expect(
        await db.sql`select id from analytics_events where user_id=${invitee.owner.id} and name=${name}`,
      ).toHaveLength(1);
  });
  it('waits for both actual completion and saving, including a guest inviter saved later', async () => {
    const inviterGuest = await guest();
    const share = await h.growth.sharing.create(inviterGuest.owner, {
      kind: 'PRODUCT',
      requestId: key(),
    });
    h.advance();
    const visitor = await guest();
    await h.growth.sharing.open(visitor.owner, share.code);
    const invitee = await register();
    await h.claims.claimGuestHistory({
      principal: invitee.registration.principal,
      rawGuestToken: visitor.issued.rawToken,
      idempotencyKey: key(),
    });
    await h.growth.lifecycle.reconcileUser(invitee.owner.id);
    expect(
      await db.sql`select id from referral_attributions where invitee_anonymous_id=${visitor.owner.id} and status='QUALIFIED'`,
    ).toHaveLength(0);
    h.advance();
    await h.complete(invitee.owner, 'shanhai-spirit');
    const inviter = await register();
    await h.claims.claimGuestHistory({
      principal: inviter.registration.principal,
      rawGuestToken: inviterGuest.issued.rawToken,
      idempotencyKey: key(),
    });
    await h.growth.lifecycle.reconcileUser(inviter.owner.id);
    expect((await h.growth.rewards.summary(inviter.owner)).balance).toBe(10);
  });
  it('does not reward an existing registered user or a guest with earlier completed history', async () => {
    const existing = await register();
    h.advance();
    const inviter = await register();
    const share = await h.growth.sharing.create(inviter.owner, {
      kind: 'PRODUCT',
      requestId: key(),
    });
    expect(await h.growth.sharing.open(existing.owner, share.code)).toEqual({
      attribution: 'not_eligible',
    });
    const earlier = await guest();
    await h.complete(earlier.owner);
    h.advance();
    expect(await h.growth.sharing.open(earlier.owner, share.code)).toEqual({
      attribution: 'not_eligible',
    });
    const newcomer = await guest();
    await h.growth.sharing.open(newcomer.owner, share.code);
    h.advance();
    await h.complete(newcomer.owner, 'shanhai-spirit');
    await h.claims.claimGuestHistory({
      principal: existing.registration.principal,
      rawGuestToken: newcomer.issued.rawToken,
      idempotencyKey: key(),
    });
    await h.growth.lifecycle.reconcileUser(existing.owner.id);
    expect((await h.growth.rewards.summary(inviter.owner)).balance).toBe(0);
  });
  it('obeys active rule amount and cap, and never retroactively rewards a disabled qualification', async () => {
    await setRule(true, 7, 1);
    const inviter = await register();
    await createReferral(inviter.owner);
    await createReferral(inviter.owner);
    expect((await h.growth.rewards.summary(inviter.owner)).balance).toBe(7);
    await setRule(false);
    const second = await register();
    const source = await createReferral(second.owner);
    expect((await h.growth.rewards.summary(second.owner)).balance).toBe(0);
    await setRule(true);
    await h.growth.lifecycle.reconcileUser(source.invitee.owner.id);
    expect((await h.growth.rewards.summary(second.owner)).balance).toBe(0);
  });
  it('deduplicates concurrent earns and uses append-only reversal rather than rewriting history', async () => {
    const a = await register();
    const requestId = key();
    const earns = await Promise.all(Array.from({ length: 8 }, () => gift(a.owner, 9, requestId)));
    expect(new Set(earns.map((entry) => entry.id)).size).toBe(1);
    const first = earns[0]!;
    const reversalKey = key();
    const reverse = () =>
      db.growth.unitOfWork.run(async (tx) => {
        await requireGrowthOwner(tx, a.owner, h.now());
        return appendReward(tx, {
          ownerId: a.owner.id,
          kind: 'REVERSAL',
          amount: -9,
          reason: 'TEST ONLY reversing local fixture',
          sourceType: 'REVERSAL',
          sourceId: first.id,
          idempotencyKey: reversalKey,
          reversesEntryId: first.id,
          createdAt: h.now(),
        });
      });
    await Promise.all([reverse(), reverse()]);
    expect((await h.growth.rewards.summary(a.owner)).balance).toBe(0);
    expect((await h.growth.rewards.summary(a.owner)).entries).toHaveLength(2);
    await expect(
      db.sql`update reward_ledger set amount=900 where id=${first.id}`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(db.sql`delete from reward_ledger where id=${first.id}`).rejects.toMatchObject({
      code: '55000',
    });
  });
  it('rejects cross-owner reversal, unknown owners and unqualified referral sources', async () => {
    const a = await register();
    const b = await register();
    const earn = await gift(a.owner, 5);
    await gift(b.owner, 5);
    await expect(
      db.growth.unitOfWork.run(async (tx) => {
        await requireGrowthOwner(tx, b.owner, h.now());
        return appendReward(tx, {
          ownerId: b.owner.id,
          kind: 'REVERSAL',
          amount: -5,
          reason: 'TEST ONLY invalid reversal',
          sourceType: 'REVERSAL',
          sourceId: earn.id,
          idempotencyKey: key(),
          reversesEntryId: earn.id,
          createdAt: h.now(),
        });
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    const row: RewardLedgerEntry = {
      id: key(),
      ownerId: 'missing-user',
      kind: 'EARN',
      amount: 5,
      reason: 'TEST ONLY FK test',
      sourceType: 'OFFICIAL_GIFT',
      sourceId: key(),
      idempotencyKey: key(),
      reversesEntryId: null,
      createdAt: h.now(),
    };
    await expect(db.growth.unitOfWork.run((tx) => tx.rewards.append(row))).rejects.toBeInstanceOf(
      Error,
    );
    await expect(
      db.growth.unitOfWork.run((tx) =>
        tx.rewards.append({ ...row, id: key(), ownerId: a.owner.id, sourceType: 'REFERRAL' }),
      ),
    ).rejects.toBeInstanceOf(Error);
  });
  it('spends once for the same redeem request and rejects changed payload replay', async () => {
    const a = await register();
    await gift(a.owner, 10);
    const requestId = key();
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        h.growth.commerce.redeem(a.owner, { productId: LOCAL_REPORT_PRODUCT.id, requestId }),
      ),
    );
    expect(results.every((result) => result.balance === 5)).toBe(true);
    expect(
      new Set(results.flatMap((result) => result.entitlements.map((entry) => entry.id))).size,
    ).toBe(1);
    await expect(
      h.growth.commerce.redeem(a.owner, { productId: LOCAL_MEMBERSHIP_PRODUCT.id, requestId }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    expect(
      (await h.growth.rewards.summary(a.owner)).entries.filter((entry) => entry.kind === 'SPEND'),
    ).toHaveLength(1);
  });
  it('serializes competing redemptions and never overspends a balance', async () => {
    const a = await register();
    await gift(a.owner, 5);
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        h.growth.commerce.redeem(a.owner, { productId: LOCAL_REPORT_PRODUCT.id, requestId: key() }),
      ),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    for (const result of results)
      if (result.status === 'rejected')
        expect(result.reason).toMatchObject({ code: 'INSUFFICIENT_ENERGY' });
    expect((await h.growth.rewards.summary(a.owner)).balance).toBe(0);
    expect((await h.growth.commerce.account(a.owner)).entitlements).toHaveLength(1);
  });
  it('rolls back spend if entitlement persistence fails', async () => {
    const a = await register();
    await gift(a.owner, 5);
    const failing: GrowthUnitOfWork = {
      run: (work) =>
        db.growth.unitOfWork.run((tx) =>
          work({
            ...tx,
            commerce: {
              ...tx.commerce,
              grant: async () => {
                throw new Error('injected entitlement persistence failure');
              },
            },
          }),
        ),
    };
    const service = new CommerceService(failing, provider, 'test', h.now);
    await expect(
      service.redeem(a.owner, { productId: LOCAL_REPORT_PRODUCT.id, requestId: key() }),
    ).rejects.toThrow('injected');
    expect((await h.growth.rewards.summary(a.owner)).balance).toBe(5);
    expect((await h.growth.commerce.account(a.owner)).entitlements).toHaveLength(0);
  });
  it('derives integer price from the server Offer and snapshots it despite later edits', async () => {
    const a = await register();
    const offerId = key();
    await ops.execute(actor, {
      action: 'saveOffer',
      value: {
        id: offerId,
        productId: LOCAL_REPORT_PRODUCT.id,
        title: 'TEST ONLY offer',
        priceCents: 299,
        active: true,
        startsAt: '2026-08-01T00:00:00.000Z',
        expiresAt: null,
      },
      expectedRevision: 0,
      reason: 'Isolated Offer server amount verification',
      confirmed: true,
    });
    const requestId = key();
    const order = await h.growth.commerce.createOrder(a.owner, {
      productId: LOCAL_REPORT_PRODUCT.id,
      offerId,
      requestId,
    });
    expect(order.amountCents).toBe(299);
    await setProduct({ ...LOCAL_REPORT_PRODUCT, priceCents: 1990 });
    expect(
      await h.growth.commerce.createOrder(a.owner, {
        productId: LOCAL_REPORT_PRODUCT.id,
        offerId,
        requestId,
      }),
    ).toEqual(order);
    expect((await h.growth.commerce.mockPay(a.owner, order.id)).amountCents).toBe(299);
    await expect(
      h.growth.commerce.createOrder(a.owner, {
        productId: LOCAL_REPORT_PRODUCT.id,
        requestId,
        amountCents: 1,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      h.growth.commerce.createOrder(a.owner, { productId: LOCAL_MEMBERSHIP_PRODUCT.id, requestId }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });
  it('creates only one order for concurrent identical requests', async () => {
    const a = await register();
    const requestId = key();
    const orders = await Promise.all(
      Array.from({ length: 8 }, () =>
        h.growth.commerce.createOrder(a.owner, { productId: LOCAL_REPORT_PRODUCT.id, requestId }),
      ),
    );
    expect(new Set(orders.map((order) => order.id)).size).toBe(1);
    expect(
      await db.sql`select id from analytics_events where user_id=${a.owner.id} and name='order_created'`,
    ).toHaveLength(1);
  });
  it('validates mock callbacks and grants exactly once through concurrent payment retries', async () => {
    const a = await register();
    const order = await orderFor(a.owner);
    const result = await Promise.all(
      Array.from({ length: 8 }, () => h.growth.commerce.mockPay(a.owner, order.id)),
    );
    expect(result.every((value) => value.status === 'PAID')).toBe(true);
    const signed = callback(order);
    await Promise.all(
      Array.from({ length: 8 }, () =>
        h.growth.commerce.acceptCallback(signed.body, signed.signature),
      ),
    );
    expect((await h.growth.commerce.account(a.owner)).entitlements).toHaveLength(1);
    for (const name of ['mock_payment_completed', 'entitlement_granted'])
      expect(
        await db.sql`select id from analytics_events where user_id=${a.owner.id} and name=${name}`,
      ).toHaveLength(1);
    expect(
      await h.growth.access.resolve(a.owner, 'REPORT_ACCESS', 'gate6-report-slot'),
    ).toMatchObject({ allowed: true, reason: 'ENTITLEMENT' });
  });
  it.each(['amountCents', 'currency', 'buyerId', 'providerTransactionId'])(
    'rejects signed callback with wrong %s before any entitlement',
    async (field) => {
      const a = await register();
      const order = await pending(a.owner);
      const invalid = callback(order, {
        [field]:
          field === 'amountCents'
            ? order.amountCents + 1
            : field === 'currency'
              ? 'USD'
              : 'wrong-reference',
      });
      await expect(
        h.growth.commerce.acceptCallback(invalid.body, invalid.signature),
      ).rejects.toMatchObject({ code: 'PAYMENT_INVALID' });
      expect((await h.growth.commerce.getOrder(a.owner, order.id)).status).toBe('PENDING_PAYMENT');
      expect((await h.growth.commerce.account(a.owner)).entitlements).toHaveLength(0);
    },
  );
  it('rolls back paid state, callback event and grant together on an injected failure', async () => {
    const a = await register();
    const order = await pending(a.owner);
    const signed = callback(order);
    const failing: GrowthUnitOfWork = {
      run: (work) =>
        db.growth.unitOfWork.run((tx) =>
          work({
            ...tx,
            commerce: {
              ...tx.commerce,
              grant: async () => {
                throw new Error('injected payment grant failure');
              },
            },
          }),
        ),
    };
    await expect(
      new CommerceService(failing, provider, 'test', h.now).acceptCallback(
        signed.body,
        signed.signature,
      ),
    ).rejects.toThrow('injected');
    expect((await h.growth.commerce.getOrder(a.owner, order.id)).status).toBe('PENDING_PAYMENT');
    expect(
      (await db.growth.unitOfWork.run((tx) => tx.commerce.findPayment(order.id)))?.status,
    ).toBe('PENDING');
    expect((await h.growth.commerce.account(a.owner)).entitlements).toHaveLength(0);
  });
  it('denies cross-user order operations, expired payment and invalid terminal transitions', async () => {
    const a = await register();
    const b = await register();
    const order = await orderFor(a.owner);
    for (const action of [
      () => h.growth.commerce.getOrder(b.owner, order.id),
      () => h.growth.commerce.mockPay(b.owner, order.id),
      () => h.growth.commerce.cancelOrder(b.owner, order.id),
    ])
      await expect(action()).rejects.toMatchObject({ code: 'NOT_FOUND' });
    h.advance(31 * 60000);
    expect((await h.growth.commerce.getOrder(a.owner, order.id)).status).toBe('EXPIRED');
    await expect(h.growth.commerce.mockPay(a.owner, order.id)).rejects.toMatchObject({
      code: 'ORDER_CONFLICT',
    });
    const cancelled = await orderFor(a.owner);
    await h.growth.commerce.cancelOrder(a.owner, cancelled.id);
    await expect(h.growth.commerce.mockPay(a.owner, cancelled.id)).rejects.toMatchObject({
      code: 'ORDER_CONFLICT',
    });
    await expect(
      db.sql`update orders set status='PAID',paid_at=now() where id=${cancelled.id}`,
    ).rejects.toMatchObject({ code: '23514' });
  });
  it('enforces entitlement owner and product source, revokes on refund and retains audit', async () => {
    const a = await register();
    const b = await register();
    const order = await orderFor(a.owner);
    await h.growth.commerce.mockPay(a.owner, order.id);
    const original = (await h.growth.commerce.account(a.owner)).entitlements[0]!;
    await expect(
      db.growth.unitOfWork.run((tx) =>
        tx.commerce.grant({ ...original, id: key(), ownerId: b.owner.id }),
      ),
    ).rejects.toBeInstanceOf(Error);
    await expect(
      db.sql`update entitlements set resource_id='forged' where id=${original.id}`,
    ).rejects.toMatchObject({ code: '55000' });
    await ops.refundLocalOrder(
      actor,
      order.id,
      'Explicit isolated local refund verification',
      true,
    );
    await ops.refundLocalOrder(
      actor,
      order.id,
      'Idempotent isolated local refund verification',
      true,
    );
    expect((await h.growth.commerce.account(a.owner)).entitlements[0]?.status).toBe('REVOKED');
    expect(
      await h.growth.access.resolve(a.owner, 'REPORT_ACCESS', 'gate6-report-slot'),
    ).toMatchObject({ allowed: false });
    expect(
      await db.sql`select id from studio_audit_logs where action='REFUND_ORDER' and entity_id=${order.id}`,
    ).toHaveLength(1);
  });
  it('handles membership inclusion and exact expiry without changing individual historical results', async () => {
    const a = await register();
    const completed = await h.complete(a.owner);
    const order = await orderFor(a.owner, LOCAL_MEMBERSHIP_PRODUCT.id);
    await h.growth.commerce.mockPay(a.owner, order.id);
    expect(
      await h.growth.access.resolve(a.owner, 'REPORT_ACCESS', 'gate6-report-slot'),
    ).toMatchObject({ allowed: true, reason: 'MEMBERSHIP' });
    h.advance(30 * 86400000);
    expect(
      await h.growth.access.resolve(a.owner, 'REPORT_ACCESS', 'gate6-report-slot'),
    ).toMatchObject({ allowed: false });
    expect((await h.growth.commerce.account(a.owner)).entitlements[0]?.status).toBe('EXPIRED');
    const snapshots = await db.cloud.unitOfWork.run((tx) =>
      tx.resultSnapshots.findByAttemptId(completed.attempt.id),
    );
    expect(snapshots[0]).toEqual(completed.resultSnapshot);
  });
  it('gates a configured test through the same resolver and leaves other worlds free', async () => {
    const test = (await published.catalog()).find((entry) => entry.world.slug === 'greek-myth')!;
    const value = {
      ...LOCAL_REPORT_PRODUCT,
      id: `test-gate-${key()}`,
      type: 'TEST_ACCESS' as const,
      entitlements: [
        { type: 'TEST_ACCESS' as const, resourceId: test.test.id, durationDays: null },
      ],
    };
    await setProduct(value);
    const a = await register();
    expect(await h.growth.access.resolve(a.owner, 'TEST_ACCESS', test.test.id)).toMatchObject({
      allowed: false,
    });
    const order = await orderFor(a.owner, value.id);
    await h.growth.commerce.mockPay(a.owner, order.id);
    expect(await h.growth.access.resolve(a.owner, 'TEST_ACCESS', test.test.id)).toMatchObject({
      allowed: true,
    });
    await setProduct({ ...value, status: 'RETIRED' });
  });
  it('excludes all local products, mock payments and local grants in production', async () => {
    const a = await register();
    const order = await orderFor(a.owner);
    await h.growth.commerce.mockPay(a.owner, order.id);
    const production = createGrowthServices({
      unitOfWork: db.growth.unitOfWork,
      published,
      environment: 'production',
      paymentSecret: null,
      now: h.now,
    });
    expect((await production.commerce.catalog()).products).toHaveLength(0);
    await expect(production.commerce.mockPay(a.owner, order.id)).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
    });
    expect(
      await production.access.resolve(a.owner, 'REPORT_ACCESS', 'gate6-report-slot'),
    ).toMatchObject({ allowed: false });
  });
  it('deduplicates critical events and rejects injected secrets or client conversion names', async () => {
    const g = await guest();
    const requestId = key();
    await Promise.all(
      Array.from({ length: 8 }, () =>
        h.growth.lifecycle.view(g.owner, { name: 'landing_view', requestId }),
      ),
    );
    expect(
      await db.sql`select id from analytics_events where anonymous_id=${g.owner.id} and name='landing_view'`,
    ).toHaveLength(1);
    for (const input of [
      { name: 'landing_view', requestId: key(), rawAnswers: [1, 2] },
      { name: 'identity_claimed', requestId: key() },
      { name: 'landing_view', requestId: key(), token: 'secret' },
    ])
      await expect(h.growth.lifecycle.view(g.owner, input)).rejects.toMatchObject({
        code: 'VALIDATION',
      });
    const event = (await db.growth.unitOfWork.run((tx) => tx.analytics.list())).find(
      (entry) => entry.anonymousId === g.owner.id,
    )!;
    expect(Object.keys(event).sort()).toEqual(
      [
        'id',
        'name',
        'userId',
        'anonymousId',
        'worldId',
        'testId',
        'version',
        'shareId',
        'dedupeKey',
        'occurredAt',
      ].sort(),
    );
  });
  it('requires actual Studio role, explicit confirmation, revision match, and writes audit', async () => {
    await expect(ops.snapshot({ ...actor, role: 'analyst' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(ops.snapshot({ ...actor, id: 'invented-admin' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const command = {
      action: 'saveProduct',
      value: LOCAL_REPORT_PRODUCT,
      expectedRevision: 0,
      reason: 'Local validation and audit check',
      confirmed: true,
    };
    await expect(ops.execute(actor, { ...command, confirmed: false })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(ops.execute(actor, command)).rejects.toMatchObject({
      code: 'IDEMPOTENCY_CONFLICT',
    });
    const snapshot = await ops.snapshot(actor);
    expect(snapshot.profiles.snapshotCount).toBeGreaterThan(0);
    expect(snapshot.growth.outstanding).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(snapshot)).not.toMatch(
      /rawAnswers|rawSessionToken|normalizedDimensionScores|tokenHash/,
    );
    expect(
      await db.sql`select id from studio_audit_logs where action='SAVE_PRODUCT'`,
    ).not.toHaveLength(0);
  });
  it.each(['owner', 'admin', 'finance', 'analyst', 'editor', 'support'] as const)(
    'enforces persisted %s role for operations reads and writes',
    async (role) => {
      const id = key();
      await db.sql`insert into studio_admin_users (id,display_name,role,status,created_at,updated_at) values (${id},'TEST ONLY role fixture',${role},'active',${h.now()},${h.now()})`;
      const principal = { ...actor, id, role };
      const read = ops.snapshot(principal);
      if (['owner', 'admin', 'finance', 'analyst'].includes(role))
        await expect(read).resolves.toHaveProperty('analytics');
      else await expect(read).rejects.toMatchObject({ code: 'FORBIDDEN' });
      const command = {
        action: 'saveProduct',
        value: { ...LOCAL_REPORT_PRODUCT, id: `role-product-${id}` },
        expectedRevision: 0,
        reason: 'Explicit test of persisted operations role',
        confirmed: true,
      };
      if (['owner', 'admin', 'finance'].includes(role))
        await expect(ops.execute(principal, command)).resolves.toEqual({ revision: 1 });
      else
        await expect(ops.execute(principal, command)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await db.sql`update studio_admin_users set status='disabled' where id=${id}`;
      await expect(ops.snapshot(principal)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    },
  );
});

postgresSuite('Gate 5.5 baseline database to Gate 6 upgrade', () => {
  it('preserves canonical completed results, owners and publications across the incremental migration', async () => {
    const db = await openGate6Database(true);
    try {
      const { published } = await publishGate6Worlds(db.studio);
      const h = gate6Harness(db.cloud.unitOfWork, db.growth.unitOfWork, published);
      const guest = await h.guestSessions.issue();
      const principal = {
        kind: 'anonymous' as const,
        anonymousIdentityId: guest.anonymousIdentity.id,
      };
      const attempt = await h.attempts.startAttempt({ principal, testSlug: 'three-kingdoms' });
      const definition = (await published.find('three-kingdoms'))!;
      for (const question of definition.testVersion.snapshot.questions)
        await h.attempts.saveAnswer({
          principal,
          attemptId: attempt.id,
          questionId: question.id,
          optionId: question.options[0]!.id,
        });
      const completed = await h.attempts.completeAttempt({ principal, attemptId: attempt.id });
      const before = {
        attempts: await db.sql`select * from test_attempts order by id`,
        results: await db.sql`select * from result_snapshots order by id`,
        publications: await db.sql`select * from studio_publications order by id`,
        bindings: await db.sql`select * from attempt_publication_bindings order by attempt_id`,
      };
      await db.upgrade();
      await db.upgrade();
      // Gate 7 adds one nullable preference field; every pre-existing column stays byte-equivalent.
      expect(
        (await db.sql`select * from test_attempts order by id`).map(
          ({ gender_preference: added, ...row }) => {
            void added;
            return row;
          },
        ),
      ).toEqual(before.attempts);
      expect(await db.sql`select * from result_snapshots order by id`).toEqual(before.results);
      expect(await db.sql`select * from studio_publications order by id`).toEqual(
        before.publications,
      );
      expect(await db.sql`select * from attempt_publication_bindings order by attempt_id`).toEqual(
        before.bindings,
      );
      expect(
        (await h.growth.profiles.get(guestOwner(guest.anonymousIdentity.id))).sourceResultIds,
      ).toEqual([completed.resultSnapshot.id]);
    } finally {
      await db.close();
    }
  }, 60000);
});

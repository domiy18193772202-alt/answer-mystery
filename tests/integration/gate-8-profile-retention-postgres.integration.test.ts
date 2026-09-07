import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GrowthOperationsService } from '../../packages/application/src';
import { appendReward } from '../../packages/application/src/reward-ledger-service';
import { requireGrowthOwner } from '../../packages/application/src/growth-support';
import type { GrowthOwner } from '../../packages/domain/src/growth';
import type { StudioActor } from '../../packages/domain/src/studio-authoring';
import { LOCAL_REPORT_PRODUCT, gate6Harness, publishGate6Worlds } from '../fixtures/gate-6-harness';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';

const postgresSuite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
const key = () => randomUUID();
const userOwner = (id: string): GrowthOwner => ({ kind: 'user', id });
const guestOwner = (id: string): GrowthOwner => ({ kind: 'anonymous', id });

postgresSuite.sequential('Gate 8 real PostgreSQL profile evolution and retention', () => {
  let db: Gate6Database;
  let actor: StudioActor;
  let published: Awaited<ReturnType<typeof publishGate6Worlds>>['published'];
  let h: ReturnType<typeof gate6Harness>;

  beforeAll(async () => {
    db = await openGate6Database();
    ({ actor, published } = await publishGate6Worlds(db.studio));
  }, 60_000);

  beforeEach(() => {
    h = gate6Harness(db.cloud.unitOfWork, db.growth.unitOfWork, published);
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

  async function completeWithoutGrowth(owner: GrowthOwner, slug = 'three-kingdoms') {
    const principal =
      owner.kind === 'user'
        ? { kind: 'user' as const, userId: owner.id }
        : { kind: 'anonymous' as const, anonymousIdentityId: owner.id };
    const definition = await published.find(slug);
    if (!definition) throw new Error('Published fixture missing');
    const attempt = await h.attempts.startAttempt({ principal, testSlug: slug });
    for (const [index, question] of definition.testVersion.snapshot.questions.entries())
      await h.attempts.saveAnswer({
        principal,
        attemptId: attempt.id,
        questionId: question.id,
        optionId: question.options[index % question.options.length]!.id,
      });
    return h.attempts.completeAttempt({ principal, attemptId: attempt.id });
  }

  it('migrates fresh schema with additive profile-share linkage, V2 checks and timeline indexes', async () => {
    const [column] = await db.sql<
      { column_name: string; is_nullable: string }[]
    >`select column_name,is_nullable from information_schema.columns where table_name='share_links' and column_name='source_profile_id'`;
    expect(column).toEqual({ column_name: 'source_profile_id', is_nullable: 'YES' });
    const constraints = await db.sql<{ conname: string }[]>`
      select conname from pg_constraint
      where conname in ('profile_version_check','profile_version_data_check','share_profile_source_check','analytics_name_allowlist')
      order by conname
    `;
    expect(constraints.map((row) => row.conname)).toEqual([
      'analytics_name_allowlist',
      'profile_version_check',
      'profile_version_data_check',
      'share_profile_source_check',
    ]);
    const indexes = await db.sql<{ indexname: string }[]>`
      select indexname from pg_indexes where indexname in (
        'test_attempts_guest_completed_timeline_idx',
        'test_attempts_user_completed_timeline_idx',
        'profile_user_timeline_idx',
        'profile_guest_timeline_idx',
        'share_source_profile_idx'
      ) order by indexname
    `;
    expect(indexes).toHaveLength(5);
  });

  it('serializes concurrent identical profile GET reconciliation into one persisted V2 baseline', async () => {
    const g = await guest();
    const completed = await completeWithoutGrowth(g.owner);
    const profiles = await Promise.all(
      Array.from({ length: 16 }, () => h.growth.profiles.get(g.owner)),
    );
    expect(new Set(profiles.map((profile) => profile.profileId))).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      profileVersion: 'STAGE_PROFILE_V2',
      checkpointReason: 'LEGACY_BASELINE',
      legacyBaseline: true,
      completedTestCount: 1,
      completedTestFamilyCount: 1,
      canonicalResultIds: [completed.resultSnapshot.id],
    });
    expect(
      await db.sql`select id from profile_snapshots where anonymous_owner_id=${g.owner.id} and profile_version='STAGE_PROFILE_V2'`,
    ).toHaveLength(1);
    expect(
      await db.sql`select result_id from profile_sources where profile_id=${profiles[0]!.profileId}`,
    ).toEqual([{ result_id: completed.resultSnapshot.id }]);
    await expect(h.growth.profiles.get(g.owner)).resolves.toEqual(profiles[0]);
  });

  it('creates result-time checkpoints, preserves retakes and keeps one canonical family weight', async () => {
    const account = await register();
    const first = await h.complete(account.owner, 'three-kingdoms', 0);
    const firstProfile = await h.growth.profiles.get(account.owner);
    expect(firstProfile).toMatchObject({
      checkpointReason: 'RESULT_COMPLETED',
      triggerResultId: first.resultSnapshot.id,
      completedTestCount: 1,
      completedTestFamilyCount: 1,
    });
    h.advance(86_400_000);
    const second = await h.complete(account.owner, 'three-kingdoms', 1);
    const secondProfile = await h.growth.profiles.get(account.owner);
    expect(secondProfile.profileId).not.toBe(firstProfile.profileId);
    expect(secondProfile).toMatchObject({
      checkpointReason: 'RESULT_COMPLETED',
      triggerResultId: second.resultSnapshot.id,
      previousProfileId: firstProfile.profileId,
      completedTestCount: 2,
      completedTestFamilyCount: 1,
      canonicalResultIds: [second.resultSnapshot.id],
      exploredWorldCount: 1,
      profileConfidence: 'LOW_OBSERVATION',
    });
    expect(secondProfile.sourceResultIds).toEqual([
      first.resultSnapshot.id,
      second.resultSnapshot.id,
    ]);
    const evolution = await h.growth.profiles.resultEvolution(account.owner, second.attempt.id);
    expect(evolution).toMatchObject({
      attemptId: second.attempt.id,
      checkpointProfileId: secondProfile.profileId,
      checkpointReason: 'RESULT_COMPLETED',
      firstObservationForTestFamily: false,
      retake: {
        previousAttemptId: first.attempt.id,
        currentAttemptId: second.attempt.id,
        previousTestVersion: first.attempt.testVersion,
        currentTestVersion: second.attempt.testVersion,
      },
    });
    expect(evolution.retake?.dimensionDeltas.length).toBeGreaterThan(0);
    expect(
      await db.sql`select result_id from profile_sources where profile_id=${secondProfile.profileId} order by result_id`,
    ).toHaveLength(2);
  });

  it('paginates truthful timeline facts stably and keeps historical results owner-isolated', async () => {
    const account = await register();
    const first = await h.complete(account.owner, 'three-kingdoms', 0);
    h.advance(1000);
    const second = await h.complete(account.owner, 'shanhai-spirit', 1);
    h.advance(1000);
    const third = await h.complete(account.owner, 'three-kingdoms', 2);
    const stranger = await register();
    const events: Awaited<ReturnType<typeof h.growth.profiles.timeline>>['events'][number][] = [];
    let cursor: string | undefined;
    do {
      const page = await h.growth.profiles.timeline(account.owner, { cursor, limit: 2 });
      events.push(...page.events);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
    expect(events.map((event) => event.occurredAt)).toEqual(
      [...events.map((event) => event.occurredAt)].sort().reverse(),
    );
    expect(
      events.find((event) => event.type === 'RETAKE' && event.attemptId === third.attempt.id),
    ).toMatchObject({ resultPath: `/my-mystery/results/${third.attempt.id}` });
    expect(
      events.find(
        (event) => event.type === 'TEST_COMPLETED' && event.attemptId === first.attempt.id,
      ),
    ).toBeTruthy();
    expect(
      events.find(
        (event) => event.type === 'TEST_COMPLETED' && event.attemptId === second.attempt.id,
      ),
    ).toBeTruthy();
    expect(await h.growth.profiles.timeline(stranger.owner)).toMatchObject({ events: [] });
    await expect(
      h.growth.profiles.resultEvolution(stranger.owner, first.attempt.id),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('claims guest history once into a user checkpoint without mutating old guest profiles', async () => {
    const g = await guest();
    await h.complete(g.owner, 'three-kingdoms');
    h.advance(1000);
    await h.complete(g.owner, 'shanhai-spirit');
    const guestProfile = await h.growth.profiles.get(g.owner);
    const account = await register();
    const claim = await h.claims.claimGuestHistory({
      principal: account.registration.principal,
      rawGuestToken: g.issued.rawToken,
      idempotencyKey: key(),
    });
    await Promise.all(
      Array.from({ length: 8 }, () =>
        h.growth.lifecycle.reconcileUser(account.owner.id, 'CLAIM_RECONCILIATION'),
      ),
    );
    const userProfile = await h.growth.profiles.get(account.owner);
    expect(claim.claimedAttemptCount).toBe(2);
    expect(userProfile).toMatchObject({
      checkpointReason: 'CLAIM_RECONCILIATION',
      ownerKind: 'user',
      ownerId: account.owner.id,
      completedTestCount: 2,
      completedTestFamilyCount: 2,
    });
    const [unchangedGuest] = await db.sql<{ data: unknown }[]>`
      select data from profile_snapshots where id=${guestProfile.profileId}
    `;
    expect(unchangedGuest?.data).toEqual(guestProfile);
    expect(
      await db.growth.unitOfWork.run((tx) =>
        tx.profiles.findById(account.owner, guestProfile.profileId),
      ),
    ).toBeUndefined();
    expect(
      await db.growth.unitOfWork.run((tx) => tx.profiles.findById(g.owner, userProfile.profileId)),
    ).toBeUndefined();
    expect(
      await db.sql`select id from profile_snapshots where owner_id=${account.owner.id} and profile_version='STAGE_PROFILE_V2'`,
    ).toHaveLength(1);
    expect((await h.growth.profiles.timeline(account.owner)).events).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'CLAIM_CONTINUITY' })]),
    );
  });

  it('pins an immutable privacy-allowlisted PROFILE share to its source checkpoint', async () => {
    const account = await register();
    await h.complete(account.owner, 'three-kingdoms');
    const source = await h.growth.profiles.get(account.owner);
    const created = await h.growth.sharing.create(account.owner, {
      kind: 'PROFILE',
      requestId: key(),
    });
    const publicBefore = await h.growth.sharing.publicSnapshot(created.code);
    expect(publicBefore).toMatchObject({
      schemaVersion: 2,
      kind: 'PROFILE',
      profileSummary: { completedTestFamilyCount: 1, exploredWorldCount: 1 },
    });
    const serialized = JSON.stringify(publicBefore);
    for (const secret of [
      account.owner.id,
      source.profileId,
      ...source.sourceResultIds,
      account.registration.rawSessionToken,
    ])
      expect(serialized).not.toContain(secret);
    const [row] = await db.sql<
      { id: string; source_profile_id: string; snapshot: unknown }[]
    >`select id,source_profile_id,snapshot from share_links where public_code=${created.code}`;
    expect(row?.source_profile_id).toBe(source.profileId);
    h.advance(1000);
    await h.complete(account.owner, 'shanhai-spirit');
    expect(await h.growth.sharing.publicSnapshot(created.code)).toEqual(publicBefore);
    await expect(
      db.sql`update share_links set snapshot='{}'::jsonb where id=${row!.id}`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      db.sql`
        insert into share_links (
          id,public_code,owner_id,anonymous_owner_id,request_id,fingerprint,snapshot,
          source_result_id,source_profile_id,created_at
        ) values (
          ${key()},${'Z'.repeat(43)},${account.owner.id},null,${key()},${'f'.repeat(64)},
          ${JSON.stringify({ ...publicBefore, email: 'private@example.test' })}::jsonb,
          null,${source.profileId},${h.now()}
        )
      `,
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('keeps profile fingerprints unchanged across payment, energy, sharing and referral activity', async () => {
    const account = await register();
    await h.complete(account.owner, 'three-kingdoms');
    const before = await h.growth.profiles.get(account.owner);
    const ops = new GrowthOperationsService(db.growth.unitOfWork, h.now);
    const prior = await db.growth.unitOfWork.run((tx) =>
      tx.commerce.findProduct(LOCAL_REPORT_PRODUCT.id),
    );
    if (!prior)
      await ops.execute(actor, {
        action: 'saveProduct',
        value: LOCAL_REPORT_PRODUCT,
        expectedRevision: 0,
        confirmed: true,
        reason: 'Gate 8 local-only commerce isolation fixture',
      });
    const order = await h.growth.commerce.createOrder(account.owner, {
      productId: LOCAL_REPORT_PRODUCT.id,
      requestId: key(),
    });
    await h.growth.commerce.mockPay(account.owner, order.id);
    await db.growth.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, account.owner, h.now());
      await appendReward(tx, {
        ownerId: account.owner.id,
        kind: 'EARN',
        amount: 10,
        reason: 'TEST ONLY Gate 8 isolation gift',
        sourceType: 'OFFICIAL_GIFT',
        sourceId: key(),
        idempotencyKey: key(),
        reversesEntryId: null,
        createdAt: h.now(),
      });
    });
    await h.growth.commerce.redeem(account.owner, {
      productId: LOCAL_REPORT_PRODUCT.id,
      requestId: key(),
    });
    const share = await h.growth.sharing.create(account.owner, {
      kind: 'PROFILE',
      requestId: key(),
    });
    const visitor = await guest();
    await h.growth.sharing.open(visitor.owner, share.code);
    expect(await h.growth.profiles.get(account.owner)).toEqual(before);
    expect(
      await db.sql`select id from profile_snapshots where owner_id=${account.owner.id} and profile_version='STAGE_PROFILE_V2'`,
    ).toHaveLength(1);
  });

  it('reports zero source, canonical and checkpoint linkage diagnostics after valid flows', async () => {
    const snapshot = await new GrowthOperationsService(db.growth.unitOfWork, h.now).snapshot(actor);
    expect(snapshot.profiles.enginePolicy).toEqual({
      current: 'STAGE_PROFILE_V2',
      sourceModel: 'CANONICAL_TEST_FAMILY_WORLD_NORMALIZED_V1',
      mutableInStudio: false,
    });
    expect(snapshot.profiles.versionDistribution).toEqual(
      expect.arrayContaining([expect.objectContaining({ version: 'STAGE_PROFILE_V2' })]),
    );
    expect(snapshot.profiles.diagnostics).toMatchObject({
      duplicateFingerprints: 0,
      missingSources: 0,
      orphanSources: 0,
      ownerInconsistencies: 0,
      canonicalSelectionIssues: 0,
      checkpointLinkageIssues: 0,
    });
  });
});

postgresSuite.sequential('Gate 8 existing Gate 6 database upgrade', () => {
  it('preserves a V1 snapshot byte-for-byte while adding Gate 8 schema', async () => {
    const upgrade = await openGate6Database('gate6');
    const ownerId = `v1-owner-${key()}`;
    const profileId = `v1-profile-${key()}`;
    const generatedAt = '2026-08-28T00:00:00.000Z';
    const data = {
      profileId,
      ownerId,
      ownerKind: 'user',
      profileVersion: 'STAGE_PROFILE_V1',
      generatedAt,
      sourceFingerprint: 'legacy-v1-source',
      sourceResultIds: [],
      completedTestCount: 0,
      exploredWorldCount: 0,
      dimensionObservationCount: 0,
      recentIdentities: [],
      worldDistribution: [],
      profileConfidence: 'LOW_OBSERVATION',
      trendAvailability: 'TREND_NOT_ENOUGH_DATA',
      globalDimensions: [],
    };
    try {
      await upgrade.sql`insert into users (id,status,created_at) values (${ownerId},'active',${generatedAt})`;
      await upgrade.sql`
        insert into profile_snapshots (
          id,owner_id,anonymous_owner_id,profile_version,source_fingerprint,data,generated_at
        ) values (
          ${profileId},${ownerId},null,'STAGE_PROFILE_V1','legacy-v1-source',${JSON.stringify(data)}::jsonb,${generatedAt}
        )
      `;
      const [before] = await upgrade.sql<
        { data: unknown; generated_at: Date; profile_version: string }[]
      >`select data,generated_at,profile_version from profile_snapshots where id=${profileId}`;
      await upgrade.upgrade();
      const [after] = await upgrade.sql<
        { data: unknown; generated_at: Date; profile_version: string }[]
      >`select data,generated_at,profile_version from profile_snapshots where id=${profileId}`;
      expect(after).toEqual(before);
      expect(after).toMatchObject({ data, profile_version: 'STAGE_PROFILE_V1' });
      expect(
        await upgrade.sql`select column_name from information_schema.columns where table_name='share_links' and column_name='source_profile_id'`,
      ).toHaveLength(1);
      await expect(
        upgrade.sql`update profile_snapshots set data='{}'::jsonb where id=${profileId}`,
      ).rejects.toMatchObject({ code: '55000' });
    } finally {
      await upgrade.close();
    }
  }, 60_000);
});

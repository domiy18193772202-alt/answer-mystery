import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAccountLifecycleService,
  createUserDataExportService,
} from '../../packages/application/src';
import { createOpaqueTokenCodec, createWebCredentialAuthAdapter } from '../../packages/auth/src';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';

const postgresSuite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
const NOW = '2026-09-20T12:00:00.000Z';

postgresSuite.sequential('Gate 13 F2 data export and account deletion lifecycle', () => {
  let db: Gate6Database;

  beforeAll(async () => {
    db = await openGate6Database();
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  it('exports only the authenticated account and applies the documented delete/anonymize matrix', async () => {
    const tokenCodec = createOpaqueTokenCodec({
      keys: [{ version: 'gate13-f2-auth-v1', secret: 'gate13-f2-token-codec-material-32-bytes' }],
      activeKeyVersion: 'gate13-f2-auth-v1',
    });
    const provider = createWebCredentialAuthAdapter({
      unitOfWork: db.cloud.unitOfWork,
      tokenCodec,
      credentialPepper: Buffer.from('gate13-f2-credential-pepper-material-32-bytes'),
      now: () => NOW,
      sessionExpiresAt: () => '2026-10-20T12:00:00.000Z',
      nextId: (kind) => `${kind}-gate13-f2-${randomUUID()}`,
    });
    const primary = await provider.register({
      displayName: 'F2 主账号',
      loginName: 'gate13.f2.primary',
      password: 'Gate13-F2-Primary-Pass',
    });
    const secondPrimarySession = await provider.login({
      loginName: 'gate13.f2.primary',
      password: 'Gate13-F2-Primary-Pass',
    });
    const unrelated = await provider.register({
      displayName: 'F2 隔离账号',
      loginName: 'gate13.f2.other',
      password: 'Gate13-F2-Other-Pass',
    });

    const primaryUserId = primary.principal.userId;
    const unrelatedUserId = unrelated.principal.userId;
    const claimedAnonymousId = 'gate13-f2-claimed-guest';
    const referralGuestId = 'gate13-f2-referral-guest';
    const attemptId = 'gate13-f2-primary-attempt';
    const referralAttemptId = 'gate13-f2-referral-attempt';
    const resultId = 'gate13-f2-primary-result';
    const referralResultId = 'gate13-f2-referral-result';
    const profileId = 'gate13-f2-primary-profile';
    const shareId = 'gate13-f2-primary-share';
    const referralId = 'gate13-f2-primary-referral';

    await db.sql.begin(async (sql) => {
      await sql`
        insert into anonymous_identities (id, status, created_at, last_seen_at, expires_at)
        values
          (${claimedAnonymousId}, 'active', '2026-09-20T10:00:00.000Z',
            '2026-09-20T11:00:00.000Z', '2026-10-20T10:00:00.000Z'),
          (${referralGuestId}, 'active', '2026-09-20T10:00:00.000Z',
            '2026-09-20T11:00:00.000Z', '2026-10-20T10:00:00.000Z')
      `;
      await sql`
        insert into guest_session_credentials (
          id, anonymous_identity_id, token_hash, token_hash_key_version,
          created_at, last_used_at, expires_at, revoked_at
        ) values (
          'gate13-f2-guest-session', ${claimedAnonymousId},
          'sha256:gate13-f2-guest-token-digest', 'guest-f2-v1',
          '2026-09-20T10:00:00.000Z', '2026-09-20T11:00:00.000Z',
          '2026-10-20T10:00:00.000Z', null
        )
      `;
      await sql`
        update guest_session_credentials set revoked_at = ${NOW}
        where id = 'gate13-f2-guest-session'
      `;
      await sql`
        update anonymous_identities set status = 'claimed' where id = ${claimedAnonymousId}
      `;
      await sql`
        insert into identity_claims (
          id, anonymous_identity_id, target_user_id, idempotency_key,
          request_fingerprint, claimed_attempt_count, completed_at
        ) values (
          'gate13-f2-claim', ${claimedAnonymousId}, ${primaryUserId},
          'gate13-f2-claim-request', 'sha256:gate13-f2-claim-fingerprint', 1, ${NOW}
        )
      `;
      await sql`
        insert into identity_claim_requests (
          target_user_id, idempotency_key, claim_id, anonymous_identity_id,
          request_fingerprint, created_at
        ) values (
          ${primaryUserId}, 'gate13-f2-claim-request', 'gate13-f2-claim',
          ${claimedAnonymousId}, 'sha256:gate13-f2-claim-fingerprint', ${NOW}
        )
      `;
      await sql`
        insert into test_attempts (
          id, world_id, test_id, test_version, model_version, result_template_version,
          anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
          status, locale, started_at, completed_at
        ) values (
          ${attemptId}, 'three-kingdoms', 'three-kingdoms-core', 'test-v7', 'model-v3',
          'template-v5', null, ${primaryUserId}, ${claimedAnonymousId}, 'gate13-f2-claim',
          'in_progress', 'zh-CN', '2026-09-20T10:30:00.000Z', null
        )
      `;
      await sql`
        insert into answers (
          id, attempt_id, question_id, option_id, answered_at, response, presentation_snapshot
        ) values (
          'gate13-f2-answer', ${attemptId}, 'question-1', 'option-2', ${NOW},
          '{"kind":"single_choice","optionId":"option-2"}'::jsonb,
          '{"prompt":"fixture"}'::jsonb
        )
      `;
      await sql`
        update test_attempts set status = 'completed', completed_at = ${NOW}
        where id = ${attemptId}
      `;
      await sql`
        insert into result_snapshots (
          id, schema_version, attempt_id, test_version, model_version,
          result_template_version, answer_set_digest, raw_dimension_scores,
          normalized_dimension_scores, local_dimension_scores, top_matches,
          final_character_id, match_score, result_content_snapshot,
          supersedes_result_snapshot_id, created_at
        ) values (
          ${resultId}, 1, ${attemptId}, 'test-v7', 'model-v3', 'template-v5',
          'sha256:gate13-f2-answer-set', '{"strategy":87}'::jsonb,
          '{"strategy":0.87}'::jsonb, '{"vision":91}'::jsonb,
          '[{"characterId":"zhuge-liang","score":87}]'::jsonb,
          'zhuge-liang', 87, '{"headline":"长线谋局"}'::jsonb, null, ${NOW}
        )
      `;
      await sql`
        update anonymous_identities set status = 'claimed' where id = ${referralGuestId}
      `;
      await sql`
        insert into identity_claims (
          id, anonymous_identity_id, target_user_id, idempotency_key,
          request_fingerprint, claimed_attempt_count, completed_at
        ) values (
          'gate13-f2-referral-claim', ${referralGuestId}, ${unrelatedUserId},
          'gate13-f2-referral-claim-request',
          'sha256:gate13-f2-referral-claim-fingerprint', 1,
          '2026-09-20T12:01:00.000Z'
        )
      `;
      await sql`
        insert into identity_claim_requests (
          target_user_id, idempotency_key, claim_id, anonymous_identity_id,
          request_fingerprint, created_at
        ) values (
          ${unrelatedUserId}, 'gate13-f2-referral-claim-request',
          'gate13-f2-referral-claim', ${referralGuestId},
          'sha256:gate13-f2-referral-claim-fingerprint',
          '2026-09-20T12:01:00.000Z'
        )
      `;
      await sql`
        insert into test_attempts (
          id, world_id, test_id, test_version, model_version, result_template_version,
          anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
          status, locale, started_at, completed_at
        ) values (
          ${referralAttemptId}, 'afterlight', 'afterlight-core', 'test-v9', 'model-v4',
          'template-v6', null, ${unrelatedUserId}, ${referralGuestId},
          'gate13-f2-referral-claim', 'in_progress', 'zh-CN',
          '2026-09-20T12:05:00.000Z', null
        )
      `;
      await sql`
        insert into answers (
          id, attempt_id, question_id, option_id, answered_at, response, presentation_snapshot
        ) values (
          'gate13-f2-referral-answer', ${referralAttemptId}, 'referral-question-1',
          'referral-option-1', '2026-09-20T12:06:00.000Z',
          '{"kind":"single_choice","optionId":"referral-option-1"}'::jsonb,
          '{"prompt":"other-user-private-marker"}'::jsonb
        )
      `;
      await sql`
        update test_attempts
        set status = 'completed', completed_at = '2026-09-20T12:10:00.000Z'
        where id = ${referralAttemptId}
      `;
      await sql`
        insert into result_snapshots (
          id, schema_version, attempt_id, test_version, model_version,
          result_template_version, answer_set_digest, raw_dimension_scores,
          normalized_dimension_scores, local_dimension_scores, top_matches,
          final_character_id, match_score, result_content_snapshot,
          supersedes_result_snapshot_id, created_at
        ) values (
          ${referralResultId}, 1, ${referralAttemptId}, 'test-v9', 'model-v4', 'template-v6',
          'sha256:gate13-f2-referral-answer-set', '{"insight":81}'::jsonb,
          '{"insight":0.81}'::jsonb, '{"memory":84}'::jsonb,
          '[{"characterId":"referral-character","score":81}]'::jsonb,
          'referral-character', 81,
          '{"headline":"other-user-private-marker"}'::jsonb, null,
          '2026-09-20T12:10:00.000Z'
        )
      `;
      await sql`
        insert into profile_snapshots (
          id, owner_id, anonymous_owner_id, profile_version, source_fingerprint,
          data, generated_at
        ) values (
          ${profileId}, ${primaryUserId}, null, 'STAGE_PROFILE_V2',
          'sha256:gate13-f2-profile',
          '{"profileVersion":"STAGE_PROFILE_V2","summary":"primary-only-marker"}'::jsonb,
          ${NOW}
        )
      `;
      await sql`
        insert into profile_sources (profile_id, result_id) values (${profileId}, ${resultId})
      `;
      await sql`
        insert into share_links (
          id, public_code, owner_id, anonymous_owner_id, request_id, fingerprint,
          snapshot, source_result_id, source_profile_id, created_at
        ) values (
          ${shareId}, ${'P'.repeat(43)}, ${primaryUserId}, null, 'gate13-f2-share-request',
          'sha256:gate13-f2-share', '{"kind":"RESULT","schemaVersion":1}'::jsonb,
          ${resultId}, null, ${NOW}
        )
      `;
      await sql`
        insert into referral_attributions (
          id, source_share_id, inviter_id, invitee_anonymous_id, invitee_id,
          attributed_at, qualified_at, qualifying_attempt_id, status
        ) values (
          ${referralId}, ${shareId}, ${primaryUserId}, ${referralGuestId}, null,
          ${NOW}, null, null, 'ATTRIBUTED'
        )
      `;
      await sql`
        update referral_attributions
        set inviter_id = ${primaryUserId}, invitee_id = ${unrelatedUserId},
          qualified_at = '2026-09-20T12:10:00.000Z',
          qualifying_attempt_id = ${referralAttemptId}, status = 'QUALIFIED'
        where id = ${referralId}
      `;
      await sql`
        insert into products (
          id, type, title, description, price_cents, currency, status, entitlements,
          availability, energy_cost, membership_included, local_test_only, revision,
          created_at, updated_at
        ) values (
          'gate13-f2-product', 'TEST_ACCESS', 'F2 fixture', 'isolated fixture', 100,
          'CNY', 'ACTIVE',
          '[{"type":"TEST_ACCESS","resourceId":"three-kingdoms-core","durationDays":null}]'::jsonb,
          'PAID', null, false, true, 1, ${NOW}, ${NOW}
        )
      `;
      await sql`
        insert into orders (
          id, buyer_id, product_id, offer_id, request_id, fingerprint, product_snapshot,
          amount_cents, currency, status, created_at, expires_at, paid_at
        ) values
          ('gate13-f2-order-paid', ${primaryUserId}, 'gate13-f2-product', null,
            'gate13-f2-order-paid-request', 'sha256:gate13-f2-order-paid',
            '{"id":"gate13-f2-product","entitlements":[{"type":"TEST_ACCESS","resourceId":"three-kingdoms-core","durationDays":null}]}'::jsonb,
            100, 'CNY', 'CREATED', ${NOW}, '2026-09-21T12:00:00.000Z', null),
          ('gate13-f2-order-open', ${primaryUserId}, 'gate13-f2-product', null,
            'gate13-f2-order-open-request', 'sha256:gate13-f2-order-open',
            '{"id":"gate13-f2-product","entitlements":[{"type":"TEST_ACCESS","resourceId":"three-kingdoms-core","durationDays":null}]}'::jsonb,
            100, 'CNY', 'CREATED', ${NOW}, '2026-09-21T12:00:00.000Z', null),
          ('gate13-f2-other-order', ${unrelatedUserId}, 'gate13-f2-product', null,
            'gate13-f2-other-order-request', 'sha256:gate13-f2-other-order',
            '{"id":"gate13-f2-product","title":"other-user-private-marker","entitlements":[{"type":"TEST_ACCESS","resourceId":"three-kingdoms-core","durationDays":null}]}'::jsonb,
            100, 'CNY', 'CREATED', ${NOW}, '2026-09-21T12:00:00.000Z', null)
      `;
      await sql`
        update orders set status = 'PENDING_PAYMENT'
        where id = 'gate13-f2-order-paid'
      `;
      await sql`
        update orders set status = 'PAID', paid_at = ${NOW}
        where id = 'gate13-f2-order-paid'
      `;
      await sql`
        insert into payment_attempts (
          id, order_id, provider, provider_transaction_id, status, created_at, completed_at
        ) values (
          'gate13-f2-payment', 'gate13-f2-order-paid', 'mock',
          'provider-transaction-must-not-export', 'PENDING', ${NOW}, null
        )
      `;
      await sql`
        update payment_attempts set status = 'COMPLETED', completed_at = ${NOW}
        where id = 'gate13-f2-payment'
      `;
      await sql`
        insert into reward_ledger (
          id, owner_id, kind, amount, reason, source_type, source_id,
          idempotency_key, reverses_entry_id, created_at
        ) values
          ('gate13-f2-reward', ${primaryUserId}, 'EARN', 10, 'qualified referral fixture',
            'REFERRAL', ${referralId}, 'gate13-f2-reward-request', null, ${NOW}),
          ('gate13-f2-other-reward', ${unrelatedUserId}, 'EARN', 20,
            'other-user-private-marker', 'OFFICIAL_GIFT', 'other-source',
            'gate13-f2-other-reward-request', null, ${NOW})
      `;
      await sql`
        insert into entitlements (
          id, owner_id, product_id, type, resource_id, starts_at, expires_at,
          source_type, source_id, revoked_at, created_at
        ) values (
          'gate13-f2-entitlement', ${primaryUserId}, 'gate13-f2-product', 'TEST_ACCESS',
          'three-kingdoms-core', ${NOW}, null, 'ORDER', 'gate13-f2-order-paid', null, ${NOW}
        )
      `;
      await sql`
        insert into analytics_events (
          id, name, user_id, anonymous_id, world_id, test_id, version,
          share_id, dedupe_key, occurred_at
        ) values
          ('gate13-f2-analytics-user', 'result_viewed', ${primaryUserId}, null,
            'three-kingdoms', 'three-kingdoms-core', 'test-v7', null,
            'gate13-f2-analytics-user-dedupe', ${NOW}),
          ('gate13-f2-analytics-claimed', 'identity_claimed', null, ${claimedAnonymousId},
            'three-kingdoms', 'three-kingdoms-core', 'test-v7', null,
            'gate13-f2-analytics-claimed-dedupe', ${NOW}),
          ('gate13-f2-analytics-share', 'share_opened', null, null,
            'three-kingdoms', 'three-kingdoms-core', 'test-v7', ${shareId},
            'gate13-f2-analytics-share-dedupe', ${NOW}),
          ('gate13-f2-analytics-other', 'result_viewed', ${unrelatedUserId}, null,
            'other-user-private-marker', null, null, null,
            'gate13-f2-analytics-other-dedupe', ${NOW})
      `;
    });

    const exportService = createUserDataExportService({
      reader: db.cloud.dataExport,
      now: () => NOW,
    });
    const exported = await exportService.exportFor({ userId: primaryUserId });
    expect(exported.document.schemaVersion).toBe(2);
    expect(exported.document.data.webCredentialProfiles).toEqual([
      expect.objectContaining({ loginName: 'gate13.f2.primary', displayName: 'F2 主账号' }),
    ]);
    expect(exported.document.data.analyticsEvents).toHaveLength(3);
    expect(exported.document.data.paymentMetadata).toEqual([
      expect.objectContaining({ orderId: 'gate13-f2-order-paid', status: 'COMPLETED' }),
    ]);
    expect(exported.document.data.rewardLedger).toEqual([
      expect.objectContaining({
        id: 'gate13-f2-reward',
        sourceType: 'REFERRAL',
        sourceId: referralId,
      }),
    ]);
    expect(exported.serialized).toContain('primary-only-marker');
    expect(exported.serialized).not.toContain('other-user-private-marker');
    expect(exported.serialized).not.toContain('provider-transaction-must-not-export');
    expect(exported.serialized).not.toContain('Gate13-F2-Primary-Pass');
    expect(exported.serialized).not.toContain(primary.recoveryKey);

    const storedSecrets = await db.sql`
      select password_hash, password_salt, recovery_hash, recovery_salt
      from web_credentials where login_name_normalized = 'gate13.f2.primary'
    `;
    for (const secret of Object.values(storedSecrets[0] ?? {})) {
      expect(exported.serialized).not.toContain(String(secret));
    }

    const lifecycle = createAccountLifecycleService({
      persistence: db.cloud.accountLifecycle,
      authority: provider,
      now: () => NOW,
    });
    const deleted = await lifecycle.requestDeletion({
      rawSessionToken: primary.rawSessionToken,
      idempotencyKey: 'gate13-f2-delete-request-0001',
    });
    expect(deleted).toMatchObject({
      outcome: 'deleted',
      deletedAttemptCount: 1,
      deletedResultSnapshotCount: 1,
      revokedSessionCount: 2,
    });
    await expect(provider.resolve(primary.rawSessionToken)).resolves.toBeNull();
    await expect(provider.resolve(secondPrimarySession.rawSessionToken)).resolves.toBeNull();
    await expect(
      lifecycle.requestDeletion({
        rawSessionToken: primary.rawSessionToken,
        idempotencyKey: 'gate13-f2-delete-request-0001',
      }),
    ).resolves.toMatchObject({ outcome: 'already_deleted' });
    await expect(exportService.exportFor({ userId: primaryUserId })).rejects.toMatchObject({
      code: 'ACCOUNT_UNAVAILABLE',
    });

    const deletionState = await db.sql`
      select
        (select status from users where id = ${primaryUserId}) as "userStatus",
        (select count(*)::int from web_credentials credential
          join auth_identities identity on identity.id = credential.auth_identity_id
          where identity.user_id = ${primaryUserId}) as "webCredentialCount",
        (select count(*)::int from auth_session_credentials where user_id = ${primaryUserId})
          as "sessionCount",
        (select count(*)::int from identity_claims where target_user_id = ${primaryUserId})
          as "claimCount",
        (select count(*)::int from anonymous_identities where id = ${claimedAnonymousId})
          as "claimedGuestCount",
        (select count(*)::int from test_attempts where user_id = ${primaryUserId})
          as "attemptCount",
        (select count(*)::int from result_snapshots where id = ${resultId})
          as "resultCount",
        (select count(*)::int from profile_snapshots where owner_id = ${primaryUserId})
          as "profileCount",
        (select count(*)::int from share_links where owner_id = ${primaryUserId})
          as "shareCount",
        (select count(*)::int from referral_attributions where inviter_id = ${primaryUserId})
          as "referralCount",
        (select count(*)::int from share_links where id = ${shareId} and revoked_at is not null)
          as "revokedShareAuditCount",
        (select count(*)::int from referral_attributions
          where id = ${referralId} and redacted_at is not null)
          as "redactedReferralAuditCount",
        (select count(*)::int from analytics_events where user_id = ${primaryUserId})
          as "analyticsCount",
        (select count(*)::int from reward_ledger where owner_id = ${primaryUserId})
          as "rewardCount",
        (select count(*)::int from payment_attempts where order_id = 'gate13-f2-order-paid')
          as "paymentCount",
        (select count(*)::int from account_deletion_requests where user_id = ${primaryUserId})
          as "deletionAuditCount"
    `;
    expect(deletionState[0]).toMatchObject({
      userStatus: 'deleted',
      webCredentialCount: 0,
      sessionCount: 0,
      claimCount: 0,
      claimedGuestCount: 0,
      attemptCount: 0,
      resultCount: 0,
      profileCount: 0,
      shareCount: 0,
      referralCount: 0,
      revokedShareAuditCount: 1,
      redactedReferralAuditCount: 1,
      analyticsCount: 0,
      rewardCount: 1,
      paymentCount: 1,
      deletionAuditCount: 1,
    });
    const retainedCommercial = await db.sql`
      select id, status from orders where buyer_id = ${primaryUserId} order by id
    `;
    expect(retainedCommercial).toEqual([
      { id: 'gate13-f2-order-open', status: 'CANCELLED' },
      { id: 'gate13-f2-order-paid', status: 'PAID' },
    ]);
    const retainedIdentity = await db.sql`
      select provider_subject as "providerSubject", disabled_at as "disabledAt"
      from auth_identities where id = ${primary.principal.authIdentityId}
    `;
    expect(retainedIdentity[0]?.providerSubject).toMatch(/^deleted-[a-f0-9]{64}$/);
    expect(retainedIdentity[0]?.disabledAt).not.toBeNull();
    const retainedEntitlement = await db.sql`
      select revoked_at as "revokedAt" from entitlements where id = 'gate13-f2-entitlement'
    `;
    expect(retainedEntitlement[0]?.revokedAt).not.toBeNull();
    const retainedAttributionAudit = await db.sql`
      select referral.source_share_id as "sourceShareId",
        referral.inviter_id as "inviterId", referral.invitee_id as "inviteeId",
        referral.qualifying_attempt_id as "qualifyingAttemptId",
        share.owner_id as "shareOwnerId", share.anonymous_owner_id as "shareAnonymousOwnerId",
        share.source_result_id as "shareSourceResultId",
        share.source_profile_id as "shareSourceProfileId"
      from referral_attributions referral
      join share_links share on share.id = referral.source_share_id
      where referral.id = ${referralId}
    `;
    expect(retainedAttributionAudit[0]).toMatchObject({
      sourceShareId: shareId,
      inviterId: null,
      inviteeId: unrelatedUserId,
      qualifyingAttemptId: referralAttemptId,
      shareOwnerId: null,
      shareAnonymousOwnerId: null,
      shareSourceResultId: null,
      shareSourceProfileId: null,
    });
    await expect(
      db.growth.unitOfWork.run((tx) => tx.shares.findByCode('P'.repeat(43))),
    ).resolves.toBeUndefined();
    await expect(
      db.growth.unitOfWork.run((tx) => tx.referrals.listForReconciliation(unrelatedUserId)),
    ).resolves.toEqual([]);

    const unrelatedExport = await exportService.exportFor({ userId: unrelatedUserId });
    expect(unrelatedExport.serialized).toContain('gate13.f2.other');
    expect(unrelatedExport.serialized).toContain('other-user-private-marker');
    expect(unrelatedExport.serialized).not.toContain('gate13.f2.primary');
  }, 45_000);
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';

const postgresSuite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
const NOW = '2026-09-09T10:00:00.000Z';

postgresSuite.sequential('Gate 11 real PostgreSQL release hardening', () => {
  let db: Gate6Database;

  beforeAll(async () => {
    db = await openGate6Database();
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  it('reports core/growth/schema health independently and at the required migration', async () => {
    await expect(db.cloud.ping()).resolves.toBeUndefined();
    await expect(db.growth.ping()).resolves.toBeUndefined();
    await expect(db.cloud.schemaCompatibility()).resolves.toMatchObject({
      compatible: true,
      requiredMigrationTag: '0017_gate14a_admin_governance',
      requiredMigrationTimestamp: 1790899200000,
      currentMigrationTimestamp: 1790899200000,
      appliedMigrationCount: 18,
    });
  });

  it('deletes lifecycle data in one transaction while retaining deidentified ledger audit and user B', async () => {
    await db.sql.begin(async (sql) => {
      await sql`
        insert into users (id, status, created_at) values
          ('gate11-user-a', 'active', ${NOW}),
          ('gate11-user-b', 'active', ${NOW})
      `;
      await sql`
        insert into auth_identities (
          id, user_id, provider, provider_subject, verified_at, created_at, disabled_at
        ) values
          ('gate11-identity-a', 'gate11-user-a', 'wechat', 'gate11-openid-a', ${NOW}, ${NOW}, null),
          ('gate11-identity-b', 'gate11-user-b', 'wechat', 'gate11-openid-b', ${NOW}, ${NOW}, null)
      `;
      await sql`
        insert into auth_session_credentials (
          id, user_id, auth_identity_id, token_hash, token_hash_key_version,
          created_at, expires_at, revoked_at
        ) values
          ('gate11-session-a1', 'gate11-user-a', 'gate11-identity-a', 'gate11-token-hash-a1', 'v1', ${NOW}, '2026-10-09T10:00:00.000Z', null),
          ('gate11-session-a2', 'gate11-user-a', 'gate11-identity-a', 'gate11-token-hash-a2', 'v1', ${NOW}, '2026-10-09T10:00:00.000Z', null),
          ('gate11-session-b1', 'gate11-user-b', 'gate11-identity-b', 'gate11-token-hash-b1', 'v1', ${NOW}, '2026-10-09T10:00:00.000Z', null)
      `;
      await sql`
        insert into anonymous_identities (id, status, created_at, last_seen_at, expires_at)
        values ('gate11-anonymous-a', 'claimed', '2026-09-09T09:00:00.000Z', ${NOW}, '2026-10-09T09:00:00.000Z')
      `;
      await sql`
        insert into identity_claims (
          id, anonymous_identity_id, target_user_id, idempotency_key,
          request_fingerprint, claimed_attempt_count, completed_at
        ) values (
          'gate11-claim-a', 'gate11-anonymous-a', 'gate11-user-a',
          'gate11-claim-request-a', 'sha256:gate11-claim-a', 1, ${NOW}
        )
      `;
      await sql`
        insert into identity_claim_requests (
          target_user_id, idempotency_key, claim_id, anonymous_identity_id,
          request_fingerprint, created_at
        ) values (
          'gate11-user-a', 'gate11-claim-request-a', 'gate11-claim-a',
          'gate11-anonymous-a', 'sha256:gate11-claim-a', ${NOW}
        )
      `;
      await sql`
        insert into test_attempts (
          id, world_id, test_id, test_version, model_version, result_template_version,
          anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
          status, locale, started_at, completed_at
        ) values
          ('gate11-attempt-a', 'world-a', 'test-a', 'test-v1', 'model-v1', 'template-v1', null, 'gate11-user-a', 'gate11-anonymous-a', 'gate11-claim-a', 'in_progress', 'zh-CN', ${NOW}, null),
          ('gate11-attempt-b', 'world-b', 'test-b', 'test-v1', 'model-v1', 'template-v1', null, 'gate11-user-b', null, null, 'in_progress', 'zh-CN', ${NOW}, null)
      `;
      await sql`
        insert into answers (id, attempt_id, question_id, option_id, answered_at) values
          ('gate11-answer-a', 'gate11-attempt-a', 'question-a', 'option-a', ${NOW}),
          ('gate11-answer-b', 'gate11-attempt-b', 'question-b', 'option-b', ${NOW})
      `;
      await sql`
        update test_attempts set status = 'completed', completed_at = ${NOW}
        where id in ('gate11-attempt-a', 'gate11-attempt-b')
      `;
      await sql`
        insert into result_snapshots (
          id, schema_version, attempt_id, test_version, model_version,
          result_template_version, answer_set_digest, raw_dimension_scores,
          normalized_dimension_scores, local_dimension_scores, top_matches,
          final_character_id, match_score, result_content_snapshot,
          supersedes_result_snapshot_id, created_at
        ) values
          ('gate11-result-a', 1, 'gate11-attempt-a', 'test-v1', 'model-v1', 'template-v1', 'sha256:answer-a', '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '[]'::jsonb, 'character-a', 91, '{}'::jsonb, null, ${NOW}),
          ('gate11-result-b', 1, 'gate11-attempt-b', 'test-v1', 'model-v1', 'template-v1', 'sha256:answer-b', '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '[]'::jsonb, 'character-b', 87, '{}'::jsonb, null, ${NOW})
      `;
      await sql`
        insert into profile_snapshots (
          id, owner_id, anonymous_owner_id, profile_version, source_fingerprint, data, generated_at
        ) values
          ('gate11-profile-a', 'gate11-user-a', null, 'STAGE_PROFILE_V2', 'sha256:profile-a', '{"profileVersion":"STAGE_PROFILE_V2"}'::jsonb, ${NOW}),
          ('gate11-profile-b', 'gate11-user-b', null, 'STAGE_PROFILE_V2', 'sha256:profile-b', '{"profileVersion":"STAGE_PROFILE_V2"}'::jsonb, ${NOW})
      `;
      await sql`
        insert into profile_sources (profile_id, result_id) values
          ('gate11-profile-a', 'gate11-result-a'),
          ('gate11-profile-b', 'gate11-result-b')
      `;
      await sql`
        insert into share_links (
          id, public_code, owner_id, anonymous_owner_id, request_id, fingerprint,
          snapshot, source_result_id, source_profile_id, created_at
        ) values (
          'gate11-share-a', ${'A'.repeat(43)}, 'gate11-user-a', null,
          'gate11-share-request-a', 'sha256:share-a',
          '{"kind":"RESULT","schemaVersion":1}'::jsonb,
          'gate11-result-a', null, ${NOW}
        )
      `;
      await sql`
        insert into analytics_events (
          id, name, user_id, anonymous_id, world_id, test_id, version,
          share_id, dedupe_key, occurred_at
        ) values (
          'gate11-analytics-a', 'result_viewed', 'gate11-user-a', null,
          'world-a', 'test-a', 'v1', 'gate11-share-a', 'gate11-analytics-dedupe-a', ${NOW}
        )
      `;
      await sql`
        insert into reward_ledger (
          id, owner_id, kind, amount, reason, source_type, source_id,
          idempotency_key, reverses_entry_id, created_at
        ) values (
          'gate11-ledger-a', 'gate11-user-a', 'EARN', 5, 'isolated lifecycle test',
          'OFFICIAL_GIFT', 'gate11-gift-a', 'gate11-ledger-request-a', null, ${NOW}
        )
      `;
      await sql`
        insert into products (
          id, type, title, description, price_cents, currency, status,
          entitlements, availability, energy_cost, membership_included,
          local_test_only, revision, created_at, updated_at
        ) values (
          'gate11-product-a', 'REPORT_ACCESS', 'Gate 11 local product',
          'Synthetic lifecycle integration fixture', 0, 'CNY', 'ACTIVE',
          '[{"type":"REPORT_ACCESS","resourceId":"gate11-report-a"}]'::jsonb,
          'FREE', null, false, true, 1, ${NOW}, ${NOW}
        )
      `;
      await sql`
        insert into orders (
          id, buyer_id, product_id, offer_id, request_id, fingerprint,
          product_snapshot, amount_cents, currency, status, created_at,
          expires_at, paid_at
        ) values (
          'gate11-order-a', 'gate11-user-a', 'gate11-product-a', null,
          'gate11-order-request-a', 'sha256:gate11-order-a',
          '{"id":"gate11-product-a","currency":"CNY"}'::jsonb,
          0, 'CNY', 'CREATED', ${NOW}, '2026-09-10T10:00:00.000Z', null
        )
      `;
      await sql`
        insert into entitlements (
          id, owner_id, product_id, type, resource_id, starts_at, expires_at,
          source_type, source_id, revoked_at, created_at
        ) values (
          'gate11-entitlement-a', 'gate11-user-a', 'gate11-product-a',
          'REPORT_ACCESS', 'gate11-report-a', ${NOW}, null,
          'CAMPAIGN', 'gate11-campaign-a', null, ${NOW}
        )
      `;
    });

    await expect(db.sql`delete from result_snapshots where id = 'gate11-result-b'`).rejects.toThrow(
      /immutable/i,
    );

    const receipt = await db.cloud.accountLifecycle.deleteAccount({
      userId: 'gate11-user-a',
      authIdentityId: 'gate11-identity-a',
      provider: 'wechat',
      authorityTokenHash: 'gate11-token-hash-a1',
      idempotencyKey: 'gate11-delete-request-a',
      requestFingerprint: 'sha256:gate11-delete-fingerprint-a',
      requestedAt: NOW,
    });
    expect(receipt).toMatchObject({
      state: 'ACCOUNT_DELETED',
      outcome: 'deleted',
      deletedAttemptCount: 1,
      deletedResultSnapshotCount: 1,
      revokedSessionCount: 2,
    });
    await expect(
      db.cloud.accountLifecycle.findCompletedDeletion({
        authorityTokenHashes: ['gate11-token-hash-a1'],
        idempotencyKey: 'gate11-delete-request-a',
      }),
    ).resolves.toMatchObject({ outcome: 'already_deleted' });

    const rows = await db.sql`
      select
        (select status from users where id = 'gate11-user-a') as "deletedUserStatus",
        (select count(*)::int from auth_session_credentials where user_id = 'gate11-user-a') as "deletedSessions",
        (select count(*)::int from test_attempts where user_id = 'gate11-user-a') as "deletedAttempts",
        (select count(*)::int from answers where attempt_id = 'gate11-attempt-a') as "deletedAnswers",
        (select count(*)::int from result_snapshots where id = 'gate11-result-a') as "deletedResults",
        (select count(*)::int from profile_snapshots where owner_id = 'gate11-user-a') as "deletedProfiles",
        (select count(*)::int from share_links where owner_id = 'gate11-user-a') as "deletedShares",
        (select count(*)::int from identity_claims where target_user_id = 'gate11-user-a') as "deletedClaims",
        (select count(*)::int from anonymous_identities where id = 'gate11-anonymous-a') as "deletedClaimedGuests",
        (select count(*)::int from analytics_events where user_id = 'gate11-user-a') as "deletedAnalytics",
        (select count(*)::int from reward_ledger where owner_id = 'gate11-user-a') as "retainedLedgerRows",
        (select status from orders where id = 'gate11-order-a') as "retainedOrderStatus",
        (select revoked_at is not null from entitlements where id = 'gate11-entitlement-a') as "entitlementRevoked",
        (select count(*)::int from result_snapshots where id = 'gate11-result-b') as "preservedUserBResults",
        (select count(*)::int from auth_session_credentials where user_id = 'gate11-user-b') as "preservedUserBSessions",
        (select provider_subject from auth_identities where id = 'gate11-identity-a') as "detachedProviderSubject",
        (select disabled_at is not null from auth_identities where id = 'gate11-identity-a') as "identityDisabled"
    `;
    expect(rows[0]).toMatchObject({
      deletedUserStatus: 'deleted',
      deletedSessions: 0,
      deletedAttempts: 0,
      deletedAnswers: 0,
      deletedResults: 0,
      deletedProfiles: 0,
      deletedShares: 0,
      deletedClaims: 0,
      deletedClaimedGuests: 0,
      deletedAnalytics: 0,
      retainedLedgerRows: 1,
      retainedOrderStatus: 'CANCELLED',
      entitlementRevoked: true,
      preservedUserBResults: 1,
      preservedUserBSessions: 1,
      identityDisabled: true,
    });
    expect(rows[0]?.detachedProviderSubject).not.toBe('gate11-openid-a');
  });
});

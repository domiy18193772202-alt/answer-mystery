import type {
  ExportedAccountLifecycleMetadata,
  ExportedAnalyticsEvent,
  ExportedAnswer,
  ExportedAttempt,
  ExportedAuthIdentityMetadata,
  ExportedAuthSessionMetadata,
  ExportedClaimMetadata,
  ExportedEntitlement,
  ExportedOrder,
  ExportedPaymentMetadata,
  ExportedProfileSnapshot,
  ExportedProfileSource,
  ExportedReferral,
  ExportedRewardLedgerEntry,
  ExportedResultSnapshot,
  ExportedShare,
  ExportedWebCredentialProfile,
  UserDataExportReader,
} from '@answer-mystery/domain/cloud-identity';
import type { Sql, TransactionSql } from 'postgres';
import { throwPostgresPersistenceError } from './repositories';

type QueryRow = Readonly<Record<string, unknown>>;

function normalizeInstant(value: unknown): string | null {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.valueOf())) throw new Error('PostgreSQL returned an invalid timestamp');
  return date.toISOString();
}

function normalizeRows<T>(rows: readonly QueryRow[], instantKeys: readonly string[]): readonly T[] {
  return rows.map((row) => {
    const normalized = { ...row };
    for (const key of instantKeys) normalized[key] = normalizeInstant(row[key]);
    return normalized as unknown as T;
  });
}

async function readInTransaction(sql: Sql | TransactionSql, userId: string, limit: number) {
  const accountRows = await sql<QueryRow[]>`
    select status, created_at as "createdAt"
    from users
    where id = ${userId} and status = 'active'
    limit 1
  `;
  if (!accountRows[0]) return undefined;

  const authIdentityRows = await sql<QueryRow[]>`
    select provider, verified_at as "verifiedAt", created_at as "createdAt",
      disabled_at as "disabledAt"
    from auth_identities
    where user_id = ${userId}
    order by created_at, id
    limit ${limit}
  `;
  const authSessionRows = await sql<QueryRow[]>`
    select created_at as "createdAt", expires_at as "expiresAt", revoked_at as "revokedAt"
    from auth_session_credentials
    where user_id = ${userId}
    order by created_at, id
    limit ${limit}
  `;
  const webCredentialRows = await sql<QueryRow[]>`
    select credential.login_name_normalized as "loginName",
      credential.display_name as "displayName", credential.created_at as "createdAt",
      credential.updated_at as "updatedAt"
    from web_credentials credential
    join auth_identities identity on identity.id = credential.auth_identity_id
    where identity.user_id = ${userId}
    order by credential.created_at, credential.id
    limit ${limit}
  `;
  const claimRows = await sql<QueryRow[]>`
    select claimed_attempt_count as "claimedAttemptCount", completed_at as "completedAt"
    from identity_claims
    where target_user_id = ${userId}
    order by completed_at, id
    limit ${limit}
  `;
  const attemptRows = await sql<QueryRow[]>`
    select id, world_id as "worldId", test_id as "testId", test_version as "testVersion",
      model_version as "modelVersion", result_template_version as "resultTemplateVersion",
      gender_preference as "genderPreference", status, locale, started_at as "startedAt",
      completed_at as "completedAt"
    from test_attempts
    where user_id = ${userId}
    order by started_at, id
    limit ${limit}
  `;
  const answerRows = await sql<QueryRow[]>`
    select answer.id, answer.attempt_id as "attemptId", answer.question_id as "questionId",
      answer.option_id as "optionId", answer.response,
      answer.presentation_snapshot as "presentationSnapshot", answer.answered_at as "answeredAt"
    from answers answer
    join test_attempts attempt on attempt.id = answer.attempt_id
    where attempt.user_id = ${userId}
    order by answer.answered_at, answer.id
    limit ${limit}
  `;
  const resultRows = await sql<QueryRow[]>`
    select result.schema_version as "schemaVersion", result.id,
      result.attempt_id as "attemptId", result.test_version as "testVersion",
      result.model_version as "modelVersion",
      result.result_template_version as "resultTemplateVersion",
      result.raw_dimension_scores as "rawDimensionScores",
      result.normalized_dimension_scores as "normalizedDimensionScores",
      result.local_dimension_scores as "localDimensionScores", result.top_matches as "topMatches",
      result.final_character_id as "finalCharacterId", result.match_score as "matchScore",
      result.result_content_snapshot as "resultContentSnapshot",
      result.supersedes_result_snapshot_id as "supersedesResultSnapshotId",
      result.created_at as "createdAt"
    from result_snapshots result
    join test_attempts attempt on attempt.id = result.attempt_id
    where attempt.user_id = ${userId}
    order by result.created_at, result.id
    limit ${limit}
  `;
  const profileRows = await sql<QueryRow[]>`
    select profile.id, profile.profile_version as "profileVersion", profile.data,
      profile.generated_at as "generatedAt"
    from profile_snapshots profile
    where profile.owner_id = ${userId}
      or exists (
        select 1 from identity_claims claim
        where claim.target_user_id = ${userId}
          and claim.anonymous_identity_id = profile.anonymous_owner_id
      )
    order by profile.generated_at, profile.id
    limit ${limit}
  `;
  const profileSourceRows = await sql<QueryRow[]>`
    select source.profile_id as "profileId", source.result_id as "resultId"
    from profile_sources source
    join profile_snapshots profile on profile.id = source.profile_id
    where profile.owner_id = ${userId}
      or exists (
        select 1 from identity_claims claim
        where claim.target_user_id = ${userId}
          and claim.anonymous_identity_id = profile.anonymous_owner_id
      )
    order by source.profile_id, source.result_id
    limit ${limit}
  `;
  const shareRows = await sql<QueryRow[]>`
    select share.id, share.public_code as "publicCode", share.snapshot,
      share.source_result_id as "sourceResultId", share.source_profile_id as "sourceProfileId",
      share.created_at as "createdAt"
    from share_links share
    where share.owner_id = ${userId}
      or exists (
        select 1 from identity_claims claim
        where claim.target_user_id = ${userId}
          and claim.anonymous_identity_id = share.anonymous_owner_id
      )
    order by share.created_at, share.id
    limit ${limit}
  `;
  const referralRows = await sql<QueryRow[]>`
    select referral.id,
      case
        when (
          referral.inviter_id = ${userId}
          or share.owner_id = ${userId}
          or exists (
            select 1 from identity_claims claim
            where claim.target_user_id = ${userId}
              and claim.anonymous_identity_id = share.anonymous_owner_id
          )
        ) and (
          referral.invitee_id = ${userId}
          or exists (
            select 1 from identity_claims claim
            where claim.target_user_id = ${userId}
              and claim.anonymous_identity_id = referral.invitee_anonymous_id
          )
        ) then 'BOTH'
        when referral.inviter_id = ${userId}
          or share.owner_id = ${userId}
          or exists (
            select 1 from identity_claims claim
            where claim.target_user_id = ${userId}
              and claim.anonymous_identity_id = share.anonymous_owner_id
          ) then 'INVITER'
        else 'INVITEE'
      end as relationship,
      case
        when share.owner_id = ${userId}
          or exists (
            select 1 from identity_claims claim
            where claim.target_user_id = ${userId}
              and claim.anonymous_identity_id = share.anonymous_owner_id
          )
        then referral.source_share_id
        else null
      end as "sourceShareId",
      referral.status,
      referral.attributed_at as "attributedAt", referral.qualified_at as "qualifiedAt",
      case
        when qualifying_attempt.user_id = ${userId}
          or exists (
            select 1 from identity_claims claim
            where claim.target_user_id = ${userId}
              and claim.anonymous_identity_id = qualifying_attempt.anonymous_identity_id
          )
        then referral.qualifying_attempt_id
        else null
      end as "qualifyingAttemptId"
    from referral_attributions referral
    join share_links share on share.id = referral.source_share_id
    left join test_attempts qualifying_attempt
      on qualifying_attempt.id = referral.qualifying_attempt_id
    where referral.inviter_id = ${userId}
      or referral.invitee_id = ${userId}
      or share.owner_id = ${userId}
      or exists (
        select 1 from identity_claims claim
        where claim.target_user_id = ${userId}
          and (
            claim.anonymous_identity_id = referral.invitee_anonymous_id
            or claim.anonymous_identity_id = share.anonymous_owner_id
          )
      )
    order by referral.attributed_at, referral.id
    limit ${limit}
  `;
  const orderRows = await sql<QueryRow[]>`
    select id, product_id as "productId", offer_id as "offerId",
      product_snapshot as "productSnapshot", amount_cents as "amountCents", currency, status,
      created_at as "createdAt", expires_at as "expiresAt", paid_at as "paidAt"
    from orders
    where buyer_id = ${userId}
    order by created_at, id
    limit ${limit}
  `;
  const paymentRows = await sql<QueryRow[]>`
    select payment.order_id as "orderId", payment.provider, payment.status,
      payment.created_at as "createdAt", payment.completed_at as "completedAt"
    from payment_attempts payment
    join orders customer_order on customer_order.id = payment.order_id
    where customer_order.buyer_id = ${userId}
    order by payment.created_at, payment.id
    limit ${limit}
  `;
  const rewardRows = await sql<QueryRow[]>`
    select id, kind, amount, reason, source_type as "sourceType", source_id as "sourceId",
      reverses_entry_id as "reversesEntryId", created_at as "createdAt"
    from reward_ledger
    where owner_id = ${userId}
    order by created_at, id
    limit ${limit}
  `;
  const entitlementRows = await sql<QueryRow[]>`
    select id, product_id as "productId", type, resource_id as "resourceId",
      starts_at as "startsAt", expires_at as "expiresAt", source_type as "sourceType",
      revoked_at as "revokedAt", created_at as "createdAt"
    from entitlements
    where owner_id = ${userId}
    order by created_at, id
    limit ${limit}
  `;
  const lifecycleRows = await sql<QueryRow[]>`
    select status, requested_at as "requestedAt", completed_at as "completedAt",
      deleted_attempt_count as "deletedAttemptCount",
      deleted_result_snapshot_count as "deletedResultSnapshotCount",
      revoked_session_count as "revokedSessionCount"
    from account_deletion_requests
    where user_id = ${userId}
    order by requested_at, id
    limit ${limit}
  `;
  const analyticsRows = await sql<QueryRow[]>`
    select event.id, event.name, event.world_id as "worldId", event.test_id as "testId",
      event.version, event.occurred_at as "occurredAt"
    from analytics_events event
    where event.user_id = ${userId}
      or exists (
        select 1 from identity_claims claim
        where claim.target_user_id = ${userId}
          and claim.anonymous_identity_id = event.anonymous_id
      )
      or exists (
        select 1 from share_links share
        where share.id = event.share_id
          and (
            share.owner_id = ${userId}
            or exists (
              select 1 from identity_claims claim
              where claim.target_user_id = ${userId}
                and claim.anonymous_identity_id = share.anonymous_owner_id
            )
          )
      )
    order by event.occurred_at, event.id
    limit ${limit}
  `;

  const account = normalizeRows<{ readonly status: 'active'; readonly createdAt: string }>(
    accountRows,
    ['createdAt'],
  )[0]!;
  return {
    account,
    authIdentities: normalizeRows<ExportedAuthIdentityMetadata>(authIdentityRows, [
      'verifiedAt',
      'createdAt',
      'disabledAt',
    ]),
    authSessions: normalizeRows<ExportedAuthSessionMetadata>(authSessionRows, [
      'createdAt',
      'expiresAt',
      'revokedAt',
    ]),
    webCredentialProfiles: normalizeRows<ExportedWebCredentialProfile>(webCredentialRows, [
      'createdAt',
      'updatedAt',
    ]),
    claims: normalizeRows<ExportedClaimMetadata>(claimRows, ['completedAt']),
    attempts: normalizeRows<ExportedAttempt>(attemptRows, ['startedAt', 'completedAt']),
    answers: normalizeRows<ExportedAnswer>(answerRows, ['answeredAt']),
    resultSnapshots: normalizeRows<ExportedResultSnapshot>(resultRows, ['createdAt']),
    profileSnapshots: normalizeRows<ExportedProfileSnapshot>(profileRows, ['generatedAt']),
    profileSources: normalizeRows<ExportedProfileSource>(profileSourceRows, []),
    shares: normalizeRows<ExportedShare>(shareRows, ['createdAt']),
    referrals: normalizeRows<ExportedReferral>(referralRows, ['attributedAt', 'qualifiedAt']),
    analyticsEvents: normalizeRows<ExportedAnalyticsEvent>(analyticsRows, ['occurredAt']),
    orders: normalizeRows<ExportedOrder>(orderRows, ['createdAt', 'expiresAt', 'paidAt']),
    paymentMetadata: normalizeRows<ExportedPaymentMetadata>(paymentRows, [
      'createdAt',
      'completedAt',
    ]),
    rewardLedger: normalizeRows<ExportedRewardLedgerEntry>(rewardRows, ['createdAt']),
    entitlements: normalizeRows<ExportedEntitlement>(entitlementRows, [
      'startsAt',
      'expiresAt',
      'revokedAt',
      'createdAt',
    ]),
    accountLifecycle: normalizeRows<ExportedAccountLifecycleMetadata>(lifecycleRows, [
      'requestedAt',
      'completedAt',
    ]),
  };
}

export function createPostgresDataExportPersistence(client: Sql): UserDataExportReader {
  return {
    async readUserData(userId, { maximumRecordsPerCollection }) {
      try {
        return await client.begin(async (transaction) => {
          await transaction`set transaction isolation level repeatable read, read only`;
          return readInTransaction(transaction, userId, maximumRecordsPerCollection + 1);
        });
      } catch (error) {
        return throwPostgresPersistenceError(error);
      }
    },
  };
}

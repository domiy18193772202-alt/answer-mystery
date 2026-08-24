import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const utcTimestamp = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const anonymousIdentities = pgTable(
  'anonymous_identities',
  {
    id: text('id').primaryKey(),
    status: text('status').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    lastSeenAt: utcTimestamp('last_seen_at').notNull(),
    expiresAt: utcTimestamp('expires_at').notNull(),
  },
  (table) => [
    check(
      'anonymous_identities_status_check',
      sql`${table.status} in ('active', 'claimed', 'expired', 'revoked')`,
    ),
    check(
      'anonymous_identities_time_order_check',
      sql`${table.lastSeenAt} >= ${table.createdAt} and ${table.expiresAt} > ${table.createdAt}`,
    ),
    index('anonymous_identities_status_expires_idx').on(table.status, table.expiresAt),
  ],
);

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    status: text('status').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
  },
  (table) => [
    check('users_status_check', sql`${table.status} in ('active', 'disabled', 'deletion_pending')`),
  ],
);

export const authIdentities = pgTable(
  'auth_identities',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    provider: text('provider').notNull(),
    providerSubject: text('provider_subject').notNull(),
    verifiedAt: utcTimestamp('verified_at').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    disabledAt: utcTimestamp('disabled_at'),
  },
  (table) => [
    check('auth_identities_provider_check', sql`${table.provider} in ('mock', 'wechat', 'phone')`),
    uniqueIndex('auth_identities_provider_subject_uidx').on(table.provider, table.providerSubject),
    index('auth_identities_user_idx').on(table.userId),
  ],
);

export const guestSessionCredentials = pgTable(
  'guest_session_credentials',
  {
    id: text('id').primaryKey(),
    anonymousIdentityId: text('anonymous_identity_id')
      .notNull()
      .references(() => anonymousIdentities.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    tokenHash: text('token_hash').notNull(),
    tokenHashKeyVersion: text('token_hash_key_version').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    lastUsedAt: utcTimestamp('last_used_at').notNull(),
    expiresAt: utcTimestamp('expires_at').notNull(),
    revokedAt: utcTimestamp('revoked_at'),
  },
  (table) => [
    uniqueIndex('guest_session_credentials_token_hash_uidx').on(table.tokenHash),
    index('guest_session_credentials_anonymous_idx').on(table.anonymousIdentityId),
    index('guest_session_credentials_expiry_idx').on(table.expiresAt),
    check(
      'guest_session_credentials_time_order_check',
      sql`${table.lastUsedAt} >= ${table.createdAt} and ${table.expiresAt} > ${table.createdAt}`,
    ),
  ],
);

export const authSessionCredentials = pgTable(
  'auth_session_credentials',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    authIdentityId: text('auth_identity_id')
      .notNull()
      .references(() => authIdentities.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    tokenHash: text('token_hash').notNull(),
    tokenHashKeyVersion: text('token_hash_key_version').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    expiresAt: utcTimestamp('expires_at').notNull(),
    revokedAt: utcTimestamp('revoked_at'),
  },
  (table) => [
    uniqueIndex('auth_session_credentials_token_hash_uidx').on(table.tokenHash),
    index('auth_session_credentials_user_idx').on(table.userId),
    index('auth_session_credentials_expiry_idx').on(table.expiresAt),
    check(
      'auth_session_credentials_time_order_check',
      sql`${table.expiresAt} > ${table.createdAt}`,
    ),
  ],
);

export const identityClaims = pgTable(
  'identity_claims',
  {
    id: text('id').primaryKey(),
    anonymousIdentityId: text('anonymous_identity_id')
      .notNull()
      .references(() => anonymousIdentities.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    targetUserId: text('target_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    idempotencyKey: text('idempotency_key').notNull(),
    requestFingerprint: text('request_fingerprint').notNull(),
    claimedAttemptCount: integer('claimed_attempt_count').notNull(),
    completedAt: utcTimestamp('completed_at').notNull(),
  },
  (table) => [
    uniqueIndex('identity_claims_anonymous_identity_uidx').on(table.anonymousIdentityId),
    uniqueIndex('identity_claims_user_idempotency_uidx').on(
      table.targetUserId,
      table.idempotencyKey,
    ),
    index('identity_claims_target_user_idx').on(table.targetUserId),
    check('identity_claims_attempt_count_check', sql`${table.claimedAttemptCount} >= 0`),
  ],
);

export const identityClaimRequests = pgTable(
  'identity_claim_requests',
  {
    targetUserId: text('target_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    idempotencyKey: text('idempotency_key').notNull(),
    claimId: text('claim_id')
      .notNull()
      .references(() => identityClaims.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    anonymousIdentityId: text('anonymous_identity_id')
      .notNull()
      .references(() => anonymousIdentities.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    requestFingerprint: text('request_fingerprint').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'identity_claim_requests_pk',
      columns: [table.targetUserId, table.idempotencyKey],
    }),
    index('identity_claim_requests_claim_idx').on(table.claimId),
  ],
);

export const testAttempts = pgTable(
  'test_attempts',
  {
    id: text('id').primaryKey(),
    worldId: text('world_id').notNull(),
    testId: text('test_id').notNull(),
    testVersion: text('test_version').notNull(),
    modelVersion: text('model_version').notNull(),
    resultTemplateVersion: text('result_template_version').notNull(),
    anonymousIdentityId: text('anonymous_identity_id').references(() => anonymousIdentities.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    userId: text('user_id').references(() => users.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    originAnonymousIdentityId: text('origin_anonymous_identity_id').references(
      () => anonymousIdentities.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    ownershipClaimId: text('ownership_claim_id').references(() => identityClaims.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    status: text('status').notNull(),
    locale: text('locale').notNull(),
    startedAt: utcTimestamp('started_at').notNull(),
    completedAt: utcTimestamp('completed_at'),
  },
  (table) => [
    check(
      'test_attempts_status_check',
      sql`${table.status} in ('in_progress', 'completed', 'abandoned')`,
    ),
    check(
      'test_attempts_owner_xor_check',
      sql`(${table.anonymousIdentityId} is not null) <> (${table.userId} is not null)`,
    ),
    check(
      'test_attempts_completion_check',
      sql`(${table.status} = 'completed') = (${table.completedAt} is not null)`,
    ),
    check(
      'test_attempts_provenance_check',
      sql`(
        ${table.anonymousIdentityId} is not null
        and ${table.originAnonymousIdentityId} = ${table.anonymousIdentityId}
        and ${table.ownershipClaimId} is null
      ) or (
        ${table.userId} is not null
        and (
          (${table.originAnonymousIdentityId} is null and ${table.ownershipClaimId} is null)
          or (${table.originAnonymousIdentityId} is not null and ${table.ownershipClaimId} is not null)
        )
      )`,
    ),
    uniqueIndex('test_attempts_guest_active_uidx')
      .on(table.anonymousIdentityId, table.testId, table.testVersion)
      .where(sql`${table.status} = 'in_progress' and ${table.anonymousIdentityId} is not null`),
    uniqueIndex('test_attempts_user_active_uidx')
      .on(table.userId, table.testId, table.testVersion)
      .where(sql`${table.status} = 'in_progress' and ${table.userId} is not null`),
    index('test_attempts_guest_history_idx').on(
      table.anonymousIdentityId,
      table.testId,
      table.status,
      table.startedAt,
    ),
    index('test_attempts_user_history_idx').on(
      table.userId,
      table.testId,
      table.status,
      table.startedAt,
    ),
  ],
);

export const answers = pgTable(
  'answers',
  {
    id: text('id').primaryKey(),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => testAttempts.id, { onDelete: 'cascade', onUpdate: 'restrict' }),
    questionId: text('question_id').notNull(),
    optionId: text('option_id').notNull(),
    answeredAt: utcTimestamp('answered_at').notNull(),
  },
  (table) => [
    uniqueIndex('answers_attempt_question_uidx').on(table.attemptId, table.questionId),
    index('answers_attempt_idx').on(table.attemptId),
  ],
);

export const resultSnapshots = pgTable(
  'result_snapshots',
  {
    id: text('id').primaryKey(),
    schemaVersion: integer('schema_version').notNull(),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => testAttempts.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    testVersion: text('test_version').notNull(),
    modelVersion: text('model_version').notNull(),
    resultTemplateVersion: text('result_template_version').notNull(),
    answerSetDigest: text('answer_set_digest').notNull(),
    rawDimensionScores: jsonb('raw_dimension_scores').notNull().$type<unknown>(),
    normalizedDimensionScores: jsonb('normalized_dimension_scores').notNull().$type<unknown>(),
    localDimensionScores: jsonb('local_dimension_scores').notNull().$type<unknown>(),
    topMatches: jsonb('top_matches').notNull().$type<unknown>(),
    finalCharacterId: text('final_character_id').notNull(),
    matchScore: doublePrecision('match_score').notNull(),
    resultContentSnapshot: jsonb('result_content_snapshot').notNull().$type<unknown>(),
    supersedesResultSnapshotId: text('supersedes_result_snapshot_id').references(
      (): AnyPgColumn => resultSnapshots.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    createdAt: utcTimestamp('created_at').notNull(),
  },
  (table) => [
    check('result_snapshots_schema_version_check', sql`${table.schemaVersion} = 1`),
    check(
      'result_snapshots_match_score_check',
      sql`${table.matchScore} >= 0 and ${table.matchScore} <= 100`,
    ),
    uniqueIndex('result_snapshots_canonical_attempt_uidx')
      .on(table.attemptId)
      .where(sql`${table.supersedesResultSnapshotId} is null`),
    index('result_snapshots_attempt_idx').on(table.attemptId, table.createdAt),
    index('result_snapshots_character_idx').on(table.finalCharacterId),
  ],
);

export const gate3cSchema = {
  anonymousIdentities,
  users,
  authIdentities,
  guestSessionCredentials,
  authSessionCredentials,
  identityClaims,
  identityClaimRequests,
  testAttempts,
  answers,
  resultSnapshots,
};

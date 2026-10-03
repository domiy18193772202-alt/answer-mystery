import { sql } from 'drizzle-orm';
import type {
  GenderPreference,
  TypedResponse,
  QuestionPresentationSnapshot,
  WorldExperienceSpec,
  QuestionPresentationConfig,
  CharacterProfile,
  AssetSourceMetadata,
} from '@answer-mystery/domain';
import {
  boolean,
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
    check(
      'users_status_check',
      sql`${table.status} in ('active', 'disabled', 'deletion_requested', 'deletion_pending', 'deleted')`,
    ),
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
    check(
      'auth_identities_provider_check',
      sql`${table.provider} in ('mock', 'wechat', 'phone', 'web_credentials')`,
    ),
    uniqueIndex('auth_identities_provider_subject_uidx').on(table.provider, table.providerSubject),
    index('auth_identities_user_idx').on(table.userId),
  ],
);

export const localMockCredentials = pgTable(
  'local_mock_credentials',
  {
    id: text('id').primaryKey(),
    authIdentityId: text('auth_identity_id')
      .notNull()
      .references(() => authIdentities.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    loginNameNormalized: text('login_name_normalized').notNull(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    passwordSalt: text('password_salt').notNull(),
    passwordHashAlgorithm: text('password_hash_algorithm').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('local_mock_credentials_auth_identity_unique').on(table.authIdentityId),
    uniqueIndex('local_mock_credentials_login_name_unique').on(table.loginNameNormalized),
    check(
      'local_mock_credentials_login_name_check',
      sql`${table.loginNameNormalized} ~ '^[a-z0-9][a-z0-9._-]{2,31}$'`,
    ),
    check(
      'local_mock_credentials_display_name_check',
      sql`char_length(${table.displayName}) between 1 and 40`,
    ),
    check(
      'local_mock_credentials_hash_algorithm_check',
      sql`${table.passwordHashAlgorithm} = 'scrypt-v1'`,
    ),
    check(
      'local_mock_credentials_secret_material_check',
      sql`char_length(${table.passwordHash}) >= 40 and char_length(${table.passwordSalt}) >= 20`,
    ),
  ],
);

export const webCredentials = pgTable(
  'web_credentials',
  {
    id: text('id').primaryKey(),
    authIdentityId: text('auth_identity_id')
      .notNull()
      .references(() => authIdentities.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    loginNameNormalized: text('login_name_normalized').notNull(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    passwordSalt: text('password_salt').notNull(),
    passwordHashAlgorithm: text('password_hash_algorithm').notNull(),
    recoveryHash: text('recovery_hash').notNull(),
    recoverySalt: text('recovery_salt').notNull(),
    recoveryHashAlgorithm: text('recovery_hash_algorithm').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('web_credentials_auth_identity_unique').on(table.authIdentityId),
    uniqueIndex('web_credentials_login_name_unique').on(table.loginNameNormalized),
    check(
      'web_credentials_login_name_check',
      sql`${table.loginNameNormalized} ~ '^[a-z0-9][a-z0-9._-]{2,31}$'`,
    ),
    check(
      'web_credentials_display_name_check',
      sql`char_length(${table.displayName}) between 1 and 40`,
    ),
    check(
      'web_credentials_hash_algorithm_check',
      sql`${table.passwordHashAlgorithm} = 'scrypt-v2-hmac-sha256' and ${table.recoveryHashAlgorithm} = 'scrypt-v2-hmac-sha256'`,
    ),
    check(
      'web_credentials_secret_material_check',
      sql`char_length(${table.passwordHash}) >= 40 and char_length(${table.passwordSalt}) >= 20 and char_length(${table.recoveryHash}) >= 40 and char_length(${table.recoverySalt}) >= 20`,
    ),
    check('web_credentials_time_order_check', sql`${table.updatedAt} >= ${table.createdAt}`),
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

export const accountDeletionRequests = pgTable(
  'account_deletion_requests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    idempotencyKey: text('idempotency_key').notNull(),
    authorityTokenHash: text('authority_token_hash').notNull(),
    requestFingerprint: text('request_fingerprint').notNull(),
    status: text('status').notNull(),
    requestedAt: utcTimestamp('requested_at').notNull(),
    completedAt: utcTimestamp('completed_at'),
    deletedAttemptCount: integer('deleted_attempt_count').notNull(),
    deletedResultSnapshotCount: integer('deleted_result_snapshot_count').notNull(),
    revokedSessionCount: integer('revoked_session_count').notNull(),
  },
  (table) => [
    uniqueIndex('account_deletion_authority_request_uidx').on(
      table.authorityTokenHash,
      table.idempotencyKey,
    ),
    uniqueIndex('account_deletion_user_request_uidx').on(table.userId, table.idempotencyKey),
    index('account_deletion_status_idx').on(table.status, table.requestedAt),
    check(
      'account_deletion_status_check',
      sql`${table.status} in ('requested', 'pending', 'completed')`,
    ),
    check(
      'account_deletion_completion_check',
      sql`(${table.status} = 'completed') = (${table.completedAt} is not null)`,
    ),
    check(
      'account_deletion_counts_check',
      sql`${table.deletedAttemptCount} >= 0 and ${table.deletedResultSnapshotCount} >= 0 and ${table.revokedSessionCount} >= 0`,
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
    genderPreference: text('gender_preference').$type<GenderPreference>(),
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
    index('test_attempts_guest_completed_timeline_idx')
      .on(table.anonymousIdentityId, table.completedAt, table.id)
      .where(sql`${table.status} = 'completed' and ${table.anonymousIdentityId} is not null`),
    index('test_attempts_user_completed_timeline_idx')
      .on(table.userId, table.completedAt, table.id)
      .where(sql`${table.status} = 'completed' and ${table.userId} is not null`),
  ],
);

export const answers = pgTable(
  'answers',
  {
    response: jsonb('response').$type<TypedResponse>(),
    presentationSnapshot: jsonb('presentation_snapshot').$type<QuestionPresentationSnapshot>(),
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

export const rateLimitBuckets = pgTable(
  'rate_limit_buckets',
  {
    namespace: text('namespace').notNull(),
    keyHash: text('key_hash').notNull(),
    windowStartedAt: utcTimestamp('window_started_at').notNull(),
    expiresAt: utcTimestamp('expires_at').notNull(),
    requestCount: integer('request_count').notNull(),
  },
  (table) => [
    primaryKey({ name: 'rate_limit_buckets_pk', columns: [table.namespace, table.keyHash] }),
    check('rate_limit_key_hash_check', sql`${table.keyHash} ~ '^[a-f0-9]{64}$'`),
    check('rate_limit_time_check', sql`${table.expiresAt} > ${table.windowStartedAt}`),
    check('rate_limit_count_check', sql`${table.requestCount} > 0`),
    index('rate_limit_buckets_expiry_idx').on(table.namespace, table.expiresAt),
  ],
);

export const studioAdminUsers = pgTable(
  'studio_admin_users',
  {
    id: text('id').primaryKey(),
    displayName: text('display_name').notNull(),
    role: text('role').notNull(),
    status: text('status').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
  },
  (table) => [
    check(
      'studio_admin_users_role_check',
      sql`${table.role} in ('owner', 'admin', 'editor', 'analyst', 'finance', 'support', 'support_lead')`,
    ),
    check('studio_admin_users_status_check', sql`${table.status} in ('active', 'disabled')`),
    index('studio_admin_users_status_idx').on(table.status),
  ],
);

export const studioAdminSessions = pgTable(
  'studio_admin_sessions',
  {
    id: text('id').primaryKey(),
    adminUserId: text('admin_user_id')
      .notNull()
      .references(() => studioAdminUsers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    tokenHash: text('token_hash').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    expiresAt: utcTimestamp('expires_at').notNull(),
    revokedAt: utcTimestamp('revoked_at'),
  },
  (table) => [
    uniqueIndex('studio_admin_sessions_token_hash_uidx').on(table.tokenHash),
    index('studio_admin_sessions_user_idx').on(table.adminUserId),
    index('studio_admin_sessions_expiry_idx').on(table.expiresAt),
    check('studio_admin_sessions_time_check', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const studioAssets = pgTable(
  'studio_assets',
  {
    sourceMetadata: jsonb('source_metadata').$type<AssetSourceMetadata>(),
    id: text('id').primaryKey(),
    stableKey: text('stable_key').notNull(),
    kind: text('kind').notNull(),
    url: text('url').notNull(),
    alt: text('alt').notNull(),
    width: integer('width'),
    height: integer('height'),
    usage: text('usage').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    uniqueIndex('studio_assets_stable_key_uidx').on(table.stableKey),
    check(
      'studio_assets_kind_check',
      sql`${table.kind} in ('image', 'video', 'audio', 'document')`,
    ),
    check(
      'studio_assets_dimensions_check',
      sql`(${table.width} is null or ${table.width} > 0) and (${table.height} is null or ${table.height} > 0)`,
    ),
    check('studio_assets_revision_check', sql`${table.revision} > 0`),
  ],
);

export const studioWorlds = pgTable(
  'studio_worlds',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    shortDescription: text('short_description').notNull(),
    longDescription: text('long_description').notNull(),
    status: text('status').notNull(),
    themeKey: text('theme_key').notNull(),
    coverAsset: text('cover_asset'),
    heroAsset: text('hero_asset'),
    sortOrder: integer('sort_order').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    uniqueIndex('studio_worlds_slug_uidx').on(table.slug),
    check('studio_worlds_status_check', sql`${table.status} in ('draft', 'active', 'offline')`),
    check('studio_worlds_sort_order_check', sql`${table.sortOrder} >= 0`),
    check('studio_worlds_revision_check', sql`${table.revision} > 0`),
    index('studio_worlds_status_sort_idx').on(table.status, table.sortOrder),
  ],
);

export const studioTests = pgTable(
  'studio_tests',
  {
    experience: jsonb('experience').$type<WorldExperienceSpec>(),
    id: text('id').primaryKey(),
    worldId: text('world_id')
      .notNull()
      .references(() => studioWorlds.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    subtitle: text('subtitle').notNull(),
    description: text('description').notNull(),
    testType: text('test_type').notNull(),
    status: text('status').notNull(),
    estimatedMinutes: integer('estimated_minutes').notNull(),
    coverAsset: text('cover_asset'),
    heroAsset: text('hero_asset'),
    locale: text('locale').notNull(),
    algorithmVersion: text('algorithm_version').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    uniqueIndex('studio_tests_slug_uidx').on(table.slug),
    uniqueIndex('studio_tests_world_slug_uidx').on(table.worldId, table.slug),
    check(
      'studio_tests_type_check',
      sql`${table.testType} in ('mainline', 'side', 'social', 'stage')`,
    ),
    check(
      'studio_tests_status_check',
      sql`${table.status} in ('draft', 'internal', 'published', 'offline')`,
    ),
    check('studio_tests_minutes_check', sql`${table.estimatedMinutes} > 0`),
    check('studio_tests_revision_check', sql`${table.revision} > 0`),
    index('studio_tests_world_status_idx').on(table.worldId, table.status),
  ],
);

export const studioGlobalDimensions = pgTable(
  'studio_global_dimensions',
  {
    id: text('id').primaryKey(),
    label: text('label').notNull(),
    lowLabel: text('low_label').notNull(),
    highLabel: text('high_label').notNull(),
    sortOrder: integer('sort_order').notNull(),
    readOnly: boolean('read_only').notNull(),
  },
  (table) => [
    check('studio_global_dimensions_order_check', sql`${table.sortOrder} >= 0`),
    check('studio_global_dimensions_read_only_check', sql`${table.readOnly} = true`),
    uniqueIndex('studio_global_dimensions_sort_uidx').on(table.sortOrder),
  ],
);

export const studioLocalDimensions = pgTable(
  'studio_local_dimensions',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    stableKey: text('stable_key').notNull(),
    label: text('label').notNull(),
    lowLabel: text('low_label').notNull(),
    highLabel: text('high_label').notNull(),
    modelWeight: doublePrecision('model_weight').notNull(),
    sortOrder: integer('sort_order').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    uniqueIndex('studio_local_dimensions_test_key_uidx').on(table.testId, table.stableKey),
    uniqueIndex('studio_local_dimensions_test_order_uidx').on(table.testId, table.sortOrder),
    check(
      'studio_local_dimensions_weight_check',
      sql`${table.modelWeight} >= 0 and ${table.modelWeight} <= 100`,
    ),
    check('studio_local_dimensions_revision_check', sql`${table.revision} > 0`),
  ],
);

export const studioTestDimensionWeights = pgTable(
  'studio_test_dimension_weights',
  {
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    dimensionId: text('dimension_id').notNull(),
    weight: doublePrecision('weight').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.testId, table.dimensionId] }),
    check(
      'studio_test_dimension_weights_range_check',
      sql`${table.weight} >= 0 and ${table.weight} <= 100`,
    ),
    index('studio_test_dimension_weights_dimension_idx').on(table.dimensionId, table.testId),
  ],
);

export const studioQuestions = pgTable(
  'studio_questions',
  {
    presentation: jsonb('presentation').$type<QuestionPresentationConfig>(),
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    stableKey: text('stable_key').notNull(),
    sortOrder: integer('sort_order').notNull(),
    type: text('type').notNull(),
    prompt: text('prompt').notNull(),
    context: text('context').notNull(),
    helperText: text('helper_text').notNull(),
    required: boolean('required').notNull(),
    questionWeight: doublePrecision('question_weight').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    uniqueIndex('studio_questions_test_key_uidx').on(table.testId, table.stableKey),
    uniqueIndex('studio_questions_test_order_uidx').on(table.testId, table.sortOrder),
    check(
      'studio_questions_type_check',
      sql`${table.type} in ('single-choice', 'binary', 'slider', 'image-choice', 'ranking', 'allocation', 'multi-select')`,
    ),
    check(
      'studio_questions_weight_check',
      sql`${table.questionWeight} >= 0 and ${table.questionWeight} <= 100`,
    ),
    check('studio_questions_revision_check', sql`${table.revision} > 0`),
    index('studio_questions_test_order_idx').on(table.testId, table.sortOrder),
  ],
);

export const studioOptions = pgTable(
  'studio_options',
  {
    id: text('id').primaryKey(),
    questionId: text('question_id')
      .notNull()
      .references(() => studioQuestions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    stableKey: text('stable_key').notNull(),
    sortOrder: integer('sort_order').notNull(),
    label: text('label').notNull(),
    description: text('description').notNull(),
    asset: text('asset'),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    uniqueIndex('studio_options_question_key_uidx').on(table.questionId, table.stableKey),
    uniqueIndex('studio_options_question_order_uidx').on(table.questionId, table.sortOrder),
    check('studio_options_revision_check', sql`${table.revision} > 0`),
    index('studio_options_question_order_idx').on(table.questionId, table.sortOrder),
  ],
);

export const studioOptionWeights = pgTable(
  'studio_option_weights',
  {
    optionId: text('option_id')
      .notNull()
      .references(() => studioOptions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    dimensionId: text('dimension_id').notNull(),
    weight: doublePrecision('weight').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ name: 'studio_option_weights_pk', columns: [table.optionId, table.dimensionId] }),
    check(
      'studio_option_weights_range_check',
      sql`${table.weight} >= -100 and ${table.weight} <= 100`,
    ),
    index('studio_option_weights_dimension_idx').on(table.dimensionId),
  ],
);

export const studioCharacters = pgTable(
  'studio_characters',
  {
    profile: jsonb('profile').$type<CharacterProfile>(),
    id: text('id').primaryKey(),
    worldId: text('world_id')
      .notNull()
      .references(() => studioWorlds.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    stableKey: text('stable_key').notNull(),
    name: text('name').notNull(),
    shortTitle: text('short_title').notNull(),
    summary: text('summary').notNull(),
    keywords: jsonb('keywords').notNull().$type<readonly string[]>(),
    freeExplanation: text('free_explanation').notNull(),
    portraitAsset: text('portrait_asset'),
    shareAsset: text('share_asset'),
    status: text('status').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    uniqueIndex('studio_characters_world_key_uidx').on(table.worldId, table.stableKey),
    check('studio_characters_status_check', sql`${table.status} in ('draft', 'active', 'offline')`),
    check('studio_characters_revision_check', sql`${table.revision} > 0`),
    index('studio_characters_world_status_idx').on(table.worldId, table.status),
  ],
);

export const studioTestCharacters = pgTable(
  'studio_test_characters',
  {
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    characterId: text('character_id')
      .notNull()
      .references(() => studioCharacters.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [
    primaryKey({ name: 'studio_test_characters_pk', columns: [table.testId, table.characterId] }),
    uniqueIndex('studio_test_characters_order_uidx').on(table.testId, table.sortOrder),
    check('studio_test_characters_order_check', sql`${table.sortOrder} >= 0`),
  ],
);

export const studioCharacterVectors = pgTable(
  'studio_character_vectors',
  {
    characterId: text('character_id')
      .notNull()
      .references(() => studioCharacters.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    dimensionId: text('dimension_id')
      .notNull()
      .references(() => studioGlobalDimensions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    value: doublePrecision('value').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'studio_character_vectors_pk',
      columns: [table.characterId, table.dimensionId],
    }),
    check(
      'studio_character_vectors_value_check',
      sql`${table.value} >= 0 and ${table.value} <= 100`,
    ),
    index('studio_character_vectors_dimension_idx').on(table.dimensionId),
  ],
);

export const studioLocalCharacterVectors = pgTable(
  'studio_local_character_vectors',
  {
    characterId: text('character_id')
      .notNull()
      .references(() => studioCharacters.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    dimensionId: text('dimension_id')
      .notNull()
      .references(() => studioLocalDimensions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    value: doublePrecision('value').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'studio_local_character_vectors_pk',
      columns: [table.characterId, table.testId, table.dimensionId],
    }),
    check(
      'studio_local_character_vectors_value_check',
      sql`${table.value} >= 0 and ${table.value} <= 100`,
    ),
    index('studio_local_character_vectors_test_idx').on(table.testId, table.dimensionId),
  ],
);

export const studioResultTemplates = pgTable(
  'studio_result_templates',
  {
    id: text('id').primaryKey(),
    characterId: text('character_id')
      .notNull()
      .references(() => studioCharacters.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    locale: text('locale').notNull(),
    headline: text('headline').notNull(),
    tagline: text('tagline').notNull(),
    keywords: jsonb('keywords').notNull().$type<readonly string[]>(),
    whyLines: jsonb('why_lines').notNull().$type<readonly string[]>(),
    freeSummary: text('free_summary').notNull(),
    deepReportPreview: text('deep_report_preview').notNull(),
    shareLine: text('share_line').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    uniqueIndex('studio_result_templates_character_locale_uidx').on(
      table.characterId,
      table.locale,
    ),
    check('studio_result_templates_revision_check', sql`${table.revision} > 0`),
  ],
);

export const studioCommercialConfigs = pgTable(
  'studio_commercial_configs',
  {
    testId: text('test_id')
      .primaryKey()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    freeResultEnabled: boolean('free_result_enabled').notNull(),
    deepReportEnabled: boolean('deep_report_enabled').notNull(),
    displayPrice: integer('display_price').notNull(),
    currency: text('currency').notNull(),
    paywallTitle: text('paywall_title').notNull(),
    paywallDescription: text('paywall_description').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    check('studio_commercial_configs_price_check', sql`${table.displayPrice} >= 0`),
    check('studio_commercial_configs_currency_check', sql`${table.currency} = 'CNY'`),
    check('studio_commercial_configs_revision_check', sql`${table.revision} > 0`),
  ],
);

export const studioCanonicalImports = pgTable(
  'studio_canonical_imports',
  {
    id: text('id').primaryKey(),
    importer: text('importer').notNull(),
    sourceHash: text('source_hash').notNull(),
    provenance: text('provenance').notNull(),
    worldId: text('world_id')
      .notNull()
      .references(() => studioWorlds.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    importedAt: utcTimestamp('imported_at').notNull(),
    importedBy: text('imported_by')
      .notNull()
      .references(() => studioAdminUsers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
  },
  (table) => [
    uniqueIndex('studio_canonical_imports_source_hash_uidx').on(table.sourceHash),
    index('studio_canonical_imports_test_idx').on(table.testId, table.importedAt),
  ],
);

export const studioContentPackImports = pgTable(
  'studio_content_pack_imports',
  {
    id: text('id').primaryKey(),
    packId: text('pack_id').notNull(),
    packRevision: integer('pack_revision').notNull(),
    contentHash: text('content_hash').notNull(),
    worldId: text('world_id')
      .notNull()
      .references(() => studioWorlds.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    importedAt: utcTimestamp('imported_at').notNull(),
    importedBy: text('imported_by')
      .notNull()
      .references(() => studioAdminUsers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
  },
  (table) => [
    uniqueIndex('studio_content_pack_imports_revision_uidx').on(table.packId, table.packRevision),
    index('studio_content_pack_imports_pack_idx').on(
      table.packId,
      table.packRevision,
      table.importedAt,
    ),
    check('studio_content_pack_imports_revision_check', sql`${table.packRevision} > 0`),
    check('studio_content_pack_imports_hash_check', sql`length(${table.contentHash}) = 71`),
  ],
);

export const publishedTestVersions = pgTable(
  'published_test_versions',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    sourceDraftRevision: integer('source_draft_revision').notNull(),
    snapshot: jsonb('snapshot').notNull().$type<unknown>(),
    createdAt: utcTimestamp('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('published_test_versions_test_version_uidx').on(table.testId, table.versionNumber),
    check(
      'published_test_versions_version_check',
      sql`${table.versionNumber} > 0 and ${table.sourceDraftRevision} > 0`,
    ),
  ],
);

export const publishedModelVersions = pgTable(
  'published_model_versions',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    sourceDraftRevision: integer('source_draft_revision').notNull(),
    snapshot: jsonb('snapshot').notNull().$type<unknown>(),
    createdAt: utcTimestamp('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('published_model_versions_test_version_uidx').on(table.testId, table.versionNumber),
    check(
      'published_model_versions_version_check',
      sql`${table.versionNumber} > 0 and ${table.sourceDraftRevision} > 0`,
    ),
  ],
);

export const publishedResultTemplateVersions = pgTable(
  'published_result_template_versions',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    sourceDraftRevision: integer('source_draft_revision').notNull(),
    snapshot: jsonb('snapshot').notNull().$type<unknown>(),
    createdAt: utcTimestamp('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('published_result_template_versions_test_version_uidx').on(
      table.testId,
      table.versionNumber,
    ),
    check(
      'published_result_template_versions_version_check',
      sql`${table.versionNumber} > 0 and ${table.sourceDraftRevision} > 0`,
    ),
  ],
);

export const studioPublications = pgTable(
  'studio_publications',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    testVersionId: text('test_version_id')
      .notNull()
      .references(() => publishedTestVersions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    modelVersionId: text('model_version_id')
      .notNull()
      .references(() => publishedModelVersions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    resultTemplateVersionId: text('result_template_version_id')
      .notNull()
      .references(() => publishedResultTemplateVersions.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    status: text('status').notNull(),
    notes: text('notes').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    requestFingerprint: text('request_fingerprint').notNull(),
    publishedAt: utcTimestamp('published_at').notNull(),
    publishedBy: text('published_by')
      .notNull()
      .references(() => studioAdminUsers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
  },
  (table) => [
    uniqueIndex('studio_publications_test_version_uidx').on(table.testId, table.versionNumber),
    uniqueIndex('studio_publications_test_idempotency_uidx').on(table.testId, table.idempotencyKey),
    check('studio_publications_version_check', sql`${table.versionNumber} > 0`),
    check('studio_publications_status_check', sql`${table.status} in ('internal', 'published')`),
    check(
      'studio_publications_request_fingerprint_check',
      sql`length(${table.requestFingerprint}) > 0`,
    ),
    index('studio_publications_test_published_idx').on(table.testId, table.publishedAt),
  ],
);

export const studioCurrentPublications = pgTable('studio_current_publications', {
  testId: text('test_id')
    .primaryKey()
    .references(() => studioTests.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
  publicationId: text('publication_id')
    .notNull()
    .references(() => studioPublications.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
  updatedAt: utcTimestamp('updated_at').notNull(),
});

export const attemptPublicationBindings = pgTable(
  'attempt_publication_bindings',
  {
    attemptId: text('attempt_id')
      .primaryKey()
      .references(() => testAttempts.id, { onDelete: 'cascade', onUpdate: 'restrict' }),
    publicationId: text('publication_id')
      .notNull()
      .references(() => studioPublications.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    testVersionId: text('test_version_id')
      .notNull()
      .references(() => publishedTestVersions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    modelVersionId: text('model_version_id')
      .notNull()
      .references(() => publishedModelVersions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    resultTemplateVersionId: text('result_template_version_id')
      .notNull()
      .references(() => publishedResultTemplateVersions.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    createdAt: utcTimestamp('created_at').notNull(),
  },
  (table) => [
    index('attempt_publication_bindings_publication_idx').on(table.publicationId, table.attemptId),
  ],
);

export const studioAuditLogs = pgTable(
  'studio_audit_logs',
  {
    id: text('id').primaryKey(),
    actorId: text('actor_id')
      .notNull()
      .references(() => studioAdminUsers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    action: text('action').notNull(),
    roleSnapshot: text('role_snapshot'),
    requestId: text('request_id'),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    before: jsonb('before').$type<unknown>(),
    after: jsonb('after').$type<unknown>(),
    reason: text('reason').notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
  },
  (table) => [
    index('studio_audit_logs_created_idx').on(table.createdAt, table.id),
    index('studio_audit_logs_entity_idx').on(table.entityType, table.entityId, table.createdAt),
    index('studio_audit_logs_actor_idx').on(table.actorId, table.createdAt),
  ],
);

export const studioSchema = {
  studioAdminUsers,
  studioAdminSessions,
  studioAssets,
  studioWorlds,
  studioTests,
  studioGlobalDimensions,
  studioLocalDimensions,
  studioTestDimensionWeights,
  studioQuestions,
  studioOptions,
  studioOptionWeights,
  studioCharacters,
  studioTestCharacters,
  studioCharacterVectors,
  studioLocalCharacterVectors,
  studioResultTemplates,
  studioCommercialConfigs,
  studioCanonicalImports,
  studioContentPackImports,
  publishedTestVersions,
  publishedModelVersions,
  publishedResultTemplateVersions,
  studioPublications,
  studioCurrentPublications,
  studioAuditLogs,
};

export const gate3cSchema = {
  anonymousIdentities,
  users,
  authIdentities,
  localMockCredentials,
  webCredentials,
  guestSessionCredentials,
  authSessionCredentials,
  accountDeletionRequests,
  identityClaims,
  identityClaimRequests,
  testAttempts,
  attemptPublicationBindings,
  answers,
  resultSnapshots,
  rateLimitBuckets,
  publishedTestVersions,
  publishedModelVersions,
  publishedResultTemplateVersions,
  studioPublications,
  studioCurrentPublications,
};

export const answerMysterySchema = {
  ...gate3cSchema,
  ...studioSchema,
};

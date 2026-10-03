import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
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
import type {
  EntitlementSpec,
  Product,
  PublicShareSnapshot,
  StageProfile,
} from '@answer-mystery/domain/growth';
import { anonymousIdentities, resultSnapshots, testAttempts, users } from './schema';

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const userRef = (name: string) => text(name).references(() => users.id, { onDelete: 'restrict' });
const guestRef = (name: string) =>
  text(name).references(() => anonymousIdentities.id, { onDelete: 'restrict' });

export const profileSnapshots = pgTable(
  'profile_snapshots',
  {
    id: text('id').primaryKey(),
    ownerId: userRef('owner_id'),
    anonymousOwnerId: guestRef('anonymous_owner_id'),
    profileVersion: text('profile_version').notNull(),
    sourceFingerprint: text('source_fingerprint').notNull(),
    data: jsonb('data').$type<StageProfile>().notNull(),
    generatedAt: instant('generated_at').notNull(),
  },
  (t) => [
    check(
      'profile_owner_xor',
      sql`(${t.ownerId} is not null) <> (${t.anonymousOwnerId} is not null)`,
    ),
    check(
      'profile_version_check',
      sql`${t.profileVersion} in ('STAGE_PROFILE_V1','STAGE_PROFILE_V2')`,
    ),
    check('profile_version_data_check', sql`${t.data}->>'profileVersion' = ${t.profileVersion}`),
    uniqueIndex('profile_user_source_unique').on(t.ownerId, t.sourceFingerprint),
    uniqueIndex('profile_guest_source_unique').on(t.anonymousOwnerId, t.sourceFingerprint),
    index('profile_user_timeline_idx').on(t.ownerId, t.profileVersion, t.generatedAt, t.id),
    index('profile_guest_timeline_idx').on(
      t.anonymousOwnerId,
      t.profileVersion,
      t.generatedAt,
      t.id,
    ),
  ],
);
export const profileSources = pgTable(
  'profile_sources',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profileSnapshots.id, { onDelete: 'restrict' }),
    resultId: text('result_id')
      .notNull()
      .references(() => resultSnapshots.id, { onDelete: 'restrict' }),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.resultId] })],
);

export const shareLinks = pgTable(
  'share_links',
  {
    id: text('id').primaryKey(),
    publicCode: text('public_code').notNull(),
    ownerId: userRef('owner_id'),
    anonymousOwnerId: guestRef('anonymous_owner_id'),
    requestId: text('request_id').notNull(),
    fingerprint: text('fingerprint').notNull(),
    snapshot: jsonb('snapshot').$type<PublicShareSnapshot>().notNull(),
    sourceResultId: text('source_result_id').references(() => resultSnapshots.id, {
      onDelete: 'restrict',
    }),
    sourceProfileId: text('source_profile_id').references(() => profileSnapshots.id, {
      onDelete: 'restrict',
    }),
    createdAt: instant('created_at').notNull(),
    revokedAt: instant('revoked_at'),
  },
  (t) => [
    check(
      'share_owner_xor',
      sql`(
        ${t.revokedAt} is null
        and ((${t.ownerId} is not null) <> (${t.anonymousOwnerId} is not null))
      ) or (
        ${t.revokedAt} is not null
        and ${t.ownerId} is null
        and ${t.anonymousOwnerId} is null
      )`,
    ),
    check('share_public_code_format', sql`${t.publicCode} ~ '^[A-Za-z0-9_-]{43}$'`),
    check(
      'share_profile_source_check',
      sql`(
        (${t.snapshot}->>'kind' = 'PROFILE' and ${t.snapshot}->>'schemaVersion' = '2' and ${t.sourceProfileId} is not null and ${t.sourceResultId} is null)
        or
        (${t.snapshot}->>'kind' <> 'PROFILE' and ${t.snapshot}->>'schemaVersion' = '1' and ${t.sourceProfileId} is null)
      )`,
    ),
    uniqueIndex('share_public_code_unique').on(t.publicCode),
    uniqueIndex('share_user_request_unique').on(t.ownerId, t.requestId),
    uniqueIndex('share_guest_request_unique').on(t.anonymousOwnerId, t.requestId),
    index('share_source_profile_idx').on(t.sourceProfileId),
  ],
);
export const referralAttributions = pgTable(
  'referral_attributions',
  {
    id: text('id').primaryKey(),
    sourceShareId: text('source_share_id')
      .notNull()
      .references(() => shareLinks.id),
    inviterId: userRef('inviter_id'),
    inviteeAnonymousId: guestRef('invitee_anonymous_id'),
    inviteeId: userRef('invitee_id'),
    attributedAt: instant('attributed_at').notNull(),
    qualifiedAt: instant('qualified_at'),
    qualifyingAttemptId: text('qualifying_attempt_id').references(() => testAttempts.id),
    status: text('status').notNull(),
    redactedAt: instant('redacted_at'),
  },
  (t) => [
    uniqueIndex('referral_guest_unique').on(t.inviteeAnonymousId),
    uniqueIndex('referral_user_unique').on(t.inviteeId),
    check(
      'referral_visitor_present',
      sql`${t.redactedAt} is not null or ${t.inviteeAnonymousId} is not null or ${t.inviteeId} is not null`,
    ),
    check(
      'referral_not_self',
      sql`${t.inviterId} is null or ${t.inviteeId} is null or ${t.inviterId} <> ${t.inviteeId}`,
    ),
    check('referral_status_check', sql`${t.status} in ('ATTRIBUTED','QUALIFIED','REJECTED')`),
    check(
      'referral_qualification_check',
      sql`(${t.status} = 'QUALIFIED') = (
        ${t.qualifiedAt} is not null
        and (
          ${t.redactedAt} is not null
          or (${t.inviterId} is not null and ${t.inviteeId} is not null and ${t.qualifyingAttemptId} is not null)
        )
      )`,
    ),
    index('referral_inviter_idx').on(t.inviterId, t.status),
  ],
);
export const rewardRules = pgTable(
  'reward_rules',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    event: text('event').notNull(),
    amount: integer('amount').notNull(),
    active: boolean('active').notNull(),
    startsAt: instant('starts_at').notNull(),
    expiresAt: instant('expires_at'),
    perInviterLimit: integer('per_inviter_limit').notNull(),
    revision: integer('revision').notNull(),
    updatedAt: instant('updated_at').notNull(),
  },
  (t) => [
    check('reward_rule_amount', sql`${t.amount} > 0 and ${t.perInviterLimit} > 0`),
    check(
      'reward_rule_event',
      sql`${t.event} in ('REFERRAL_QUALIFIED','IDENTITY_BOUND','PURCHASE','CAMPAIGN','OFFICIAL_GIFT')`,
    ),
    check('reward_rule_time', sql`${t.expiresAt} is null or ${t.expiresAt} > ${t.startsAt}`),
    uniqueIndex('reward_rule_active_event_unique')
      .on(t.event)
      .where(sql`${t.active}`),
  ],
);
export const rewardLedger = pgTable(
  'reward_ledger',
  {
    id: text('id').primaryKey(),
    ownerId: userRef('owner_id').notNull(),
    kind: text('kind').notNull(),
    amount: integer('amount').notNull(),
    reason: text('reason').notNull(),
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    reversesEntryId: text('reverses_entry_id').references((): AnyPgColumn => rewardLedger.id),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    check(
      'ledger_amount_kind',
      sql`(${t.kind} = 'EARN' and ${t.amount} > 0) or (${t.kind} in ('SPEND','EXPIRE') and ${t.amount} < 0) or (${t.kind} in ('REVERSAL','ADJUST') and ${t.amount} <> 0)`,
    ),
    check(
      'ledger_source_type',
      sql`${t.sourceType} in ('REFERRAL','REDEMPTION','REVERSAL','OFFICIAL_GIFT','EXPIRY')`,
    ),
    check(
      'ledger_reversal_reference',
      sql`(${t.kind} = 'REVERSAL') = (${t.reversesEntryId} is not null)`,
    ),
    uniqueIndex('ledger_owner_request_unique').on(t.ownerId, t.idempotencyKey),
    uniqueIndex('ledger_reversal_unique').on(t.reversesEntryId),
    uniqueIndex('ledger_owner_source_unique').on(t.ownerId, t.sourceType, t.sourceId),
    index('ledger_owner_created_idx').on(t.ownerId, t.createdAt),
  ],
);
export const products = pgTable(
  'products',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    priceCents: integer('price_cents').notNull(),
    currency: text('currency').notNull(),
    status: text('status').notNull(),
    entitlements: jsonb('entitlements').$type<readonly EntitlementSpec[]>().notNull(),
    availability: text('availability').notNull(),
    energyCost: integer('energy_cost'),
    membershipIncluded: boolean('membership_included').notNull(),
    localTestOnly: boolean('local_test_only').notNull(),
    revision: integer('revision').notNull(),
    createdAt: instant('created_at').notNull(),
    updatedAt: instant('updated_at').notNull(),
  },
  (t) => [
    check('product_money', sql`${t.priceCents} >= 0 and ${t.currency} = 'CNY'`),
    check('product_type', sql`${t.type} in ('TEST_ACCESS','REPORT_ACCESS','MEMBERSHIP','BUNDLE')`),
    check('product_status', sql`${t.status} in ('DRAFT','ACTIVE','RETIRED')`),
    check(
      'product_availability',
      sql`${t.availability} in ('FREE','PAID','MEMBERSHIP','ENERGY','CAMPAIGN')`,
    ),
    check('product_energy', sql`${t.energyCost} is null or ${t.energyCost} > 0`),
  ],
);
export const offers = pgTable(
  'offers',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id),
    title: text('title').notNull(),
    priceCents: integer('price_cents').notNull(),
    active: boolean('active').notNull(),
    startsAt: instant('starts_at').notNull(),
    expiresAt: instant('expires_at'),
    revision: integer('revision').notNull(),
    updatedAt: instant('updated_at').notNull(),
  },
  (t) => [
    check('offer_price', sql`${t.priceCents} >= 0`),
    check('offer_time', sql`${t.expiresAt} is null or ${t.expiresAt} > ${t.startsAt}`),
  ],
);
export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    buyerId: userRef('buyer_id').notNull(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id),
    offerId: text('offer_id').references(() => offers.id),
    requestId: text('request_id').notNull(),
    fingerprint: text('fingerprint').notNull(),
    productSnapshot: jsonb('product_snapshot').$type<Product>().notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull(),
    status: text('status').notNull(),
    createdAt: instant('created_at').notNull(),
    expiresAt: instant('expires_at').notNull(),
    paidAt: instant('paid_at'),
  },
  (t) => [
    uniqueIndex('order_buyer_request_unique').on(t.buyerId, t.requestId),
    index('orders_created_idx').on(t.createdAt),
    check('order_money', sql`${t.amountCents} >= 0 and ${t.currency} = 'CNY'`),
    check(
      'order_status',
      sql`${t.status} in ('CREATED','PENDING_PAYMENT','PAID','CANCELLED','EXPIRED','REFUNDED')`,
    ),
    check('order_time', sql`${t.expiresAt} > ${t.createdAt}`),
    check('order_paid_at', sql`(${t.status} in ('PAID','REFUNDED')) = (${t.paidAt} is not null)`),
  ],
);
export const paymentAttempts = pgTable(
  'payment_attempts',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id),
    provider: text('provider').notNull(),
    providerTransactionId: text('provider_transaction_id').notNull(),
    status: text('status').notNull(),
    createdAt: instant('created_at').notNull(),
    completedAt: instant('completed_at'),
  },
  (t) => [
    uniqueIndex('payment_order_unique').on(t.orderId),
    uniqueIndex('payment_provider_transaction_unique').on(t.provider, t.providerTransactionId),
    check('payment_provider', sql`${t.provider} = 'mock'`),
    check('payment_status', sql`${t.status} in ('PENDING','COMPLETED')`),
    check('payment_completion', sql`(${t.status} = 'COMPLETED') = (${t.completedAt} is not null)`),
  ],
);
export const entitlements = pgTable(
  'entitlements',
  {
    id: text('id').primaryKey(),
    ownerId: userRef('owner_id').notNull(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id),
    type: text('type').notNull(),
    resourceId: text('resource_id').notNull(),
    startsAt: instant('starts_at').notNull(),
    expiresAt: instant('expires_at'),
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id').notNull(),
    revokedAt: instant('revoked_at'),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('entitlement_grant_unique').on(
      t.ownerId,
      t.sourceType,
      t.sourceId,
      t.type,
      t.resourceId,
    ),
    index('entitlement_owner_idx').on(t.ownerId, t.type, t.resourceId),
    check(
      'entitlement_type',
      sql`${t.type} in ('TEST_ACCESS','REPORT_ACCESS','MEMBERSHIP','BUNDLE_ACCESS')`,
    ),
    check('entitlement_source', sql`${t.sourceType} in ('ORDER','ENERGY','CAMPAIGN','MANUAL')`),
    check('entitlement_time', sql`${t.expiresAt} is null or ${t.expiresAt} > ${t.startsAt}`),
  ],
);
export const analyticsEvents = pgTable(
  'analytics_events',
  {
    sequence: bigserial('sequence', { mode: 'number' }).notNull(),
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    anonymousId: text('anonymous_id').references(() => anonymousIdentities.id, {
      onDelete: 'set null',
    }),
    worldId: text('world_id'),
    testId: text('test_id'),
    version: text('version'),
    shareId: text('share_id').references(() => shareLinks.id, { onDelete: 'set null' }),
    dedupeKey: text('dedupe_key').notNull(),
    occurredAt: instant('occurred_at').notNull(),
  },
  (t) => [
    uniqueIndex('analytics_dedupe_unique').on(t.dedupeKey),
    index('analytics_event_time_idx').on(t.name, t.occurredAt),
    index('analytics_user_time_idx').on(t.userId, t.occurredAt),
    index('analytics_guest_time_idx').on(t.anonymousId, t.occurredAt),
  ],
);

export const growthSchema = {
  profileSnapshots,
  profileSources,
  shareLinks,
  referralAttributions,
  rewardRules,
  rewardLedger,
  products,
  offers,
  orders,
  paymentAttempts,
  entitlements,
  analyticsEvents,
};

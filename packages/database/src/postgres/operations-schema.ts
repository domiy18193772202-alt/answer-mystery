import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { users, studioAdminUsers, studioTests } from './schema';
import { products, offers, orders, paymentAttempts, entitlements } from './growth-schema';
const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const user = (name: string) => text(name).references(() => users.id, { onDelete: 'restrict' });
const admin = (name: string) =>
  text(name).references(() => studioAdminUsers.id, { onDelete: 'restrict' });
export const businessUserNumbers = pgTable(
  'business_user_numbers',
  {
    userId: user('user_id').primaryKey(),
    number: varchar('number', { length: 10 }).notNull(),
    issuedAt: instant('issued_at').notNull(),
    source: text('source').notNull(),
    requestId: text('request_id').notNull(),
  },
  (t) => [
    uniqueIndex('business_user_numbers_number_key').on(t.number),
    check('business_user_numbers_number_check', sql`${t.number} ~ '^[1-9][0-9]{9}$'`),
  ],
);
export const studioOperationReceipts = pgTable(
  'studio_operation_receipts',
  {
    actorId: admin('actor_id').notNull(),
    requestId: text('request_id').notNull(),
    fingerprint: text('fingerprint').notNull(),
    action: text('action').notNull(),
    entityId: text('entity_id').notNull(),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.actorId, t.requestId] })],
);
export const membershipTiers = pgTable(
  'membership_tiers',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    enabled: boolean('enabled').notNull(),
    sortOrder: integer('sort_order').notNull(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id),
    revision: integer('revision').notNull(),
    createdAt: instant('created_at').notNull(),
    updatedAt: instant('updated_at').notNull(),
  },
  (t) => [uniqueIndex('membership_tiers_product_id_key').on(t.productId)],
);
export const membershipBenefits = pgTable(
  'membership_benefits',
  {
    id: text('id').primaryKey(),
    tierId: text('tier_id')
      .notNull()
      .references(() => membershipTiers.id),
    kind: text('kind').notNull(),
    resourceId: text('resource_id').notNull(),
    value: integer('value').notNull(),
    label: text('label').notNull(),
  },
  (t) => [
    uniqueIndex('membership_benefits_tier_id_kind_resource_id_key').on(
      t.tierId,
      t.kind,
      t.resourceId,
    ),
  ],
);
export const membershipPlans = pgTable(
  'membership_plans',
  {
    id: text('id').primaryKey(),
    tierId: text('tier_id')
      .notNull()
      .references(() => membershipTiers.id),
    productId: text('product_id')
      .notNull()
      .references(() => products.id),
    offerId: text('offer_id')
      .notNull()
      .references(() => offers.id),
    periodDays: integer('period_days').notNull(),
    enabled: boolean('enabled').notNull(),
    revision: integer('revision').notNull(),
    createdAt: instant('created_at').notNull(),
    updatedAt: instant('updated_at').notNull(),
  },
  (t) => [uniqueIndex('membership_plans_offer_id_key').on(t.offerId)],
);
export const userMemberships = pgTable('user_memberships', {
  userId: user('user_id').primaryKey(),
  tierId: text('tier_id')
    .notNull()
    .references(() => membershipTiers.id),
  planId: text('plan_id').references(() => membershipPlans.id),
  entitlementId: text('entitlement_id')
    .notNull()
    .references(() => entitlements.id),
  sourceOrderId: text('source_order_id').references(() => orders.id),
  status: text('status').notNull(),
  startsAt: instant('starts_at').notNull(),
  expiresAt: instant('expires_at').notNull(),
  revision: integer('revision').notNull(),
  updatedAt: instant('updated_at').notNull(),
});
export const membershipEvents = pgTable(
  'membership_events',
  {
    id: text('id').primaryKey(),
    userId: user('user_id').notNull(),
    tierId: text('tier_id')
      .notNull()
      .references(() => membershipTiers.id),
    kind: text('kind').notNull(),
    sourceOrderId: text('source_order_id').references(() => orders.id),
    actorId: admin('actor_id').notNull(),
    roleSnapshot: text('role_snapshot').notNull(),
    requestId: text('request_id').notNull(),
    reason: text('reason').notNull(),
    beforeState: jsonb('before_state'),
    afterState: jsonb('after_state').notNull(),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [index('membership_events_user_idx').on(t.userId, t.createdAt)],
);
export const supportConversations = pgTable(
  'support_conversations',
  {
    id: text('id').primaryKey(),
    userId: user('user_id').notNull(),
    subject: text('subject').notNull(),
    status: text('status').notNull(),
    transferTo: admin('transfer_to'),
    revision: integer('revision').notNull(),
    createdAt: instant('created_at').notNull(),
    updatedAt: instant('updated_at').notNull(),
    closedAt: instant('closed_at'),
  },
  (t) => [index('support_conversations_user_idx').on(t.userId, t.updatedAt)],
);
export const supportParticipants = pgTable(
  'support_participants',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => supportConversations.id),
    userId: user('user_id'),
    adminId: admin('admin_id'),
    joinedAt: instant('joined_at').notNull(),
  },
  (t) => [
    check('support_participants_check', sql`(${t.userId} is null) <> (${t.adminId} is null)`),
    uniqueIndex('support_participants_user_uidx')
      .on(t.conversationId)
      .where(sql`${t.userId} is not null`),
    uniqueIndex('support_participants_admin_uidx')
      .on(t.conversationId, t.adminId)
      .where(sql`${t.adminId} is not null`),
  ],
);
export const supportAssignments = pgTable(
  'support_assignments',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => supportConversations.id),
    adminId: admin('admin_id').notNull(),
    assignedBy: admin('assigned_by').notNull(),
    startedAt: instant('started_at').notNull(),
    endedAt: instant('ended_at'),
    reason: text('reason').notNull(),
  },
  (t) => [
    uniqueIndex('support_one_primary_uidx')
      .on(t.conversationId)
      .where(sql`${t.endedAt} is null`),
    index('support_assignments_admin_idx').on(t.adminId, t.conversationId),
  ],
);
export const supportMessages = pgTable(
  'support_messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => supportConversations.id),
    sequence: bigint('sequence', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    authorUserId: user('author_user_id'),
    authorAdminId: admin('author_admin_id'),
    body: text('body').notNull(),
    requestId: text('request_id').notNull(),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('support_messages_sequence_key').on(t.sequence),
    uniqueIndex('support_user_message_request_uidx')
      .on(t.authorUserId, t.requestId)
      .where(sql`${t.authorUserId} is not null`),
    index('support_messages_conversation_idx').on(t.conversationId, t.sequence),
  ],
);
export const supportInternalNotes = pgTable('support_internal_notes', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id')
    .notNull()
    .references(() => supportConversations.id),
  authorAdminId: admin('author_admin_id').notNull(),
  body: text('body').notNull(),
  requestId: text('request_id').notNull(),
  createdAt: instant('created_at').notNull(),
});
export const supportEvents = pgTable('support_events', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id')
    .notNull()
    .references(() => supportConversations.id),
  action: text('action').notNull(),
  actorId: admin('actor_id').notNull(),
  roleSnapshot: text('role_snapshot').notNull(),
  requestId: text('request_id').notNull(),
  beforeState: jsonb('before_state'),
  afterState: jsonb('after_state').notNull(),
  reason: text('reason').notNull(),
  createdAt: instant('created_at').notNull(),
});
export const supportReceipts = pgTable(
  'support_receipts',
  {
    conversationId: text('conversation_id')
      .notNull()
      .references(() => supportConversations.id),
    userId: user('user_id').notNull(),
    lastReadSequence: bigint('last_read_sequence', { mode: 'number' }).notNull(),
    updatedAt: instant('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.userId] })],
);
export const paymentChannelOperations = pgTable('payment_channel_operations', {
  provider: text('provider').primaryKey(),
  status: text('status').notNull(),
  configurationPresent: boolean('configuration_present').notNull(),
  merchantLabel: text('merchant_label').notNull(),
  revision: integer('revision').notNull(),
  updatedBy: admin('updated_by').notNull(),
  updatedAt: instant('updated_at').notNull(),
});
export const refundRequests = pgTable(
  'refund_requests',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id),
    paymentId: text('payment_id').references(() => paymentAttempts.id),
    amountCents: integer('amount_cents').notNull(),
    reason: text('reason').notNull(),
    requesterId: admin('requester_id').notNull(),
    approverId: admin('approver_id'),
    executorId: admin('executor_id'),
    status: text('status').notNull(),
    revision: integer('revision').notNull(),
    requestedAt: instant('requested_at').notNull(),
    approvedAt: instant('approved_at'),
    executionRequestedAt: instant('execution_requested_at'),
    completedAt: instant('completed_at'),
    updatedAt: instant('updated_at').notNull(),
  },
  (t) => [index('refund_requests_order_idx').on(t.orderId, t.status)],
);
export const refundEvents = pgTable('refund_events', {
  id: text('id').primaryKey(),
  refundId: text('refund_id')
    .notNull()
    .references(() => refundRequests.id),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  actorId: admin('actor_id').notNull(),
  roleSnapshot: text('role_snapshot').notNull(),
  requestId: text('request_id').notNull(),
  reason: text('reason').notNull(),
  createdAt: instant('created_at').notNull(),
});
export const refundProviderResults = pgTable(
  'refund_provider_results',
  {
    id: text('id').primaryKey(),
    refundId: text('refund_id')
      .notNull()
      .references(() => refundRequests.id),
    provider: text('provider').notNull(),
    providerRefundId: text('provider_refund_id').notNull(),
    outcome: text('outcome').notNull(),
    amountCents: integer('amount_cents').notNull(),
    verified: boolean('verified').notNull(),
    receivedAt: instant('received_at').notNull(),
  },
  (t) => [
    uniqueIndex('refund_provider_results_provider_provider_refund_id_outcome_key').on(
      t.provider,
      t.providerRefundId,
      t.outcome,
    ),
  ],
);
export const reconciliationBatches = pgTable('reconciliation_batches', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  periodStart: date('period_start').notNull(),
  periodEnd: date('period_end').notNull(),
  availability: text('availability').notNull(),
  status: text('status').notNull(),
  createdBy: admin('created_by').notNull(),
  createdAt: instant('created_at').notNull(),
});
export const reconciliationItems = pgTable('reconciliation_items', {
  id: text('id').primaryKey(),
  batchId: text('batch_id')
    .notNull()
    .references(() => reconciliationBatches.id),
  orderId: text('order_id').references(() => orders.id),
  paymentId: text('payment_id').references(() => paymentAttempts.id),
  refundId: text('refund_id').references(() => refundRequests.id),
  channelTransactionReference: text('channel_transaction_reference'),
  internalAmountCents: integer('internal_amount_cents').notNull(),
  channelAmountCents: integer('channel_amount_cents'),
  feeCents: integer('fee_cents'),
  differenceCents: integer('difference_cents'),
  result: text('result').notNull(),
  note: text('note').notNull(),
});
export const systemNotifications = pgTable(
  'system_notifications',
  {
    id: text('id').primaryKey(),
    userId: user('user_id').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    entityId: text('entity_id').notNull(),
    createdAt: instant('created_at').notNull(),
    readAt: instant('read_at'),
  },
  (t) => [index('system_notifications_user_idx').on(t.userId, t.createdAt)],
);
export const studioContentReviewSubmissions = pgTable(
  'studio_content_review_submissions',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => studioTests.id),
    draftRevision: integer('draft_revision').notNull(),
    submittedBy: admin('submitted_by').notNull(),
    requestId: text('request_id').notNull(),
    reason: text('reason').notNull(),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('studio_content_review_submissions_test_id_draft_revision_key').on(
      t.testId,
      t.draftRevision,
    ),
  ],
);
export const operationsV2Schema = {
  businessUserNumbers,
  studioOperationReceipts,
  membershipTiers,
  membershipBenefits,
  membershipPlans,
  userMemberships,
  membershipEvents,
  supportConversations,
  supportParticipants,
  supportAssignments,
  supportMessages,
  supportInternalNotes,
  supportEvents,
  supportReceipts,
  paymentChannelOperations,
  refundRequests,
  refundEvents,
  refundProviderResults,
  reconciliationBatches,
  reconciliationItems,
  systemNotifications,
  studioContentReviewSubmissions,
};

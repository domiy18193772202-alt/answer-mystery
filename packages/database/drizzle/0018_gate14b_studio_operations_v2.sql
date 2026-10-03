-- Additive Studio V2 models. No backfill, payment call, publication or secret values.
ALTER TABLE studio_admin_users DROP CONSTRAINT studio_admin_users_role_check;
ALTER TABLE studio_admin_users ADD CONSTRAINT studio_admin_users_role_check CHECK
  (role IN ('owner','admin','editor','analyst','finance','support','support_lead'));
ALTER TABLE entitlements DROP CONSTRAINT entitlement_source;
ALTER TABLE entitlements ADD CONSTRAINT entitlement_source CHECK
  (source_type IN ('ORDER','ENERGY','CAMPAIGN','MANUAL'));
--> statement-breakpoint
-- Preserve all Gate6 grants/immutability checks; only MANUAL duration is operator-controlled.
CREATE OR REPLACE FUNCTION am_gate6_guard_entitlement() RETURNS trigger AS $$
DECLARE purchased orders%ROWTYPE; spent reward_ledger%ROWTYPE; product products%ROWTYPE; specs jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'entitlement audit cannot be deleted' USING ERRCODE = '55000'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.id,NEW.owner_id,NEW.product_id,NEW.type,NEW.resource_id,NEW.starts_at,NEW.expires_at,NEW.source_type,NEW.source_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.owner_id,OLD.product_id,OLD.type,OLD.resource_id,OLD.starts_at,OLD.expires_at,OLD.source_type,OLD.source_id,OLD.created_at) OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL THEN
      RAISE EXCEPTION 'entitlement grant is immutable' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.source_type = 'ORDER' THEN
    SELECT * INTO purchased FROM orders WHERE id = NEW.source_id;
    IF purchased.id IS NULL OR purchased.buyer_id <> NEW.owner_id OR purchased.product_id <> NEW.product_id OR purchased.status <> 'PAID' THEN RAISE EXCEPTION 'invalid entitlement order ownership' USING ERRCODE = '23514'; END IF;
    specs := purchased.product_snapshot->'entitlements';
  ELSIF NEW.source_type = 'ENERGY' THEN
    SELECT * INTO spent FROM reward_ledger WHERE id = NEW.source_id;
    SELECT * INTO product FROM products WHERE id = NEW.product_id;
    IF spent.id IS NULL OR spent.owner_id <> NEW.owner_id OR spent.kind <> 'SPEND' OR spent.source_type <> 'REDEMPTION' OR product.id IS NULL OR product.energy_cost IS NULL OR spent.amount <> -product.energy_cost THEN RAISE EXCEPTION 'invalid entitlement redemption' USING ERRCODE = '23514'; END IF;
    specs := product.entitlements;
  ELSE
    SELECT entitlements INTO specs FROM products WHERE id = NEW.product_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(specs) AS spec WHERE spec->>'type' = NEW.type AND spec->>'resourceId' = NEW.resource_id AND
    ((NEW.source_type = 'MANUAL' AND NEW.expires_at > NEW.starts_at) OR (spec->>'durationDays' IS NULL AND NEW.expires_at IS NULL) OR (NEW.expires_at = NEW.starts_at + (spec->>'durationDays')::integer * interval '1 day'))) THEN
    RAISE EXCEPTION 'entitlement not included in the source product' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TABLE business_user_numbers (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  number varchar(10) NOT NULL UNIQUE CHECK (number ~ '^[1-9][0-9]{9}$'),
  issued_at timestamptz NOT NULL,
  source text NOT NULL CHECK (source IN ('NEW_USER','BACKFILL')),
  request_id text NOT NULL CHECK (length(request_id) BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE TABLE studio_operation_receipts (
  actor_id text NOT NULL REFERENCES studio_admin_users(id),
  request_id text NOT NULL CHECK (length(request_id) BETWEEN 1 AND 200),
  fingerprint text NOT NULL,
  action text NOT NULL,
  entity_id text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (actor_id, request_id)
);
--> statement-breakpoint
CREATE TABLE membership_tiers (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  enabled boolean NOT NULL,
  sort_order integer NOT NULL CHECK (sort_order >= 0),
  product_id text NOT NULL UNIQUE REFERENCES products(id),
  revision integer NOT NULL CHECK (revision > 0),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE TABLE membership_benefits (
  id text PRIMARY KEY,
  tier_id text NOT NULL REFERENCES membership_tiers(id),
  kind text NOT NULL CHECK (kind IN ('TEST_ACCESS','CONTENT_ACCESS','DISCOUNT_BPS','POINTS_MULTIPLIER_BPS','OTHER')),
  resource_id text NOT NULL,
  value integer NOT NULL CHECK (value >= 0),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 120),
  CHECK (kind <> 'DISCOUNT_BPS' OR value <= 10000),
  CHECK (kind <> 'POINTS_MULTIPLIER_BPS' OR value BETWEEN 10000 AND 100000),
  CHECK (kind NOT IN ('TEST_ACCESS','CONTENT_ACCESS') OR length(resource_id) > 0),
  UNIQUE (tier_id, kind, resource_id)
);
CREATE TABLE membership_plans (
  id text PRIMARY KEY,
  tier_id text NOT NULL REFERENCES membership_tiers(id),
  product_id text NOT NULL REFERENCES products(id),
  offer_id text NOT NULL UNIQUE REFERENCES offers(id),
  period_days integer NOT NULL CHECK (period_days BETWEEN 1 AND 3650),
  enabled boolean NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE TABLE user_memberships (
  user_id text PRIMARY KEY REFERENCES users(id),
  tier_id text NOT NULL REFERENCES membership_tiers(id),
  plan_id text REFERENCES membership_plans(id),
  entitlement_id text NOT NULL REFERENCES entitlements(id),
  source_order_id text REFERENCES orders(id),
  status text NOT NULL CHECK (status IN ('ACTIVE','REVOKED','EXPIRED')),
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > starts_at),
  revision integer NOT NULL CHECK (revision > 0),
  updated_at timestamptz NOT NULL
);
CREATE TABLE membership_events (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  tier_id text NOT NULL REFERENCES membership_tiers(id),
  kind text NOT NULL CHECK (kind IN ('GRANT','RENEW','UPGRADE','DOWNGRADE','ADJUST','REVOKE')),
  source_order_id text REFERENCES orders(id),
  actor_id text NOT NULL REFERENCES studio_admin_users(id),
  role_snapshot text NOT NULL,
  request_id text NOT NULL,
  reason text NOT NULL CHECK (length(reason) BETWEEN 2 AND 500),
  before_state jsonb,
  after_state jsonb NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX membership_events_user_idx ON membership_events(user_id, created_at);
--> statement-breakpoint
CREATE TABLE support_conversations (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  subject text NOT NULL CHECK (length(subject) BETWEEN 2 AND 120),
  status text NOT NULL CHECK (status IN ('NEW','ASSIGNED','WAITING_USER','WAITING_SUPPORT','TRANSFER_PENDING','CLOSED')),
  transfer_to text REFERENCES studio_admin_users(id),
  revision integer NOT NULL CHECK (revision > 0),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  closed_at timestamptz,
  CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL)),
  CHECK ((status = 'TRANSFER_PENDING') = (transfer_to IS NOT NULL))
);
CREATE INDEX support_conversations_user_idx ON support_conversations(user_id, updated_at);
CREATE TABLE support_participants (
  id text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES support_conversations(id),
  user_id text REFERENCES users(id),
  admin_id text REFERENCES studio_admin_users(id),
  joined_at timestamptz NOT NULL,
  CHECK ((user_id IS NULL) <> (admin_id IS NULL))
);
CREATE UNIQUE INDEX support_participants_user_uidx ON support_participants(conversation_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX support_participants_admin_uidx ON support_participants(conversation_id, admin_id) WHERE admin_id IS NOT NULL;
CREATE TABLE support_assignments (
  id text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES support_conversations(id),
  admin_id text NOT NULL REFERENCES studio_admin_users(id),
  assigned_by text NOT NULL REFERENCES studio_admin_users(id),
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  reason text NOT NULL,
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE UNIQUE INDEX support_one_primary_uidx ON support_assignments(conversation_id) WHERE ended_at IS NULL;
CREATE INDEX support_assignments_admin_idx ON support_assignments(admin_id, conversation_id);
CREATE TABLE support_messages (
  id text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES support_conversations(id),
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  author_user_id text REFERENCES users(id),
  author_admin_id text REFERENCES studio_admin_users(id),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  request_id text NOT NULL,
  created_at timestamptz NOT NULL,
  CHECK ((author_user_id IS NULL) <> (author_admin_id IS NULL))
);
CREATE UNIQUE INDEX support_user_message_request_uidx ON support_messages(author_user_id, request_id) WHERE author_user_id IS NOT NULL;
CREATE INDEX support_messages_conversation_idx ON support_messages(conversation_id, sequence);
CREATE TABLE support_internal_notes (
  id text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES support_conversations(id),
  author_admin_id text NOT NULL REFERENCES studio_admin_users(id),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  request_id text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE TABLE support_events (
  id text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES support_conversations(id),
  action text NOT NULL,
  actor_id text NOT NULL REFERENCES studio_admin_users(id),
  role_snapshot text NOT NULL,
  request_id text NOT NULL,
  before_state jsonb,
  after_state jsonb NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE TABLE support_receipts (
  conversation_id text NOT NULL REFERENCES support_conversations(id),
  user_id text NOT NULL REFERENCES users(id),
  last_read_sequence bigint NOT NULL CHECK (last_read_sequence >= 0),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);
--> statement-breakpoint
CREATE TABLE payment_channel_operations (
  provider text PRIMARY KEY CHECK (provider IN ('wechat_pay','alipay')),
  status text NOT NULL CHECK (status IN ('NOT_CONFIGURED','CONFIG_INCOMPLETE','DISABLED','ENABLED','DEGRADED')),
  configuration_present boolean NOT NULL,
  merchant_label text NOT NULL CHECK (length(merchant_label) <= 80),
  revision integer NOT NULL CHECK (revision > 0),
  updated_by text NOT NULL REFERENCES studio_admin_users(id),
  updated_at timestamptz NOT NULL,
  CHECK (status <> 'ENABLED' OR configuration_present)
);
CREATE TABLE refund_requests (
  id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders(id),
  payment_id text REFERENCES payment_attempts(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  reason text NOT NULL CHECK (length(reason) BETWEEN 2 AND 500),
  requester_id text NOT NULL REFERENCES studio_admin_users(id),
  approver_id text REFERENCES studio_admin_users(id),
  executor_id text REFERENCES studio_admin_users(id),
  status text NOT NULL CHECK (status IN ('REQUESTED','APPROVED','EXECUTION_PENDING','PROVIDER_PENDING','FAILED','COMPLETED','CANCELLED')),
  revision integer NOT NULL CHECK (revision > 0),
  requested_at timestamptz NOT NULL,
  approved_at timestamptz,
  execution_requested_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL,
  CHECK ((approver_id IS NULL) = (approved_at IS NULL)),
  CHECK ((executor_id IS NULL) = (execution_requested_at IS NULL)),
  CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL))
);
CREATE INDEX refund_requests_order_idx ON refund_requests(order_id, status);
CREATE TABLE refund_events (
  id text PRIMARY KEY,
  refund_id text NOT NULL REFERENCES refund_requests(id),
  from_status text,
  to_status text NOT NULL,
  actor_id text NOT NULL REFERENCES studio_admin_users(id),
  role_snapshot text NOT NULL,
  request_id text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE TABLE refund_provider_results (
  id text PRIMARY KEY,
  refund_id text NOT NULL REFERENCES refund_requests(id),
  provider text NOT NULL,
  provider_refund_id text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('PENDING','FAILED','COMPLETED')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  verified boolean NOT NULL CHECK (verified),
  received_at timestamptz NOT NULL,
  UNIQUE (provider, provider_refund_id, outcome)
);
--> statement-breakpoint
CREATE TABLE reconciliation_batches (
  id text PRIMARY KEY,
  provider text NOT NULL CHECK (provider IN ('wechat_pay','alipay')),
  period_start date NOT NULL,
  period_end date NOT NULL CHECK (period_end >= period_start),
  availability text NOT NULL CHECK (availability IN ('NOT_AVAILABLE_UNTIL_PAYMENT_CHANNEL_ENABLED','AVAILABLE')),
  status text NOT NULL CHECK (status IN ('AWAITING_CHANNEL','IMPORTED','REVIEW_REQUIRED','RECONCILED')),
  created_by text NOT NULL REFERENCES studio_admin_users(id),
  created_at timestamptz NOT NULL,
  CHECK (availability <> 'NOT_AVAILABLE_UNTIL_PAYMENT_CHANNEL_ENABLED' OR status = 'AWAITING_CHANNEL')
);
CREATE TABLE reconciliation_items (
  id text PRIMARY KEY,
  batch_id text NOT NULL REFERENCES reconciliation_batches(id),
  order_id text REFERENCES orders(id),
  payment_id text REFERENCES payment_attempts(id),
  refund_id text REFERENCES refund_requests(id),
  channel_transaction_reference text,
  internal_amount_cents integer NOT NULL CHECK (internal_amount_cents >= 0),
  channel_amount_cents integer CHECK (channel_amount_cents >= 0),
  fee_cents integer CHECK (fee_cents >= 0),
  difference_cents integer,
  result text NOT NULL CHECK (result IN ('CHANNEL_UNAVAILABLE','MATCHED','DIFFERENCE','MISSING_INTERNAL','MISSING_CHANNEL')),
  note text NOT NULL CHECK (length(note) <= 500),
  CHECK (result <> 'CHANNEL_UNAVAILABLE' OR (channel_transaction_reference IS NULL AND channel_amount_cents IS NULL AND fee_cents IS NULL AND difference_cents IS NULL))
);
--> statement-breakpoint
CREATE TABLE system_notifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('ORDER','REFUND','MEMBERSHIP','SYSTEM')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  entity_id text NOT NULL,
  created_at timestamptz NOT NULL,
  read_at timestamptz
);
CREATE INDEX system_notifications_user_idx ON system_notifications(user_id, created_at);
CREATE TABLE studio_content_review_submissions (
  id text PRIMARY KEY,
  test_id text NOT NULL REFERENCES studio_tests(id),
  draft_revision integer NOT NULL CHECK (draft_revision > 0),
  submitted_by text NOT NULL REFERENCES studio_admin_users(id),
  request_id text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL,
  UNIQUE (test_id, draft_revision)
);
--> statement-breakpoint
CREATE FUNCTION gate14b_reject_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Studio V2 history is append-only' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER business_number_immutable BEFORE UPDATE OR DELETE ON business_user_numbers FOR EACH ROW EXECUTE FUNCTION gate14b_reject_history_mutation();
CREATE TRIGGER membership_events_append_only BEFORE UPDATE OR DELETE ON membership_events FOR EACH ROW EXECUTE FUNCTION gate14b_reject_history_mutation();
CREATE TRIGGER support_messages_append_only BEFORE UPDATE OR DELETE ON support_messages FOR EACH ROW EXECUTE FUNCTION gate14b_reject_history_mutation();
CREATE TRIGGER support_notes_append_only BEFORE UPDATE OR DELETE ON support_internal_notes FOR EACH ROW EXECUTE FUNCTION gate14b_reject_history_mutation();
CREATE TRIGGER support_events_append_only BEFORE UPDATE OR DELETE ON support_events FOR EACH ROW EXECUTE FUNCTION gate14b_reject_history_mutation();
CREATE TRIGGER refund_events_append_only BEFORE UPDATE OR DELETE ON refund_events FOR EACH ROW EXECUTE FUNCTION gate14b_reject_history_mutation();
CREATE TRIGGER refund_provider_results_append_only BEFORE UPDATE OR DELETE ON refund_provider_results FOR EACH ROW EXECUTE FUNCTION gate14b_reject_history_mutation();
CREATE TRIGGER studio_operation_receipts_append_only BEFORE UPDATE OR DELETE ON studio_operation_receipts FOR EACH ROW EXECUTE FUNCTION gate14b_reject_history_mutation();
CREATE TRIGGER studio_content_review_append_only BEFORE UPDATE OR DELETE ON studio_content_review_submissions FOR EACH ROW EXECUTE FUNCTION gate14b_reject_history_mutation();

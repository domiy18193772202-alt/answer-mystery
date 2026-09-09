ALTER TABLE "users" DROP CONSTRAINT "users_status_check";
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_status_check" CHECK ("status" in ('active', 'disabled', 'deletion_requested', 'deletion_pending', 'deleted'));
--> statement-breakpoint
CREATE TABLE "account_deletion_requests" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "idempotency_key" text NOT NULL,
  "authority_token_hash" text NOT NULL,
  "request_fingerprint" text NOT NULL,
  "status" text NOT NULL,
  "requested_at" timestamp with time zone NOT NULL,
  "completed_at" timestamp with time zone,
  "deleted_attempt_count" integer NOT NULL,
  "deleted_result_snapshot_count" integer NOT NULL,
  "revoked_session_count" integer NOT NULL,
  CONSTRAINT "account_deletion_status_check" CHECK ("status" in ('requested', 'pending', 'completed')),
  CONSTRAINT "account_deletion_completion_check" CHECK (("status" = 'completed') = ("completed_at" is not null)),
  CONSTRAINT "account_deletion_counts_check" CHECK ("deleted_attempt_count" >= 0 and "deleted_result_snapshot_count" >= 0 and "revoked_session_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "account_deletion_requests" ADD CONSTRAINT "account_deletion_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE restrict;
--> statement-breakpoint
CREATE UNIQUE INDEX "account_deletion_authority_request_uidx" ON "account_deletion_requests" USING btree ("authority_token_hash", "idempotency_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "account_deletion_user_request_uidx" ON "account_deletion_requests" USING btree ("user_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX "account_deletion_status_idx" ON "account_deletion_requests" USING btree ("status", "requested_at");
--> statement-breakpoint
CREATE FUNCTION "am_guard_account_deletion_request"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status = 'completed' THEN
    RAISE EXCEPTION 'account deletion receipt is immutable' USING ERRCODE = '55000';
  END IF;
  IF ROW(NEW.id, NEW.user_id, NEW.idempotency_key, NEW.authority_token_hash, NEW.request_fingerprint, NEW.requested_at)
    IS DISTINCT FROM
    ROW(OLD.id, OLD.user_id, OLD.idempotency_key, OLD.authority_token_hash, OLD.request_fingerprint, OLD.requested_at) THEN
    RAISE EXCEPTION 'account deletion authority is immutable' USING ERRCODE = '55000';
  END IF;
  IF NOT (
    (OLD.status = 'requested' AND NEW.status = 'pending') OR
    (OLD.status = 'pending' AND NEW.status = 'completed')
  ) THEN
    RAISE EXCEPTION 'invalid account deletion transition' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "account_deletion_requests_immutable" BEFORE UPDATE OR DELETE ON "account_deletion_requests" FOR EACH ROW EXECUTE FUNCTION "am_guard_account_deletion_request"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "am_reject_immutable_change"() RETURNS trigger AS $$
DECLARE deletion_user text := current_setting('answer_mystery.account_deletion_user_id', true);
BEGIN
  IF TG_OP = 'DELETE' AND deletion_user IS NOT NULL AND deletion_user <> '' THEN
    IF TG_TABLE_NAME = 'result_snapshots' THEN
      IF EXISTS (
        SELECT 1 FROM test_attempts WHERE id = OLD.attempt_id AND user_id = deletion_user
      ) THEN RETURN OLD; END IF;
    ELSIF TG_TABLE_NAME = 'identity_claims' THEN
      IF OLD.target_user_id = deletion_user THEN RETURN OLD; END IF;
    ELSIF TG_TABLE_NAME = 'identity_claim_requests' THEN
      IF OLD.target_user_id = deletion_user THEN RETURN OLD; END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'immutable Gate 3C audit row cannot be changed' USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "am_guard_answer_mutation"() RETURNS trigger AS $$
DECLARE
  target_attempt_id text;
  target_status text;
  target_user_id text;
  deletion_user text := current_setting('answer_mystery.account_deletion_user_id', true);
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT status, user_id INTO target_status, target_user_id FROM test_attempts WHERE id = OLD.attempt_id;
    IF deletion_user IS NOT NULL AND deletion_user <> '' AND target_user_id = deletion_user THEN
      RETURN OLD;
    END IF;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    target_attempt_id := OLD.attempt_id;
    SELECT status INTO target_status FROM test_attempts WHERE id = target_attempt_id;
    IF target_status = 'completed' THEN
      RAISE EXCEPTION 'answers for a completed attempt are immutable' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    target_attempt_id := NEW.attempt_id;
    SELECT status INTO target_status FROM test_attempts WHERE id = target_attempt_id;
    IF target_status = 'completed' THEN
      RAISE EXCEPTION 'answers for a completed attempt are immutable' USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION am_gate6_immutable_row() RETURNS trigger AS $$
DECLARE deletion_user text := current_setting('answer_mystery.account_deletion_user_id', true);
BEGIN
  IF TG_OP = 'DELETE' AND deletion_user IS NOT NULL AND deletion_user <> '' THEN
    IF TG_TABLE_NAME = 'profile_snapshots' THEN
      IF OLD.owner_id = deletion_user OR EXISTS (
        SELECT 1 FROM identity_claims
        WHERE anonymous_identity_id = OLD.anonymous_owner_id AND target_user_id = deletion_user
      ) THEN RETURN OLD; END IF;
    ELSIF TG_TABLE_NAME = 'profile_sources' THEN
      IF EXISTS (
        SELECT 1 FROM profile_snapshots p
        WHERE p.id = OLD.profile_id AND (
          p.owner_id = deletion_user OR EXISTS (
            SELECT 1 FROM identity_claims
            WHERE anonymous_identity_id = p.anonymous_owner_id AND target_user_id = deletion_user
          )
        )
      ) THEN RETURN OLD; END IF;
    ELSIF TG_TABLE_NAME = 'share_links' THEN
      IF OLD.owner_id = deletion_user OR EXISTS (
        SELECT 1 FROM identity_claims
        WHERE anonymous_identity_id = OLD.anonymous_owner_id AND target_user_id = deletion_user
      ) OR EXISTS (
        SELECT 1 FROM result_snapshots r JOIN test_attempts a ON a.id = r.attempt_id
        WHERE r.id = OLD.source_result_id AND a.user_id = deletion_user
      ) OR EXISTS (
        SELECT 1 FROM profile_snapshots p
        WHERE p.id = OLD.source_profile_id AND p.owner_id = deletion_user
      ) THEN RETURN OLD; END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Gate 6 immutable record cannot be changed' USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION am_gate6_guard_referral() RETURNS trigger AS $$
DECLARE
  source share_links%ROWTYPE;
  resolved_inviter text;
  deletion_user text := current_setting('answer_mystery.account_deletion_user_id', true);
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF deletion_user IS NOT NULL AND deletion_user <> '' AND (
      OLD.inviter_id = deletion_user OR OLD.invitee_id = deletion_user OR EXISTS (
        SELECT 1 FROM identity_claims WHERE anonymous_identity_id = OLD.invitee_anonymous_id AND target_user_id = deletion_user
      ) OR EXISTS (
        SELECT 1 FROM share_links s
        WHERE s.id = OLD.source_share_id AND (
          s.owner_id = deletion_user OR EXISTS (
            SELECT 1 FROM identity_claims WHERE anonymous_identity_id = s.anonymous_owner_id AND target_user_id = deletion_user
          )
        )
      )
    ) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'referral audit cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'UPDATE' AND (ROW(NEW.id,NEW.source_share_id,NEW.invitee_anonymous_id,NEW.attributed_at) IS DISTINCT FROM ROW(OLD.id,OLD.source_share_id,OLD.invitee_anonymous_id,OLD.attributed_at) OR OLD.status <> 'ATTRIBUTED') THEN
    RAISE EXCEPTION 'referral attribution cannot be overwritten' USING ERRCODE = '55000';
  END IF;
  SELECT * INTO source FROM share_links WHERE id = NEW.source_share_id;
  resolved_inviter := source.owner_id;
  IF resolved_inviter IS NULL THEN SELECT target_user_id INTO resolved_inviter FROM identity_claims WHERE anonymous_identity_id = source.anonymous_owner_id; END IF;
  IF source.anonymous_owner_id = NEW.invitee_anonymous_id OR (NEW.inviter_id IS NOT NULL AND NEW.inviter_id IS DISTINCT FROM resolved_inviter) THEN RAISE EXCEPTION 'invalid direct inviter' USING ERRCODE = '23514'; END IF;
  IF NEW.status = 'QUALIFIED' THEN
    IF NOT EXISTS (SELECT 1 FROM identity_claims WHERE anonymous_identity_id = NEW.invitee_anonymous_id AND target_user_id = NEW.invitee_id) OR NOT EXISTS (SELECT 1 FROM test_attempts a JOIN result_snapshots r ON r.attempt_id=a.id AND r.supersedes_result_snapshot_id IS NULL WHERE a.id=NEW.qualifying_attempt_id AND a.user_id=NEW.invitee_id AND a.status='completed' AND a.started_at >= NEW.attributed_at) THEN
      RAISE EXCEPTION 'referral requires an owned completed and claimed result' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

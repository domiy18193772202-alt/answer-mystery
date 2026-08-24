CREATE FUNCTION "am_reject_immutable_change"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'immutable Gate 3C audit row cannot be changed'
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "result_snapshots_immutable"
BEFORE UPDATE OR DELETE ON "result_snapshots"
FOR EACH ROW EXECUTE FUNCTION "am_reject_immutable_change"();
--> statement-breakpoint
CREATE TRIGGER "identity_claims_immutable"
BEFORE UPDATE OR DELETE ON "identity_claims"
FOR EACH ROW EXECUTE FUNCTION "am_reject_immutable_change"();
--> statement-breakpoint
CREATE TRIGGER "identity_claim_requests_immutable"
BEFORE UPDATE OR DELETE ON "identity_claim_requests"
FOR EACH ROW EXECUTE FUNCTION "am_reject_immutable_change"();
--> statement-breakpoint
CREATE FUNCTION "am_guard_answer_mutation"() RETURNS trigger AS $$
DECLARE
  target_attempt_id text;
  target_status text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    target_attempt_id := OLD.attempt_id;
    SELECT status INTO target_status FROM test_attempts WHERE id = target_attempt_id;
    IF target_status = 'completed' THEN
      RAISE EXCEPTION 'answers for a completed attempt are immutable'
        USING ERRCODE = '55000';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    target_attempt_id := NEW.attempt_id;
    SELECT status INTO target_status FROM test_attempts WHERE id = target_attempt_id;
    IF target_status = 'completed' THEN
      RAISE EXCEPTION 'answers for a completed attempt are immutable'
        USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "answers_completed_attempt_guard"
BEFORE INSERT OR UPDATE OR DELETE ON "answers"
FOR EACH ROW EXECUTE FUNCTION "am_guard_answer_mutation"();
--> statement-breakpoint
CREATE FUNCTION "am_guard_attempt_change"() RETURNS trigger AS $$
DECLARE
  identity_status text;
  claim_anonymous_id text;
  claim_user_id text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.world_id IS DISTINCT FROM NEW.world_id
      OR OLD.test_id IS DISTINCT FROM NEW.test_id
      OR OLD.test_version IS DISTINCT FROM NEW.test_version
      OR OLD.model_version IS DISTINCT FROM NEW.model_version
      OR OLD.result_template_version IS DISTINCT FROM NEW.result_template_version
      OR OLD.origin_anonymous_identity_id IS DISTINCT FROM NEW.origin_anonymous_identity_id
      OR OLD.started_at IS DISTINCT FROM NEW.started_at THEN
      RAISE EXCEPTION 'pinned TestAttempt fields are immutable'
        USING ERRCODE = '55000';
    END IF;

    IF OLD.status <> NEW.status
      AND NOT (OLD.status = 'in_progress' AND NEW.status IN ('completed', 'abandoned')) THEN
      RAISE EXCEPTION 'invalid TestAttempt status transition'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  IF NEW.anonymous_identity_id IS NOT NULL THEN
    SELECT status INTO identity_status
      FROM anonymous_identities
      WHERE id = NEW.anonymous_identity_id;
    IF identity_status IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'anonymous attempts require an active identity'
        USING ERRCODE = '55000';
    END IF;
  ELSIF NEW.origin_anonymous_identity_id IS NOT NULL THEN
    SELECT anonymous_identity_id, target_user_id
      INTO claim_anonymous_id, claim_user_id
      FROM identity_claims
      WHERE id = NEW.ownership_claim_id;
    IF claim_anonymous_id IS DISTINCT FROM NEW.origin_anonymous_identity_id
      OR claim_user_id IS DISTINCT FROM NEW.user_id THEN
      RAISE EXCEPTION 'claimed attempt provenance does not match IdentityClaim'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "test_attempts_state_guard"
BEFORE INSERT OR UPDATE ON "test_attempts"
FOR EACH ROW EXECUTE FUNCTION "am_guard_attempt_change"();
--> statement-breakpoint
CREATE FUNCTION "am_guard_result_snapshot_insert"() RETURNS trigger AS $$
DECLARE
  attempt_row test_attempts%ROWTYPE;
BEGIN
  SELECT * INTO attempt_row FROM test_attempts WHERE id = NEW.attempt_id;
  IF attempt_row.id IS NULL
    OR attempt_row.status <> 'completed'
    OR attempt_row.test_version <> NEW.test_version
    OR attempt_row.model_version <> NEW.model_version
    OR attempt_row.result_template_version <> NEW.result_template_version THEN
    RAISE EXCEPTION 'ResultSnapshot must match a completed pinned TestAttempt'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "result_snapshots_insert_guard"
BEFORE INSERT ON "result_snapshots"
FOR EACH ROW EXECUTE FUNCTION "am_guard_result_snapshot_insert"();
--> statement-breakpoint
CREATE FUNCTION "am_guard_auth_session_insert"() RETURNS trigger AS $$
DECLARE
  identity_user_id text;
BEGIN
  SELECT user_id INTO identity_user_id FROM auth_identities WHERE id = NEW.auth_identity_id;
  IF identity_user_id IS DISTINCT FROM NEW.user_id THEN
    RAISE EXCEPTION 'AuthSessionCredential identity and user must match'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "auth_session_credentials_identity_guard"
BEFORE INSERT ON "auth_session_credentials"
FOR EACH ROW EXECUTE FUNCTION "am_guard_auth_session_insert"();
--> statement-breakpoint
CREATE FUNCTION "am_guard_guest_credential_insert"() RETURNS trigger AS $$
DECLARE
  identity_status text;
BEGIN
  SELECT status INTO identity_status
    FROM anonymous_identities
    WHERE id = NEW.anonymous_identity_id;
  IF identity_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'GuestSessionCredential requires an active identity'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "guest_session_credentials_identity_guard"
BEFORE INSERT ON "guest_session_credentials"
FOR EACH ROW EXECUTE FUNCTION "am_guard_guest_credential_insert"();

ALTER TABLE "referral_attributions" DROP CONSTRAINT "referral_visitor_present";--> statement-breakpoint
ALTER TABLE "referral_attributions" DROP CONSTRAINT "referral_qualification_check";--> statement-breakpoint
ALTER TABLE "share_links" DROP CONSTRAINT "share_owner_xor";--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD COLUMN "redacted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_visitor_present" CHECK ("referral_attributions"."redacted_at" is not null or "referral_attributions"."invitee_anonymous_id" is not null or "referral_attributions"."invitee_id" is not null);--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_qualification_check" CHECK (("referral_attributions"."status" = 'QUALIFIED') = (
        "referral_attributions"."qualified_at" is not null
        and (
          "referral_attributions"."redacted_at" is not null
          or ("referral_attributions"."inviter_id" is not null and "referral_attributions"."invitee_id" is not null and "referral_attributions"."qualifying_attempt_id" is not null)
        )
      ));--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_owner_xor" CHECK ((
        "share_links"."revoked_at" is null
        and (("share_links"."owner_id" is not null) <> ("share_links"."anonymous_owner_id" is not null))
      ) or (
        "share_links"."revoked_at" is not null
        and "share_links"."owner_id" is null
        and "share_links"."anonymous_owner_id" is null
      ));--> statement-breakpoint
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
    END IF;
  END IF;
  RAISE EXCEPTION 'Gate 6 immutable record cannot be changed' USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE FUNCTION am_gate13_guard_share_redaction() RETURNS trigger AS $$
DECLARE deletion_user text := current_setting('answer_mystery.account_deletion_user_id', true);
BEGIN
  IF TG_OP = 'UPDATE'
    AND deletion_user IS NOT NULL AND deletion_user <> ''
    AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
    AND (
      OLD.owner_id = deletion_user OR EXISTS (
        SELECT 1 FROM identity_claims
        WHERE anonymous_identity_id = OLD.anonymous_owner_id AND target_user_id = deletion_user
      ) OR EXISTS (
        SELECT 1 FROM result_snapshots r JOIN test_attempts a ON a.id = r.attempt_id
        WHERE r.id = OLD.source_result_id AND a.user_id = deletion_user
      ) OR EXISTS (
        SELECT 1 FROM profile_snapshots p
        WHERE p.id = OLD.source_profile_id AND (
          p.owner_id = deletion_user OR EXISTS (
            SELECT 1 FROM identity_claims
            WHERE anonymous_identity_id = p.anonymous_owner_id
              AND target_user_id = deletion_user
          )
        )
      )
    )
    AND ROW(NEW.id, NEW.created_at) IS NOT DISTINCT FROM ROW(OLD.id, OLD.created_at)
    AND NEW.owner_id IS NULL AND NEW.anonymous_owner_id IS NULL
    AND NEW.source_result_id IS NULL AND NEW.source_profile_id IS NULL
    AND NEW.public_code IS DISTINCT FROM OLD.public_code
    AND NEW.request_id LIKE 'deleted-request-%'
    AND NEW.fingerprint LIKE 'deleted-fingerprint-%'
    AND NEW.snapshot = '{"schemaVersion":1,"kind":"RESULT"}'::jsonb
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'share audit cannot be changed' USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER share_links_immutable ON share_links;--> statement-breakpoint
CREATE TRIGGER share_links_immutable BEFORE UPDATE OR DELETE ON share_links
FOR EACH ROW EXECUTE FUNCTION am_gate13_guard_share_redaction();--> statement-breakpoint
CREATE OR REPLACE FUNCTION am_gate6_guard_referral() RETURNS trigger AS $$
DECLARE
  source share_links%ROWTYPE;
  resolved_inviter text;
  deletion_user text := current_setting('answer_mystery.account_deletion_user_id', true);
  delete_invitee_guest boolean;
  delete_qualifying_attempt boolean;
  affected_by_deletion boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'referral audit cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'UPDATE' AND deletion_user IS NOT NULL AND deletion_user <> '' THEN
    delete_invitee_guest := EXISTS (
      SELECT 1 FROM identity_claims
      WHERE anonymous_identity_id = OLD.invitee_anonymous_id
        AND target_user_id = deletion_user
    );
    delete_qualifying_attempt := EXISTS (
      SELECT 1 FROM test_attempts
      WHERE id = OLD.qualifying_attempt_id AND user_id = deletion_user
    );
    affected_by_deletion := OLD.inviter_id = deletion_user
      OR OLD.invitee_id = deletion_user
      OR delete_invitee_guest
      OR delete_qualifying_attempt
      OR EXISTS (
        SELECT 1 FROM share_links s
        WHERE s.id = OLD.source_share_id AND (
          s.owner_id = deletion_user OR EXISTS (
            SELECT 1 FROM identity_claims
            WHERE anonymous_identity_id = s.anonymous_owner_id
              AND target_user_id = deletion_user
          )
        )
      );
    IF affected_by_deletion
      AND OLD.redacted_at IS NULL AND NEW.redacted_at IS NOT NULL
      AND ROW(NEW.id, NEW.source_share_id, NEW.attributed_at, NEW.qualified_at, NEW.status)
        IS NOT DISTINCT FROM
        ROW(OLD.id, OLD.source_share_id, OLD.attributed_at, OLD.qualified_at, OLD.status)
      AND NEW.inviter_id IS NOT DISTINCT FROM (
        CASE WHEN OLD.inviter_id = deletion_user THEN NULL ELSE OLD.inviter_id END
      )
      AND NEW.invitee_id IS NOT DISTINCT FROM (
        CASE WHEN OLD.invitee_id = deletion_user THEN NULL ELSE OLD.invitee_id END
      )
      AND NEW.invitee_anonymous_id IS NOT DISTINCT FROM (
        CASE WHEN delete_invitee_guest THEN NULL ELSE OLD.invitee_anonymous_id END
      )
      AND NEW.qualifying_attempt_id IS NOT DISTINCT FROM (
        CASE WHEN delete_qualifying_attempt THEN NULL ELSE OLD.qualifying_attempt_id END
      )
    THEN
      RETURN NEW;
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND (
    ROW(NEW.id,NEW.source_share_id,NEW.invitee_anonymous_id,NEW.attributed_at)
      IS DISTINCT FROM ROW(OLD.id,OLD.source_share_id,OLD.invitee_anonymous_id,OLD.attributed_at)
    OR NEW.redacted_at IS DISTINCT FROM OLD.redacted_at
    OR OLD.status <> 'ATTRIBUTED'
  ) THEN
    RAISE EXCEPTION 'referral attribution cannot be overwritten' USING ERRCODE = '55000';
  END IF;
  SELECT * INTO source FROM share_links WHERE id = NEW.source_share_id AND revoked_at IS NULL;
  resolved_inviter := source.owner_id;
  IF resolved_inviter IS NULL THEN
    SELECT target_user_id INTO resolved_inviter
    FROM identity_claims WHERE anonymous_identity_id = source.anonymous_owner_id;
  END IF;
  IF source.id IS NULL OR source.anonymous_owner_id = NEW.invitee_anonymous_id
    OR (NEW.inviter_id IS NOT NULL AND NEW.inviter_id IS DISTINCT FROM resolved_inviter)
  THEN
    RAISE EXCEPTION 'invalid direct inviter' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'QUALIFIED' THEN
    IF NOT EXISTS (
      SELECT 1 FROM identity_claims
      WHERE anonymous_identity_id = NEW.invitee_anonymous_id AND target_user_id = NEW.invitee_id
    ) OR NOT EXISTS (
      SELECT 1 FROM test_attempts a
      JOIN result_snapshots r ON r.attempt_id=a.id AND r.supersedes_result_snapshot_id IS NULL
      WHERE a.id=NEW.qualifying_attempt_id AND a.user_id=NEW.invitee_id
        AND a.status='completed' AND a.started_at >= NEW.attributed_at
    ) THEN
      RAISE EXCEPTION 'referral requires an owned completed and claimed result' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

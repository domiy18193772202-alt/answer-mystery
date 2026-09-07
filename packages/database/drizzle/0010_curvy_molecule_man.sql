ALTER TABLE "share_links" ADD COLUMN "source_profile_id" text;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_source_profile_id_profile_snapshots_id_fk" FOREIGN KEY ("source_profile_id") REFERENCES "public"."profile_snapshots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "test_attempts_guest_completed_timeline_idx" ON "test_attempts" USING btree ("anonymous_identity_id","completed_at","id") WHERE "test_attempts"."status" = 'completed' and "test_attempts"."anonymous_identity_id" is not null;--> statement-breakpoint
CREATE INDEX "test_attempts_user_completed_timeline_idx" ON "test_attempts" USING btree ("user_id","completed_at","id") WHERE "test_attempts"."status" = 'completed' and "test_attempts"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "profile_user_timeline_idx" ON "profile_snapshots" USING btree ("owner_id","profile_version","generated_at","id");--> statement-breakpoint
CREATE INDEX "profile_guest_timeline_idx" ON "profile_snapshots" USING btree ("anonymous_owner_id","profile_version","generated_at","id");--> statement-breakpoint
CREATE INDEX "share_source_profile_idx" ON "share_links" USING btree ("source_profile_id");--> statement-breakpoint
ALTER TABLE "profile_snapshots" ADD CONSTRAINT "profile_version_check" CHECK ("profile_snapshots"."profile_version" in ('STAGE_PROFILE_V1','STAGE_PROFILE_V2'));--> statement-breakpoint
ALTER TABLE "profile_snapshots" ADD CONSTRAINT "profile_version_data_check" CHECK ("profile_snapshots"."data"->>'profileVersion' = "profile_snapshots"."profile_version");--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_profile_source_check" CHECK ((
        ("share_links"."snapshot"->>'kind' = 'PROFILE' and "share_links"."snapshot"->>'schemaVersion' = '2' and "share_links"."source_profile_id" is not null and "share_links"."source_result_id" is null)
        or
        ("share_links"."snapshot"->>'kind' <> 'PROFILE' and "share_links"."snapshot"->>'schemaVersion' = '1' and "share_links"."source_profile_id" is null)
      ));--> statement-breakpoint
CREATE OR REPLACE FUNCTION am_gate6_guard_public_share() RETURNS trigger AS $$
DECLARE profile_summary jsonb;
BEGIN
  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(NEW.snapshot) AS key
    WHERE key NOT IN ('schemaVersion','kind','brand','worldName','worldSlug','testSlug','identityName','description','image','cta','profileSummary')
  ) THEN
    RAISE EXCEPTION 'unknown public share field' USING ERRCODE = '23514';
  END IF;

  IF NEW.snapshot->>'kind' = 'PROFILE' THEN
    profile_summary := NEW.snapshot->'profileSummary';
    IF jsonb_typeof(profile_summary) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'profile share requires a public profile summary' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(profile_summary) AS key
      WHERE key NOT IN ('dimensions','exploredWorldCount','completedTestFamilyCount','maturity','identities')
    ) THEN
      RAISE EXCEPTION 'unknown public profile summary field' USING ERRCODE = '23514';
    END IF;
    IF jsonb_typeof(profile_summary->'dimensions') IS DISTINCT FROM 'array'
       OR jsonb_typeof(profile_summary->'identities') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'invalid public profile summary arrays' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(profile_summary->'dimensions') AS item,
      LATERAL jsonb_object_keys(item) AS key
      WHERE key NOT IN ('dimensionId','value')
    ) OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(profile_summary->'identities') AS item,
      LATERAL jsonb_object_keys(item) AS key
      WHERE key NOT IN ('displayName','worldName')
    ) THEN
      RAISE EXCEPTION 'unknown public profile item field' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM profile_snapshots p
      WHERE p.id = NEW.source_profile_id
        AND p.profile_version = 'STAGE_PROFILE_V2'
        AND (
          (NEW.owner_id IS NOT NULL AND p.owner_id = NEW.owner_id)
          OR
          (NEW.anonymous_owner_id IS NOT NULL AND p.anonymous_owner_id = NEW.anonymous_owner_id)
        )
    ) THEN
      RAISE EXCEPTION 'profile share source must belong to the creator' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.snapshot ? 'profileSummary' THEN
    RAISE EXCEPTION 'profile summary is only allowed on profile shares' USING ERRCODE = '23514';
  END IF;

  IF NEW.source_result_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM result_snapshots r
    JOIN test_attempts a ON a.id = r.attempt_id
    WHERE r.id = NEW.source_result_id
      AND r.supersedes_result_snapshot_id IS NULL
      AND a.status = 'completed'
      AND (
        (NEW.owner_id IS NOT NULL AND a.user_id = NEW.owner_id)
        OR
        (NEW.anonymous_owner_id IS NOT NULL AND a.anonymous_identity_id = NEW.anonymous_owner_id)
      )
  ) THEN
    RAISE EXCEPTION 'share source must belong to the creator' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
ALTER TABLE analytics_events DROP CONSTRAINT analytics_name_allowlist;--> statement-breakpoint
ALTER TABLE analytics_events ADD CONSTRAINT analytics_name_allowlist CHECK (name IN ('landing_view','world_list_view','world_view','test_started','test_completed','result_viewed','save_archive_cta_viewed','identity_claimed','profile_viewed','profile_checkpoint_created','profile_timeline_viewed','retake_completed','profile_share_created','next_mystery_selected','collection_viewed','share_created','share_opened','share_landing_viewed','share_test_started','share_test_completed','share_claimed','referral_qualified','reward_earned','reward_spent','offer_viewed','checkout_started','order_created','mock_payment_completed','entitlement_granted'));

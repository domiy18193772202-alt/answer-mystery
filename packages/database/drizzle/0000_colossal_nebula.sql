CREATE TABLE "anonymous_identities" (
	"id" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "anonymous_identities_status_check" CHECK ("anonymous_identities"."status" in ('active', 'claimed', 'expired', 'revoked')),
	CONSTRAINT "anonymous_identities_time_order_check" CHECK ("anonymous_identities"."last_seen_at" >= "anonymous_identities"."created_at" and "anonymous_identities"."expires_at" > "anonymous_identities"."created_at")
);
--> statement-breakpoint
CREATE TABLE "answers" (
	"id" text PRIMARY KEY NOT NULL,
	"attempt_id" text NOT NULL,
	"question_id" text NOT NULL,
	"option_id" text NOT NULL,
	"answered_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_identities" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"provider" text NOT NULL,
	"provider_subject" text NOT NULL,
	"verified_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"disabled_at" timestamp with time zone,
	CONSTRAINT "auth_identities_provider_check" CHECK ("auth_identities"."provider" in ('mock', 'wechat', 'phone'))
);
--> statement-breakpoint
CREATE TABLE "auth_session_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"auth_identity_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"token_hash_key_version" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "auth_session_credentials_time_order_check" CHECK ("auth_session_credentials"."expires_at" > "auth_session_credentials"."created_at")
);
--> statement-breakpoint
CREATE TABLE "guest_session_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"anonymous_identity_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"token_hash_key_version" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "guest_session_credentials_time_order_check" CHECK ("guest_session_credentials"."last_used_at" >= "guest_session_credentials"."created_at" and "guest_session_credentials"."expires_at" > "guest_session_credentials"."created_at")
);
--> statement-breakpoint
CREATE TABLE "identity_claim_requests" (
	"target_user_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"claim_id" text NOT NULL,
	"anonymous_identity_id" text NOT NULL,
	"request_fingerprint" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "identity_claim_requests_pk" PRIMARY KEY("target_user_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "identity_claims" (
	"id" text PRIMARY KEY NOT NULL,
	"anonymous_identity_id" text NOT NULL,
	"target_user_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_fingerprint" text NOT NULL,
	"claimed_attempt_count" integer NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "identity_claims_attempt_count_check" CHECK ("identity_claims"."claimed_attempt_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "result_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"schema_version" integer NOT NULL,
	"attempt_id" text NOT NULL,
	"test_version" text NOT NULL,
	"model_version" text NOT NULL,
	"result_template_version" text NOT NULL,
	"answer_set_digest" text NOT NULL,
	"raw_dimension_scores" jsonb NOT NULL,
	"normalized_dimension_scores" jsonb NOT NULL,
	"local_dimension_scores" jsonb NOT NULL,
	"top_matches" jsonb NOT NULL,
	"final_character_id" text NOT NULL,
	"match_score" double precision NOT NULL,
	"result_content_snapshot" jsonb NOT NULL,
	"supersedes_result_snapshot_id" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "result_snapshots_schema_version_check" CHECK ("result_snapshots"."schema_version" = 1),
	CONSTRAINT "result_snapshots_match_score_check" CHECK ("result_snapshots"."match_score" >= 0 and "result_snapshots"."match_score" <= 100)
);
--> statement-breakpoint
CREATE TABLE "test_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"world_id" text NOT NULL,
	"test_id" text NOT NULL,
	"test_version" text NOT NULL,
	"model_version" text NOT NULL,
	"result_template_version" text NOT NULL,
	"anonymous_identity_id" text,
	"user_id" text,
	"origin_anonymous_identity_id" text,
	"ownership_claim_id" text,
	"status" text NOT NULL,
	"locale" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "test_attempts_status_check" CHECK ("test_attempts"."status" in ('in_progress', 'completed', 'abandoned')),
	CONSTRAINT "test_attempts_owner_xor_check" CHECK (("test_attempts"."anonymous_identity_id" is not null) <> ("test_attempts"."user_id" is not null)),
	CONSTRAINT "test_attempts_completion_check" CHECK (("test_attempts"."status" = 'completed') = ("test_attempts"."completed_at" is not null)),
	CONSTRAINT "test_attempts_provenance_check" CHECK ((
        "test_attempts"."anonymous_identity_id" is not null
        and "test_attempts"."origin_anonymous_identity_id" = "test_attempts"."anonymous_identity_id"
        and "test_attempts"."ownership_claim_id" is null
      ) or (
        "test_attempts"."user_id" is not null
        and (
          ("test_attempts"."origin_anonymous_identity_id" is null and "test_attempts"."ownership_claim_id" is null)
          or ("test_attempts"."origin_anonymous_identity_id" is not null and "test_attempts"."ownership_claim_id" is not null)
        )
      ))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "users_status_check" CHECK ("users"."status" in ('active', 'disabled', 'deletion_pending'))
);
--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_attempt_id_test_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."test_attempts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "auth_session_credentials" ADD CONSTRAINT "auth_session_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "auth_session_credentials" ADD CONSTRAINT "auth_session_credentials_auth_identity_id_auth_identities_id_fk" FOREIGN KEY ("auth_identity_id") REFERENCES "public"."auth_identities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "guest_session_credentials" ADD CONSTRAINT "guest_session_credentials_anonymous_identity_id_anonymous_identities_id_fk" FOREIGN KEY ("anonymous_identity_id") REFERENCES "public"."anonymous_identities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "identity_claim_requests" ADD CONSTRAINT "identity_claim_requests_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "identity_claim_requests" ADD CONSTRAINT "identity_claim_requests_claim_id_identity_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."identity_claims"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "identity_claim_requests" ADD CONSTRAINT "identity_claim_requests_anonymous_identity_id_anonymous_identities_id_fk" FOREIGN KEY ("anonymous_identity_id") REFERENCES "public"."anonymous_identities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "identity_claims" ADD CONSTRAINT "identity_claims_anonymous_identity_id_anonymous_identities_id_fk" FOREIGN KEY ("anonymous_identity_id") REFERENCES "public"."anonymous_identities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "identity_claims" ADD CONSTRAINT "identity_claims_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "result_snapshots" ADD CONSTRAINT "result_snapshots_attempt_id_test_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."test_attempts"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "result_snapshots" ADD CONSTRAINT "result_snapshots_supersedes_result_snapshot_id_result_snapshots_id_fk" FOREIGN KEY ("supersedes_result_snapshot_id") REFERENCES "public"."result_snapshots"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_anonymous_identity_id_anonymous_identities_id_fk" FOREIGN KEY ("anonymous_identity_id") REFERENCES "public"."anonymous_identities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_origin_anonymous_identity_id_anonymous_identities_id_fk" FOREIGN KEY ("origin_anonymous_identity_id") REFERENCES "public"."anonymous_identities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_ownership_claim_id_identity_claims_id_fk" FOREIGN KEY ("ownership_claim_id") REFERENCES "public"."identity_claims"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "anonymous_identities_status_expires_idx" ON "anonymous_identities" USING btree ("status","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "answers_attempt_question_uidx" ON "answers" USING btree ("attempt_id","question_id");--> statement-breakpoint
CREATE INDEX "answers_attempt_idx" ON "answers" USING btree ("attempt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_identities_provider_subject_uidx" ON "auth_identities" USING btree ("provider","provider_subject");--> statement-breakpoint
CREATE INDEX "auth_identities_user_idx" ON "auth_identities" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_session_credentials_token_hash_uidx" ON "auth_session_credentials" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "auth_session_credentials_user_idx" ON "auth_session_credentials" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "auth_session_credentials_expiry_idx" ON "auth_session_credentials" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "guest_session_credentials_token_hash_uidx" ON "guest_session_credentials" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "guest_session_credentials_anonymous_idx" ON "guest_session_credentials" USING btree ("anonymous_identity_id");--> statement-breakpoint
CREATE INDEX "guest_session_credentials_expiry_idx" ON "guest_session_credentials" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "identity_claim_requests_claim_idx" ON "identity_claim_requests" USING btree ("claim_id");--> statement-breakpoint
CREATE UNIQUE INDEX "identity_claims_anonymous_identity_uidx" ON "identity_claims" USING btree ("anonymous_identity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "identity_claims_user_idempotency_uidx" ON "identity_claims" USING btree ("target_user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "identity_claims_target_user_idx" ON "identity_claims" USING btree ("target_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "result_snapshots_canonical_attempt_uidx" ON "result_snapshots" USING btree ("attempt_id") WHERE "result_snapshots"."supersedes_result_snapshot_id" is null;--> statement-breakpoint
CREATE INDEX "result_snapshots_attempt_idx" ON "result_snapshots" USING btree ("attempt_id","created_at");--> statement-breakpoint
CREATE INDEX "result_snapshots_character_idx" ON "result_snapshots" USING btree ("final_character_id");--> statement-breakpoint
CREATE UNIQUE INDEX "test_attempts_guest_active_uidx" ON "test_attempts" USING btree ("anonymous_identity_id","test_id","test_version") WHERE "test_attempts"."status" = 'in_progress' and "test_attempts"."anonymous_identity_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "test_attempts_user_active_uidx" ON "test_attempts" USING btree ("user_id","test_id","test_version") WHERE "test_attempts"."status" = 'in_progress' and "test_attempts"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "test_attempts_guest_history_idx" ON "test_attempts" USING btree ("anonymous_identity_id","test_id","status","started_at");--> statement-breakpoint
CREATE INDEX "test_attempts_user_history_idx" ON "test_attempts" USING btree ("user_id","test_id","status","started_at");
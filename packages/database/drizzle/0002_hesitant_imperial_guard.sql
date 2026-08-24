CREATE TABLE "published_model_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"version_number" integer NOT NULL,
	"source_draft_revision" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "published_model_versions_version_check" CHECK ("published_model_versions"."version_number" > 0 and "published_model_versions"."source_draft_revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "published_result_template_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"version_number" integer NOT NULL,
	"source_draft_revision" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "published_result_template_versions_version_check" CHECK ("published_result_template_versions"."version_number" > 0 and "published_result_template_versions"."source_draft_revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "published_test_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"version_number" integer NOT NULL,
	"source_draft_revision" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "published_test_versions_version_check" CHECK ("published_test_versions"."version_number" > 0 and "published_test_versions"."source_draft_revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio_admin_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"admin_user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "studio_admin_sessions_time_check" CHECK ("studio_admin_sessions"."expires_at" > "studio_admin_sessions"."created_at")
);
--> statement-breakpoint
CREATE TABLE "studio_admin_users" (
	"id" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"role" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_admin_users_role_check" CHECK ("studio_admin_users"."role" in ('owner', 'admin', 'editor', 'analyst', 'finance', 'support')),
	CONSTRAINT "studio_admin_users_status_check" CHECK ("studio_admin_users"."status" in ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "studio_assets" (
	"id" text PRIMARY KEY NOT NULL,
	"stable_key" text NOT NULL,
	"kind" text NOT NULL,
	"url" text NOT NULL,
	"alt" text NOT NULL,
	"width" integer,
	"height" integer,
	"usage" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "studio_assets_kind_check" CHECK ("studio_assets"."kind" in ('image', 'video', 'audio', 'document')),
	CONSTRAINT "studio_assets_dimensions_check" CHECK (("studio_assets"."width" is null or "studio_assets"."width" > 0) and ("studio_assets"."height" is null or "studio_assets"."height" > 0)),
	CONSTRAINT "studio_assets_revision_check" CHECK ("studio_assets"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio_audit_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_canonical_imports" (
	"id" text PRIMARY KEY NOT NULL,
	"importer" text NOT NULL,
	"source_hash" text NOT NULL,
	"provenance" text NOT NULL,
	"world_id" text NOT NULL,
	"test_id" text NOT NULL,
	"imported_at" timestamp with time zone NOT NULL,
	"imported_by" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_character_vectors" (
	"character_id" text NOT NULL,
	"dimension_id" text NOT NULL,
	"value" double precision NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_character_vectors_pk" PRIMARY KEY("character_id","dimension_id"),
	CONSTRAINT "studio_character_vectors_value_check" CHECK ("studio_character_vectors"."value" >= 0 and "studio_character_vectors"."value" <= 100)
);
--> statement-breakpoint
CREATE TABLE "studio_characters" (
	"id" text PRIMARY KEY NOT NULL,
	"world_id" text NOT NULL,
	"stable_key" text NOT NULL,
	"name" text NOT NULL,
	"short_title" text NOT NULL,
	"summary" text NOT NULL,
	"keywords" jsonb NOT NULL,
	"free_explanation" text NOT NULL,
	"portrait_asset" text,
	"share_asset" text,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "studio_characters_status_check" CHECK ("studio_characters"."status" in ('draft', 'active', 'offline')),
	CONSTRAINT "studio_characters_revision_check" CHECK ("studio_characters"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio_commercial_configs" (
	"test_id" text PRIMARY KEY NOT NULL,
	"free_result_enabled" boolean NOT NULL,
	"deep_report_enabled" boolean NOT NULL,
	"display_price" integer NOT NULL,
	"currency" text NOT NULL,
	"paywall_title" text NOT NULL,
	"paywall_description" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "studio_commercial_configs_price_check" CHECK ("studio_commercial_configs"."display_price" >= 0),
	CONSTRAINT "studio_commercial_configs_currency_check" CHECK ("studio_commercial_configs"."currency" = 'CNY'),
	CONSTRAINT "studio_commercial_configs_revision_check" CHECK ("studio_commercial_configs"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio_current_publications" (
	"test_id" text PRIMARY KEY NOT NULL,
	"publication_id" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_global_dimensions" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"low_label" text NOT NULL,
	"high_label" text NOT NULL,
	"sort_order" integer NOT NULL,
	"read_only" boolean NOT NULL,
	CONSTRAINT "studio_global_dimensions_order_check" CHECK ("studio_global_dimensions"."sort_order" >= 0),
	CONSTRAINT "studio_global_dimensions_read_only_check" CHECK ("studio_global_dimensions"."read_only" = true)
);
--> statement-breakpoint
CREATE TABLE "studio_local_character_vectors" (
	"character_id" text NOT NULL,
	"test_id" text NOT NULL,
	"dimension_id" text NOT NULL,
	"value" double precision NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_local_character_vectors_pk" PRIMARY KEY("character_id","test_id","dimension_id"),
	CONSTRAINT "studio_local_character_vectors_value_check" CHECK ("studio_local_character_vectors"."value" >= 0 and "studio_local_character_vectors"."value" <= 100)
);
--> statement-breakpoint
CREATE TABLE "studio_local_dimensions" (
	"id" text PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"stable_key" text NOT NULL,
	"label" text NOT NULL,
	"low_label" text NOT NULL,
	"high_label" text NOT NULL,
	"model_weight" double precision NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "studio_local_dimensions_weight_check" CHECK ("studio_local_dimensions"."model_weight" >= 0 and "studio_local_dimensions"."model_weight" <= 100),
	CONSTRAINT "studio_local_dimensions_revision_check" CHECK ("studio_local_dimensions"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio_option_weights" (
	"option_id" text NOT NULL,
	"dimension_id" text NOT NULL,
	"weight" double precision NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_option_weights_pk" PRIMARY KEY("option_id","dimension_id"),
	CONSTRAINT "studio_option_weights_range_check" CHECK ("studio_option_weights"."weight" >= -100 and "studio_option_weights"."weight" <= 100)
);
--> statement-breakpoint
CREATE TABLE "studio_options" (
	"id" text PRIMARY KEY NOT NULL,
	"question_id" text NOT NULL,
	"stable_key" text NOT NULL,
	"sort_order" integer NOT NULL,
	"label" text NOT NULL,
	"description" text NOT NULL,
	"asset" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "studio_options_revision_check" CHECK ("studio_options"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio_publications" (
	"id" text PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"version_number" integer NOT NULL,
	"test_version_id" text NOT NULL,
	"model_version_id" text NOT NULL,
	"result_template_version_id" text NOT NULL,
	"status" text NOT NULL,
	"notes" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"published_by" text NOT NULL,
	CONSTRAINT "studio_publications_version_check" CHECK ("studio_publications"."version_number" > 0),
	CONSTRAINT "studio_publications_status_check" CHECK ("studio_publications"."status" in ('internal', 'published'))
);
--> statement-breakpoint
CREATE TABLE "studio_questions" (
	"id" text PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"stable_key" text NOT NULL,
	"sort_order" integer NOT NULL,
	"type" text NOT NULL,
	"prompt" text NOT NULL,
	"context" text NOT NULL,
	"helper_text" text NOT NULL,
	"required" boolean NOT NULL,
	"question_weight" double precision NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "studio_questions_type_check" CHECK ("studio_questions"."type" in ('single-choice', 'binary', 'slider', 'image-choice', 'ranking', 'multi-select')),
	CONSTRAINT "studio_questions_weight_check" CHECK ("studio_questions"."question_weight" >= 0 and "studio_questions"."question_weight" <= 100),
	CONSTRAINT "studio_questions_revision_check" CHECK ("studio_questions"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio_result_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"character_id" text NOT NULL,
	"locale" text NOT NULL,
	"headline" text NOT NULL,
	"tagline" text NOT NULL,
	"keywords" jsonb NOT NULL,
	"why_lines" jsonb NOT NULL,
	"free_summary" text NOT NULL,
	"deep_report_preview" text NOT NULL,
	"share_line" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "studio_result_templates_revision_check" CHECK ("studio_result_templates"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio_test_characters" (
	"test_id" text NOT NULL,
	"character_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "studio_test_characters_pk" PRIMARY KEY("test_id","character_id"),
	CONSTRAINT "studio_test_characters_order_check" CHECK ("studio_test_characters"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "studio_tests" (
	"id" text PRIMARY KEY NOT NULL,
	"world_id" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"subtitle" text NOT NULL,
	"description" text NOT NULL,
	"test_type" text NOT NULL,
	"status" text NOT NULL,
	"estimated_minutes" integer NOT NULL,
	"cover_asset" text,
	"hero_asset" text,
	"locale" text NOT NULL,
	"algorithm_version" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "studio_tests_type_check" CHECK ("studio_tests"."test_type" in ('mainline', 'side', 'social', 'stage')),
	CONSTRAINT "studio_tests_status_check" CHECK ("studio_tests"."status" in ('draft', 'internal', 'published', 'offline')),
	CONSTRAINT "studio_tests_minutes_check" CHECK ("studio_tests"."estimated_minutes" > 0),
	CONSTRAINT "studio_tests_revision_check" CHECK ("studio_tests"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio_worlds" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"short_description" text NOT NULL,
	"long_description" text NOT NULL,
	"status" text NOT NULL,
	"theme_key" text NOT NULL,
	"cover_asset" text,
	"hero_asset" text,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "studio_worlds_status_check" CHECK ("studio_worlds"."status" in ('draft', 'active', 'offline')),
	CONSTRAINT "studio_worlds_sort_order_check" CHECK ("studio_worlds"."sort_order" >= 0),
	CONSTRAINT "studio_worlds_revision_check" CHECK ("studio_worlds"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "published_model_versions" ADD CONSTRAINT "published_model_versions_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "published_result_template_versions" ADD CONSTRAINT "published_result_template_versions_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "published_test_versions" ADD CONSTRAINT "published_test_versions_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_admin_sessions" ADD CONSTRAINT "studio_admin_sessions_admin_user_id_studio_admin_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."studio_admin_users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_audit_logs" ADD CONSTRAINT "studio_audit_logs_actor_id_studio_admin_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."studio_admin_users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_canonical_imports" ADD CONSTRAINT "studio_canonical_imports_world_id_studio_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."studio_worlds"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_canonical_imports" ADD CONSTRAINT "studio_canonical_imports_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_canonical_imports" ADD CONSTRAINT "studio_canonical_imports_imported_by_studio_admin_users_id_fk" FOREIGN KEY ("imported_by") REFERENCES "public"."studio_admin_users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_character_vectors" ADD CONSTRAINT "studio_character_vectors_character_id_studio_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."studio_characters"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_character_vectors" ADD CONSTRAINT "studio_character_vectors_dimension_id_studio_global_dimensions_id_fk" FOREIGN KEY ("dimension_id") REFERENCES "public"."studio_global_dimensions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_characters" ADD CONSTRAINT "studio_characters_world_id_studio_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."studio_worlds"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_commercial_configs" ADD CONSTRAINT "studio_commercial_configs_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_current_publications" ADD CONSTRAINT "studio_current_publications_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_current_publications" ADD CONSTRAINT "studio_current_publications_publication_id_studio_publications_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."studio_publications"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_local_character_vectors" ADD CONSTRAINT "studio_local_character_vectors_character_id_studio_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."studio_characters"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_local_character_vectors" ADD CONSTRAINT "studio_local_character_vectors_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_local_character_vectors" ADD CONSTRAINT "studio_local_character_vectors_dimension_id_studio_local_dimensions_id_fk" FOREIGN KEY ("dimension_id") REFERENCES "public"."studio_local_dimensions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_local_dimensions" ADD CONSTRAINT "studio_local_dimensions_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_option_weights" ADD CONSTRAINT "studio_option_weights_option_id_studio_options_id_fk" FOREIGN KEY ("option_id") REFERENCES "public"."studio_options"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_options" ADD CONSTRAINT "studio_options_question_id_studio_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."studio_questions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_publications" ADD CONSTRAINT "studio_publications_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_publications" ADD CONSTRAINT "studio_publications_test_version_id_published_test_versions_id_fk" FOREIGN KEY ("test_version_id") REFERENCES "public"."published_test_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_publications" ADD CONSTRAINT "studio_publications_model_version_id_published_model_versions_id_fk" FOREIGN KEY ("model_version_id") REFERENCES "public"."published_model_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_publications" ADD CONSTRAINT "studio_publications_result_template_version_id_published_result_template_versions_id_fk" FOREIGN KEY ("result_template_version_id") REFERENCES "public"."published_result_template_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_publications" ADD CONSTRAINT "studio_publications_published_by_studio_admin_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."studio_admin_users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_questions" ADD CONSTRAINT "studio_questions_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_result_templates" ADD CONSTRAINT "studio_result_templates_character_id_studio_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."studio_characters"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_test_characters" ADD CONSTRAINT "studio_test_characters_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_test_characters" ADD CONSTRAINT "studio_test_characters_character_id_studio_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."studio_characters"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_tests" ADD CONSTRAINT "studio_tests_world_id_studio_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."studio_worlds"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "published_model_versions_test_version_uidx" ON "published_model_versions" USING btree ("test_id","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX "published_result_template_versions_test_version_uidx" ON "published_result_template_versions" USING btree ("test_id","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX "published_test_versions_test_version_uidx" ON "published_test_versions" USING btree ("test_id","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_admin_sessions_token_hash_uidx" ON "studio_admin_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "studio_admin_sessions_user_idx" ON "studio_admin_sessions" USING btree ("admin_user_id");--> statement-breakpoint
CREATE INDEX "studio_admin_sessions_expiry_idx" ON "studio_admin_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "studio_admin_users_status_idx" ON "studio_admin_users" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_assets_stable_key_uidx" ON "studio_assets" USING btree ("stable_key");--> statement-breakpoint
CREATE INDEX "studio_audit_logs_created_idx" ON "studio_audit_logs" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "studio_audit_logs_entity_idx" ON "studio_audit_logs" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "studio_audit_logs_actor_idx" ON "studio_audit_logs" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_canonical_imports_source_hash_uidx" ON "studio_canonical_imports" USING btree ("source_hash");--> statement-breakpoint
CREATE INDEX "studio_canonical_imports_test_idx" ON "studio_canonical_imports" USING btree ("test_id","imported_at");--> statement-breakpoint
CREATE INDEX "studio_character_vectors_dimension_idx" ON "studio_character_vectors" USING btree ("dimension_id");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_characters_world_key_uidx" ON "studio_characters" USING btree ("world_id","stable_key");--> statement-breakpoint
CREATE INDEX "studio_characters_world_status_idx" ON "studio_characters" USING btree ("world_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_global_dimensions_sort_uidx" ON "studio_global_dimensions" USING btree ("sort_order");--> statement-breakpoint
CREATE INDEX "studio_local_character_vectors_test_idx" ON "studio_local_character_vectors" USING btree ("test_id","dimension_id");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_local_dimensions_test_key_uidx" ON "studio_local_dimensions" USING btree ("test_id","stable_key");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_local_dimensions_test_order_uidx" ON "studio_local_dimensions" USING btree ("test_id","sort_order");--> statement-breakpoint
CREATE INDEX "studio_option_weights_dimension_idx" ON "studio_option_weights" USING btree ("dimension_id");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_options_question_key_uidx" ON "studio_options" USING btree ("question_id","stable_key");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_options_question_order_uidx" ON "studio_options" USING btree ("question_id","sort_order");--> statement-breakpoint
CREATE INDEX "studio_options_question_order_idx" ON "studio_options" USING btree ("question_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_publications_test_version_uidx" ON "studio_publications" USING btree ("test_id","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_publications_test_idempotency_uidx" ON "studio_publications" USING btree ("test_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "studio_publications_test_published_idx" ON "studio_publications" USING btree ("test_id","published_at");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_questions_test_key_uidx" ON "studio_questions" USING btree ("test_id","stable_key");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_questions_test_order_uidx" ON "studio_questions" USING btree ("test_id","sort_order");--> statement-breakpoint
CREATE INDEX "studio_questions_test_order_idx" ON "studio_questions" USING btree ("test_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_result_templates_character_locale_uidx" ON "studio_result_templates" USING btree ("character_id","locale");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_test_characters_order_uidx" ON "studio_test_characters" USING btree ("test_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_tests_slug_uidx" ON "studio_tests" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_tests_world_slug_uidx" ON "studio_tests" USING btree ("world_id","slug");--> statement-breakpoint
CREATE INDEX "studio_tests_world_status_idx" ON "studio_tests" USING btree ("world_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_worlds_slug_uidx" ON "studio_worlds" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "studio_worlds_status_sort_idx" ON "studio_worlds" USING btree ("status","sort_order");
--> statement-breakpoint
CREATE FUNCTION "am_studio_reject_immutable_change"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'immutable Studio publication or audit row cannot be changed'
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "published_test_versions_immutable"
BEFORE UPDATE OR DELETE ON "published_test_versions"
FOR EACH ROW EXECUTE FUNCTION "am_studio_reject_immutable_change"();
--> statement-breakpoint
CREATE TRIGGER "published_model_versions_immutable"
BEFORE UPDATE OR DELETE ON "published_model_versions"
FOR EACH ROW EXECUTE FUNCTION "am_studio_reject_immutable_change"();
--> statement-breakpoint
CREATE TRIGGER "published_result_template_versions_immutable"
BEFORE UPDATE OR DELETE ON "published_result_template_versions"
FOR EACH ROW EXECUTE FUNCTION "am_studio_reject_immutable_change"();
--> statement-breakpoint
CREATE TRIGGER "studio_publications_immutable"
BEFORE UPDATE OR DELETE ON "studio_publications"
FOR EACH ROW EXECUTE FUNCTION "am_studio_reject_immutable_change"();
--> statement-breakpoint
CREATE TRIGGER "studio_canonical_imports_immutable"
BEFORE UPDATE OR DELETE ON "studio_canonical_imports"
FOR EACH ROW EXECUTE FUNCTION "am_studio_reject_immutable_change"();
--> statement-breakpoint
CREATE TRIGGER "studio_audit_logs_immutable"
BEFORE UPDATE OR DELETE ON "studio_audit_logs"
FOR EACH ROW EXECUTE FUNCTION "am_studio_reject_immutable_change"();
--> statement-breakpoint
CREATE TRIGGER "studio_global_dimensions_immutable"
BEFORE UPDATE OR DELETE ON "studio_global_dimensions"
FOR EACH ROW EXECUTE FUNCTION "am_studio_reject_immutable_change"();
--> statement-breakpoint
CREATE FUNCTION "am_studio_guard_publication_insert"() RETURNS trigger AS $$
DECLARE
  test_version_row published_test_versions%ROWTYPE;
  model_version_row published_model_versions%ROWTYPE;
  result_version_row published_result_template_versions%ROWTYPE;
BEGIN
  SELECT * INTO test_version_row FROM published_test_versions WHERE id = NEW.test_version_id;
  SELECT * INTO model_version_row FROM published_model_versions WHERE id = NEW.model_version_id;
  SELECT * INTO result_version_row FROM published_result_template_versions WHERE id = NEW.result_template_version_id;

  IF test_version_row.test_id IS DISTINCT FROM NEW.test_id
    OR model_version_row.test_id IS DISTINCT FROM NEW.test_id
    OR result_version_row.test_id IS DISTINCT FROM NEW.test_id
    OR test_version_row.version_number IS DISTINCT FROM NEW.version_number
    OR model_version_row.version_number IS DISTINCT FROM NEW.version_number
    OR result_version_row.version_number IS DISTINCT FROM NEW.version_number THEN
    RAISE EXCEPTION 'Studio publication version tuple must match one test and version number'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "studio_publications_version_tuple_guard"
BEFORE INSERT ON "studio_publications"
FOR EACH ROW EXECUTE FUNCTION "am_studio_guard_publication_insert"();
--> statement-breakpoint
CREATE FUNCTION "am_studio_guard_current_publication"() RETURNS trigger AS $$
DECLARE
  publication_test_id text;
  publication_status text;
BEGIN
  SELECT test_id, status INTO publication_test_id, publication_status
    FROM studio_publications
    WHERE id = NEW.publication_id;

  IF publication_test_id IS DISTINCT FROM NEW.test_id
    OR publication_status IS DISTINCT FROM 'published' THEN
    RAISE EXCEPTION 'Studio current publication must reference a published version for the same test'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "studio_current_publication_guard"
BEFORE INSERT OR UPDATE ON "studio_current_publications"
FOR EACH ROW EXECUTE FUNCTION "am_studio_guard_current_publication"();
--> statement-breakpoint
CREATE FUNCTION "am_studio_guard_option_weight_dimension"() RETURNS trigger AS $$
DECLARE
  option_test_id text;
  global_dimension_exists boolean;
  local_dimension_test_id text;
BEGIN
  SELECT q.test_id INTO option_test_id
    FROM studio_options o
    JOIN studio_questions q ON q.id = o.question_id
    WHERE o.id = NEW.option_id;
  SELECT EXISTS(
    SELECT 1 FROM studio_global_dimensions WHERE id = NEW.dimension_id
  ) INTO global_dimension_exists;
  SELECT test_id INTO local_dimension_test_id
    FROM studio_local_dimensions
    WHERE id = NEW.dimension_id;

  IF NOT global_dimension_exists
    AND local_dimension_test_id IS DISTINCT FROM option_test_id THEN
    RAISE EXCEPTION 'Studio option weight dimension must be global or local to the option test'
      USING ERRCODE = '23503';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "studio_option_weights_dimension_guard"
BEFORE INSERT OR UPDATE ON "studio_option_weights"
FOR EACH ROW EXECUTE FUNCTION "am_studio_guard_option_weight_dimension"();

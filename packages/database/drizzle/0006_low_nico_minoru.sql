CREATE TABLE "studio_content_pack_imports" (
	"id" text PRIMARY KEY NOT NULL,
	"pack_id" text NOT NULL,
	"pack_revision" integer NOT NULL,
	"content_hash" text NOT NULL,
	"world_id" text NOT NULL,
	"test_id" text NOT NULL,
	"imported_at" timestamp with time zone NOT NULL,
	"imported_by" text NOT NULL,
	CONSTRAINT "studio_content_pack_imports_revision_check" CHECK ("studio_content_pack_imports"."pack_revision" > 0),
	CONSTRAINT "studio_content_pack_imports_hash_check" CHECK (length("studio_content_pack_imports"."content_hash") = 71)
);
--> statement-breakpoint
ALTER TABLE "studio_content_pack_imports" ADD CONSTRAINT "studio_content_pack_imports_world_id_studio_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."studio_worlds"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_content_pack_imports" ADD CONSTRAINT "studio_content_pack_imports_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "studio_content_pack_imports" ADD CONSTRAINT "studio_content_pack_imports_imported_by_studio_admin_users_id_fk" FOREIGN KEY ("imported_by") REFERENCES "public"."studio_admin_users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "studio_content_pack_imports_revision_uidx" ON "studio_content_pack_imports" USING btree ("pack_id","pack_revision");--> statement-breakpoint
CREATE INDEX "studio_content_pack_imports_pack_idx" ON "studio_content_pack_imports" USING btree ("pack_id","pack_revision","imported_at");--> statement-breakpoint
CREATE FUNCTION "am_gate5_guard_content_pack_import_change"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'content pack import record is immutable'
    USING ERRCODE = '55000', CONSTRAINT = 'studio_content_pack_imports_immutable';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "studio_content_pack_imports_immutable"
BEFORE UPDATE OR DELETE ON "studio_content_pack_imports"
FOR EACH ROW EXECUTE FUNCTION "am_gate5_guard_content_pack_import_change"();

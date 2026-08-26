CREATE TABLE "attempt_publication_bindings" (
	"attempt_id" text PRIMARY KEY NOT NULL,
	"publication_id" text NOT NULL,
	"test_version_id" text NOT NULL,
	"model_version_id" text NOT NULL,
	"result_template_version_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attempt_publication_bindings" ADD CONSTRAINT "attempt_publication_bindings_attempt_id_test_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."test_attempts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "attempt_publication_bindings" ADD CONSTRAINT "attempt_publication_bindings_publication_id_studio_publications_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."studio_publications"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "attempt_publication_bindings" ADD CONSTRAINT "attempt_publication_bindings_test_version_id_published_test_versions_id_fk" FOREIGN KEY ("test_version_id") REFERENCES "public"."published_test_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "attempt_publication_bindings" ADD CONSTRAINT "attempt_publication_bindings_model_version_id_published_model_versions_id_fk" FOREIGN KEY ("model_version_id") REFERENCES "public"."published_model_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "attempt_publication_bindings" ADD CONSTRAINT "attempt_publication_bindings_result_template_version_id_published_result_template_versions_id_fk" FOREIGN KEY ("result_template_version_id") REFERENCES "public"."published_result_template_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "attempt_publication_bindings_publication_idx" ON "attempt_publication_bindings" USING btree ("publication_id","attempt_id");--> statement-breakpoint
CREATE FUNCTION "am_gate5_guard_attempt_publication_binding"() RETURNS trigger AS $$
DECLARE
  attempt_row test_attempts%ROWTYPE;
  publication_row studio_publications%ROWTYPE;
  test_version_row published_test_versions%ROWTYPE;
  current_publication_id text;
BEGIN
  SELECT * INTO publication_row
    FROM studio_publications
    WHERE id = NEW.publication_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'attempt publication is unavailable'
      USING ERRCODE = '23514', CONSTRAINT = 'attempt_publication_bindings_current_guard';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(publication_row.test_id));

  SELECT * INTO attempt_row FROM test_attempts WHERE id = NEW.attempt_id;
  SELECT * INTO test_version_row FROM published_test_versions WHERE id = NEW.test_version_id;
  SELECT publication_id INTO current_publication_id
    FROM studio_current_publications
    WHERE test_id = publication_row.test_id;

  IF publication_row.status IS DISTINCT FROM 'published'
    OR current_publication_id IS DISTINCT FROM NEW.publication_id
    OR publication_row.test_version_id IS DISTINCT FROM NEW.test_version_id
    OR publication_row.model_version_id IS DISTINCT FROM NEW.model_version_id
    OR publication_row.result_template_version_id IS DISTINCT FROM NEW.result_template_version_id
    OR attempt_row.test_id IS DISTINCT FROM publication_row.test_id
    OR attempt_row.test_version IS DISTINCT FROM NEW.test_version_id
    OR attempt_row.model_version IS DISTINCT FROM NEW.model_version_id
    OR attempt_row.result_template_version IS DISTINCT FROM NEW.result_template_version_id
    OR attempt_row.world_id IS DISTINCT FROM test_version_row.snapshot->'world'->>'id'
    OR attempt_row.test_id IS DISTINCT FROM test_version_row.snapshot->'test'->>'id' THEN
    RAISE EXCEPTION 'attempt publication tuple is not the current published authority'
      USING ERRCODE = '23514', CONSTRAINT = 'attempt_publication_bindings_current_guard';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "attempt_publication_bindings_current_guard"
BEFORE INSERT ON "attempt_publication_bindings"
FOR EACH ROW EXECUTE FUNCTION "am_gate5_guard_attempt_publication_binding"();--> statement-breakpoint
CREATE FUNCTION "am_gate5_guard_attempt_publication_binding_change"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'attempt publication binding is immutable'
    USING ERRCODE = '55000', CONSTRAINT = 'attempt_publication_bindings_immutable';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "attempt_publication_bindings_immutable"
BEFORE UPDATE OR DELETE ON "attempt_publication_bindings"
FOR EACH ROW EXECUTE FUNCTION "am_gate5_guard_attempt_publication_binding_change"();

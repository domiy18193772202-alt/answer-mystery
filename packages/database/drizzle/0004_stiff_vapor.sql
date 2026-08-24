ALTER TABLE "studio_publications" ADD COLUMN "request_fingerprint" text;--> statement-breakpoint
ALTER TABLE "studio_publications" DISABLE TRIGGER "studio_publications_immutable";--> statement-breakpoint
UPDATE "studio_publications" AS publication
SET "request_fingerprint" =
  octet_length(publication."test_id")::text || ':' || publication."test_id" || '|' ||
  octet_length(test_version."source_draft_revision"::text)::text || ':' || test_version."source_draft_revision"::text || '|' ||
  octet_length(publication."status")::text || ':' || publication."status" || '|' ||
  octet_length(publication."notes")::text || ':' || publication."notes"
FROM "published_test_versions" AS test_version
WHERE test_version."id" = publication."test_version_id";--> statement-breakpoint
ALTER TABLE "studio_publications" ENABLE TRIGGER "studio_publications_immutable";--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "studio_publications" WHERE "request_fingerprint" IS NULL) THEN
    RAISE EXCEPTION 'cannot backfill Studio publication request fingerprints';
  END IF;
END;
$$;--> statement-breakpoint
ALTER TABLE "studio_publications" ALTER COLUMN "request_fingerprint" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_publications" ADD CONSTRAINT "studio_publications_request_fingerprint_check" CHECK (length("studio_publications"."request_fingerprint") > 0);--> statement-breakpoint
CREATE OR REPLACE FUNCTION "am_studio_guard_publication_insert"() RETURNS trigger AS $$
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
    OR result_version_row.version_number IS DISTINCT FROM NEW.version_number
    OR model_version_row.source_draft_revision IS DISTINCT FROM test_version_row.source_draft_revision
    OR result_version_row.source_draft_revision IS DISTINCT FROM test_version_row.source_draft_revision THEN
    RAISE EXCEPTION 'Studio publication version tuple must match one test, version number, and source draft revision'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE FUNCTION "am_studio_reject_world_relocation"() RETURNS trigger AS $$
BEGIN
  IF NEW.world_id IS DISTINCT FROM OLD.world_id THEN
    RAISE EXCEPTION 'Studio tests and characters cannot move between worlds through ordinary updates'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "studio_tests_world_immutable"
BEFORE UPDATE OF "world_id" ON "studio_tests"
FOR EACH ROW EXECUTE FUNCTION "am_studio_reject_world_relocation"();--> statement-breakpoint
CREATE TRIGGER "studio_characters_world_immutable"
BEFORE UPDATE OF "world_id" ON "studio_characters"
FOR EACH ROW EXECUTE FUNCTION "am_studio_reject_world_relocation"();--> statement-breakpoint
CREATE FUNCTION "am_studio_guard_test_character_world"() RETURNS trigger AS $$
DECLARE
  test_world_id text;
  character_world_id text;
BEGIN
  SELECT world_id INTO test_world_id FROM studio_tests WHERE id = NEW.test_id;
  SELECT world_id INTO character_world_id FROM studio_characters WHERE id = NEW.character_id;
  IF test_world_id IS NULL
    OR character_world_id IS NULL
    OR test_world_id IS DISTINCT FROM character_world_id THEN
    RAISE EXCEPTION 'Studio test-character links must stay within one world'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "studio_test_characters_world_guard"
BEFORE INSERT OR UPDATE ON "studio_test_characters"
FOR EACH ROW EXECUTE FUNCTION "am_studio_guard_test_character_world"();--> statement-breakpoint
CREATE FUNCTION "am_studio_guard_local_character_vector_scope"() RETURNS trigger AS $$
DECLARE
  dimension_test_id text;
  test_world_id text;
  character_world_id text;
  character_is_linked boolean;
BEGIN
  SELECT test_id INTO dimension_test_id FROM studio_local_dimensions WHERE id = NEW.dimension_id;
  SELECT world_id INTO test_world_id FROM studio_tests WHERE id = NEW.test_id;
  SELECT world_id INTO character_world_id FROM studio_characters WHERE id = NEW.character_id;
  SELECT EXISTS (
    SELECT 1 FROM studio_test_characters
    WHERE test_id = NEW.test_id AND character_id = NEW.character_id
  ) INTO character_is_linked;

  IF dimension_test_id IS NULL OR dimension_test_id IS DISTINCT FROM NEW.test_id THEN
    RAISE EXCEPTION 'Studio local character vector dimension must belong to the same test'
      USING ERRCODE = '23503';
  END IF;
  IF test_world_id IS NULL
    OR character_world_id IS NULL
    OR test_world_id IS DISTINCT FROM character_world_id
    OR NOT character_is_linked THEN
    RAISE EXCEPTION 'Studio local character vector character must be linked to the same-world test'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "studio_local_character_vectors_scope_guard"
BEFORE INSERT OR UPDATE ON "studio_local_character_vectors"
FOR EACH ROW EXECUTE FUNCTION "am_studio_guard_local_character_vector_scope"();

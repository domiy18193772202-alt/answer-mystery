CREATE TABLE "studio_test_dimension_weights" (
	"test_id" text NOT NULL,
	"dimension_id" text NOT NULL,
	"weight" double precision NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_test_dimension_weights_test_id_dimension_id_pk" PRIMARY KEY("test_id","dimension_id"),
	CONSTRAINT "studio_test_dimension_weights_range_check" CHECK ("studio_test_dimension_weights"."weight" >= 0 and "studio_test_dimension_weights"."weight" <= 100)
);
--> statement-breakpoint
ALTER TABLE "studio_audit_logs" ALTER COLUMN "before" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_audit_logs" ALTER COLUMN "after" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "studio_test_dimension_weights" ADD CONSTRAINT "studio_test_dimension_weights_test_id_studio_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."studio_tests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "studio_test_dimension_weights_dimension_idx" ON "studio_test_dimension_weights" USING btree ("dimension_id","test_id");--> statement-breakpoint
CREATE OR REPLACE FUNCTION answer_mystery_validate_test_dimension_weight()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM studio_global_dimensions WHERE id = NEW.dimension_id
  ) OR EXISTS (
    SELECT 1 FROM studio_local_dimensions
    WHERE id = NEW.dimension_id AND test_id = NEW.test_id
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'test dimension weight must reference a global dimension or a local dimension owned by the same test'
    USING ERRCODE = '23503';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "studio_test_dimension_weights_dimension_guard"
BEFORE INSERT OR UPDATE ON "studio_test_dimension_weights"
FOR EACH ROW EXECUTE FUNCTION answer_mystery_validate_test_dimension_weight();

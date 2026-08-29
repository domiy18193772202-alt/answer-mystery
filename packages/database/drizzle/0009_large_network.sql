ALTER TABLE "studio_questions" DROP CONSTRAINT "studio_questions_type_check";--> statement-breakpoint
ALTER TABLE "answers" ADD COLUMN "response" jsonb;--> statement-breakpoint
ALTER TABLE "answers" ADD COLUMN "presentation_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "studio_assets" ADD COLUMN "source_metadata" jsonb;--> statement-breakpoint
ALTER TABLE "studio_characters" ADD COLUMN "profile" jsonb;--> statement-breakpoint
ALTER TABLE "studio_questions" ADD COLUMN "presentation" jsonb;--> statement-breakpoint
ALTER TABLE "studio_tests" ADD COLUMN "experience" jsonb;--> statement-breakpoint
ALTER TABLE "test_attempts" ADD COLUMN "gender_preference" text;--> statement-breakpoint
ALTER TABLE "studio_questions" ADD CONSTRAINT "studio_questions_type_check" CHECK ("studio_questions"."type" in ('single-choice', 'binary', 'slider', 'image-choice', 'ranking', 'allocation', 'multi-select'));
--> statement-breakpoint
CREATE FUNCTION "am_guard_gate7_preference"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.gender_preference IS DISTINCT FROM NEW.gender_preference THEN
    RAISE EXCEPTION 'pinned gender preference is immutable' USING ERRCODE = '55000';
  END IF;
  IF NEW.gender_preference IS NOT NULL AND NEW.gender_preference NOT IN ('unrestricted','preferMale','preferFemale') THEN
    RAISE EXCEPTION 'invalid explicit gender preference' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "test_attempts_gate7_preference_guard" BEFORE INSERT OR UPDATE ON "test_attempts"
FOR EACH ROW EXECUTE FUNCTION "am_guard_gate7_preference"();

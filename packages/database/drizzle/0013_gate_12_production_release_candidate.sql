CREATE TABLE "rate_limit_buckets" (
  "namespace" text NOT NULL,
  "key_hash" text NOT NULL,
  "window_started_at" timestamp with time zone NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "request_count" integer NOT NULL,
  CONSTRAINT "rate_limit_buckets_pk" PRIMARY KEY ("namespace", "key_hash"),
  CONSTRAINT "rate_limit_key_hash_check" CHECK ("key_hash" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "rate_limit_time_check" CHECK ("expires_at" > "window_started_at"),
  CONSTRAINT "rate_limit_count_check" CHECK ("request_count" > 0)
);
--> statement-breakpoint
CREATE INDEX "rate_limit_buckets_expiry_idx" ON "rate_limit_buckets" USING btree ("namespace", "expires_at");

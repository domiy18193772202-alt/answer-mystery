CREATE TABLE "analytics_events" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"user_id" text,
	"anonymous_id" text,
	"world_id" text,
	"test_id" text,
	"version" text,
	"share_id" text,
	"dedupe_key" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entitlements" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"product_id" text NOT NULL,
	"type" text NOT NULL,
	"resource_id" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "entitlement_type" CHECK ("entitlements"."type" in ('TEST_ACCESS','REPORT_ACCESS','MEMBERSHIP','BUNDLE_ACCESS')),
	CONSTRAINT "entitlement_source" CHECK ("entitlements"."source_type" in ('ORDER','ENERGY','CAMPAIGN')),
	CONSTRAINT "entitlement_time" CHECK ("entitlements"."expires_at" is null or "entitlements"."expires_at" > "entitlements"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"title" text NOT NULL,
	"price_cents" integer NOT NULL,
	"active" boolean NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"revision" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "offer_price" CHECK ("offers"."price_cents" >= 0),
	CONSTRAINT "offer_time" CHECK ("offers"."expires_at" is null or "offers"."expires_at" > "offers"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" text PRIMARY KEY NOT NULL,
	"buyer_id" text NOT NULL,
	"product_id" text NOT NULL,
	"offer_id" text,
	"request_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"product_snapshot" jsonb NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	CONSTRAINT "order_money" CHECK ("orders"."amount_cents" >= 0 and "orders"."currency" = 'CNY'),
	CONSTRAINT "order_status" CHECK ("orders"."status" in ('CREATED','PENDING_PAYMENT','PAID','CANCELLED','EXPIRED','REFUNDED')),
	CONSTRAINT "order_time" CHECK ("orders"."expires_at" > "orders"."created_at"),
	CONSTRAINT "order_paid_at" CHECK (("orders"."status" in ('PAID','REFUNDED')) = ("orders"."paid_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "payment_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"provider" text NOT NULL,
	"provider_transaction_id" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "payment_provider" CHECK ("payment_attempts"."provider" = 'mock'),
	CONSTRAINT "payment_status" CHECK ("payment_attempts"."status" in ('PENDING','COMPLETED')),
	CONSTRAINT "payment_completion" CHECK (("payment_attempts"."status" = 'COMPLETED') = ("payment_attempts"."completed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"price_cents" integer NOT NULL,
	"currency" text NOT NULL,
	"status" text NOT NULL,
	"entitlements" jsonb NOT NULL,
	"availability" text NOT NULL,
	"energy_cost" integer,
	"membership_included" boolean NOT NULL,
	"local_test_only" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "product_money" CHECK ("products"."price_cents" >= 0 and "products"."currency" = 'CNY'),
	CONSTRAINT "product_type" CHECK ("products"."type" in ('TEST_ACCESS','REPORT_ACCESS','MEMBERSHIP','BUNDLE')),
	CONSTRAINT "product_status" CHECK ("products"."status" in ('DRAFT','ACTIVE','RETIRED')),
	CONSTRAINT "product_availability" CHECK ("products"."availability" in ('FREE','PAID','MEMBERSHIP','ENERGY','CAMPAIGN')),
	CONSTRAINT "product_energy" CHECK ("products"."energy_cost" is null or "products"."energy_cost" > 0)
);
--> statement-breakpoint
CREATE TABLE "profile_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text,
	"anonymous_owner_id" text,
	"profile_version" text NOT NULL,
	"source_fingerprint" text NOT NULL,
	"data" jsonb NOT NULL,
	"generated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "profile_owner_xor" CHECK (("profile_snapshots"."owner_id" is not null) <> ("profile_snapshots"."anonymous_owner_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "profile_sources" (
	"profile_id" text NOT NULL,
	"result_id" text NOT NULL,
	CONSTRAINT "profile_sources_profile_id_result_id_pk" PRIMARY KEY("profile_id","result_id")
);
--> statement-breakpoint
CREATE TABLE "referral_attributions" (
	"id" text PRIMARY KEY NOT NULL,
	"source_share_id" text NOT NULL,
	"inviter_id" text,
	"invitee_anonymous_id" text,
	"invitee_id" text,
	"attributed_at" timestamp with time zone NOT NULL,
	"qualified_at" timestamp with time zone,
	"qualifying_attempt_id" text,
	"status" text NOT NULL,
	CONSTRAINT "referral_visitor_present" CHECK ("referral_attributions"."invitee_anonymous_id" is not null or "referral_attributions"."invitee_id" is not null),
	CONSTRAINT "referral_not_self" CHECK ("referral_attributions"."inviter_id" is null or "referral_attributions"."invitee_id" is null or "referral_attributions"."inviter_id" <> "referral_attributions"."invitee_id"),
	CONSTRAINT "referral_status_check" CHECK ("referral_attributions"."status" in ('ATTRIBUTED','QUALIFIED','REJECTED')),
	CONSTRAINT "referral_qualification_check" CHECK (("referral_attributions"."status" = 'QUALIFIED') = ("referral_attributions"."qualified_at" is not null and "referral_attributions"."inviter_id" is not null and "referral_attributions"."invitee_id" is not null and "referral_attributions"."qualifying_attempt_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "reward_ledger" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"kind" text NOT NULL,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"reverses_entry_id" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ledger_amount_kind" CHECK (("reward_ledger"."kind" = 'EARN' and "reward_ledger"."amount" > 0) or ("reward_ledger"."kind" in ('SPEND','EXPIRE') and "reward_ledger"."amount" < 0) or ("reward_ledger"."kind" in ('REVERSAL','ADJUST') and "reward_ledger"."amount" <> 0)),
	CONSTRAINT "ledger_source_type" CHECK ("reward_ledger"."source_type" in ('REFERRAL','REDEMPTION','REVERSAL','OFFICIAL_GIFT','EXPIRY')),
	CONSTRAINT "ledger_reversal_reference" CHECK (("reward_ledger"."kind" = 'REVERSAL') = ("reward_ledger"."reverses_entry_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "reward_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"event" text NOT NULL,
	"amount" integer NOT NULL,
	"active" boolean NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"per_inviter_limit" integer NOT NULL,
	"revision" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "reward_rule_amount" CHECK ("reward_rules"."amount" > 0 and "reward_rules"."per_inviter_limit" > 0),
	CONSTRAINT "reward_rule_event" CHECK ("reward_rules"."event" in ('REFERRAL_QUALIFIED','IDENTITY_BOUND','PURCHASE','CAMPAIGN','OFFICIAL_GIFT')),
	CONSTRAINT "reward_rule_time" CHECK ("reward_rules"."expires_at" is null or "reward_rules"."expires_at" > "reward_rules"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "share_links" (
	"id" text PRIMARY KEY NOT NULL,
	"public_code" text NOT NULL,
	"owner_id" text,
	"anonymous_owner_id" text,
	"request_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"source_result_id" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "share_owner_xor" CHECK (("share_links"."owner_id" is not null) <> ("share_links"."anonymous_owner_id" is not null)),
	CONSTRAINT "share_public_code_format" CHECK ("share_links"."public_code" ~ '^[A-Za-z0-9_-]{43}$')
);
--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_anonymous_id_anonymous_identities_id_fk" FOREIGN KEY ("anonymous_id") REFERENCES "public"."anonymous_identities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_share_id_share_links_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."share_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_buyer_id_users_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_snapshots" ADD CONSTRAINT "profile_snapshots_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_snapshots" ADD CONSTRAINT "profile_snapshots_anonymous_owner_id_anonymous_identities_id_fk" FOREIGN KEY ("anonymous_owner_id") REFERENCES "public"."anonymous_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_sources" ADD CONSTRAINT "profile_sources_profile_id_profile_snapshots_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profile_snapshots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_sources" ADD CONSTRAINT "profile_sources_result_id_result_snapshots_id_fk" FOREIGN KEY ("result_id") REFERENCES "public"."result_snapshots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_source_share_id_share_links_id_fk" FOREIGN KEY ("source_share_id") REFERENCES "public"."share_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_inviter_id_users_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_invitee_anonymous_id_anonymous_identities_id_fk" FOREIGN KEY ("invitee_anonymous_id") REFERENCES "public"."anonymous_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_invitee_id_users_id_fk" FOREIGN KEY ("invitee_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_qualifying_attempt_id_test_attempts_id_fk" FOREIGN KEY ("qualifying_attempt_id") REFERENCES "public"."test_attempts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_ledger" ADD CONSTRAINT "reward_ledger_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_ledger" ADD CONSTRAINT "reward_ledger_reverses_entry_id_reward_ledger_id_fk" FOREIGN KEY ("reverses_entry_id") REFERENCES "public"."reward_ledger"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_anonymous_owner_id_anonymous_identities_id_fk" FOREIGN KEY ("anonymous_owner_id") REFERENCES "public"."anonymous_identities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_source_result_id_result_snapshots_id_fk" FOREIGN KEY ("source_result_id") REFERENCES "public"."result_snapshots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_dedupe_unique" ON "analytics_events" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "analytics_event_time_idx" ON "analytics_events" USING btree ("name","occurred_at");--> statement-breakpoint
CREATE INDEX "analytics_user_time_idx" ON "analytics_events" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "analytics_guest_time_idx" ON "analytics_events" USING btree ("anonymous_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "entitlement_grant_unique" ON "entitlements" USING btree ("owner_id","source_type","source_id","type","resource_id");--> statement-breakpoint
CREATE INDEX "entitlement_owner_idx" ON "entitlements" USING btree ("owner_id","type","resource_id");--> statement-breakpoint
CREATE UNIQUE INDEX "order_buyer_request_unique" ON "orders" USING btree ("buyer_id","request_id");--> statement-breakpoint
CREATE INDEX "orders_created_idx" ON "orders" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_order_unique" ON "payment_attempts" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_provider_transaction_unique" ON "payment_attempts" USING btree ("provider","provider_transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "profile_user_source_unique" ON "profile_snapshots" USING btree ("owner_id","source_fingerprint");--> statement-breakpoint
CREATE UNIQUE INDEX "profile_guest_source_unique" ON "profile_snapshots" USING btree ("anonymous_owner_id","source_fingerprint");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_guest_unique" ON "referral_attributions" USING btree ("invitee_anonymous_id");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_user_unique" ON "referral_attributions" USING btree ("invitee_id");--> statement-breakpoint
CREATE INDEX "referral_inviter_idx" ON "referral_attributions" USING btree ("inviter_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_owner_request_unique" ON "reward_ledger" USING btree ("owner_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_reversal_unique" ON "reward_ledger" USING btree ("reverses_entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_owner_source_unique" ON "reward_ledger" USING btree ("owner_id","source_type","source_id");--> statement-breakpoint
CREATE INDEX "ledger_owner_created_idx" ON "reward_ledger" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reward_rule_active_event_unique" ON "reward_rules" USING btree ("event") WHERE "reward_rules"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "share_public_code_unique" ON "share_links" USING btree ("public_code");--> statement-breakpoint
CREATE UNIQUE INDEX "share_user_request_unique" ON "share_links" USING btree ("owner_id","request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "share_guest_request_unique" ON "share_links" USING btree ("anonymous_owner_id","request_id");
ALTER TABLE "auth_identities" DROP CONSTRAINT "auth_identities_provider_check";--> statement-breakpoint
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_provider_check" CHECK ("auth_identities"."provider" in ('mock', 'wechat', 'phone', 'web_credentials'));--> statement-breakpoint
CREATE TABLE "web_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"auth_identity_id" text NOT NULL,
	"login_name_normalized" text NOT NULL,
	"display_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"password_salt" text NOT NULL,
	"password_hash_algorithm" text NOT NULL,
	"recovery_hash" text NOT NULL,
	"recovery_salt" text NOT NULL,
	"recovery_hash_algorithm" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "web_credentials_login_name_check" CHECK ("web_credentials"."login_name_normalized" ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
	CONSTRAINT "web_credentials_display_name_check" CHECK (char_length("web_credentials"."display_name") between 1 and 40),
	CONSTRAINT "web_credentials_hash_algorithm_check" CHECK ("web_credentials"."password_hash_algorithm" = 'scrypt-v2-hmac-sha256' and "web_credentials"."recovery_hash_algorithm" = 'scrypt-v2-hmac-sha256'),
	CONSTRAINT "web_credentials_secret_material_check" CHECK (char_length("web_credentials"."password_hash") >= 40 and char_length("web_credentials"."password_salt") >= 20 and char_length("web_credentials"."recovery_hash") >= 40 and char_length("web_credentials"."recovery_salt") >= 20),
	CONSTRAINT "web_credentials_time_order_check" CHECK ("web_credentials"."updated_at" >= "web_credentials"."created_at")
);--> statement-breakpoint
ALTER TABLE "web_credentials" ADD CONSTRAINT "web_credentials_auth_identity_id_auth_identities_id_fk" FOREIGN KEY ("auth_identity_id") REFERENCES "public"."auth_identities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "web_credentials_auth_identity_unique" ON "web_credentials" USING btree ("auth_identity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "web_credentials_login_name_unique" ON "web_credentials" USING btree ("login_name_normalized");

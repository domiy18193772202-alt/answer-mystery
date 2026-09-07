CREATE TABLE "local_mock_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"auth_identity_id" text NOT NULL,
	"login_name_normalized" text NOT NULL,
	"display_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"password_salt" text NOT NULL,
	"password_hash_algorithm" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "local_mock_credentials_login_name_check" CHECK ("local_mock_credentials"."login_name_normalized" ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
	CONSTRAINT "local_mock_credentials_display_name_check" CHECK (char_length("local_mock_credentials"."display_name") between 1 and 40),
	CONSTRAINT "local_mock_credentials_hash_algorithm_check" CHECK ("local_mock_credentials"."password_hash_algorithm" = 'scrypt-v1'),
	CONSTRAINT "local_mock_credentials_secret_material_check" CHECK (char_length("local_mock_credentials"."password_hash") >= 40 and char_length("local_mock_credentials"."password_salt") >= 20)
);
--> statement-breakpoint
ALTER TABLE "local_mock_credentials" ADD CONSTRAINT "local_mock_credentials_auth_identity_id_auth_identities_id_fk" FOREIGN KEY ("auth_identity_id") REFERENCES "public"."auth_identities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "local_mock_credentials_auth_identity_unique" ON "local_mock_credentials" USING btree ("auth_identity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "local_mock_credentials_login_name_unique" ON "local_mock_credentials" USING btree ("login_name_normalized");
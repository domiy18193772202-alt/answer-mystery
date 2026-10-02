-- Gate14A local candidate only. No production migration was executed.
ALTER TABLE studio_audit_logs ADD COLUMN role_snapshot text;
--> statement-breakpoint
ALTER TABLE studio_audit_logs ADD COLUMN request_id text;

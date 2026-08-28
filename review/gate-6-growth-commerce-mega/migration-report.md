# Migration report

## Executed scope

Only dedicated local PostgreSQL container `answer-mystery-gate6-postgres`, label `answer-mystery.scope=gate6-local-test`, bind `127.0.0.1:55436`. Generated credentials are not in this package. No existing formal/production database was cleared or migrated.

New migrations: `0007_burly_forgotten_one.sql` and `0008_curved_synch.sql`. Applied SQL was not edited after application. Total migration journal: 9 entries (baseline 7 + new 2).

## Verified paths

1. A clean isolated database migrated through the complete journal and exposed all twelve growth tables.
2. The upgrade regression creates a baseline database through 0006, preserves actual completed canonical results, owners and published content, then applies 0007/0008.
3. Repeated migration application is idempotent; the upgrade test checks retained canonical data and publication relationships.
4. Dedicated root and synthetic browser-review databases were migrated and inspected. Both have 48 tables and 37 distinct triggers; the browser database has 9 migration records.
5. `db:check` requires the complete old and new schema/guard set and passed.

Evidence: full integration suite 126/126 in `logs/full-integration.log`; upgrade test in `tests/integration/gate-6-growth-commerce-postgres.integration.test.ts`; final database reports in `logs/database-check-final.log` and `logs/database-browser-truth.log`.

This is not production rollout or production rollback evidence. No down migration or destructive reset was run on pre-existing data.

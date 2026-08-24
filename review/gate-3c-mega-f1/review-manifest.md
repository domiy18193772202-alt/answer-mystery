# Gate 3C MEGA F1 Review Manifest

`PACKAGE_SCOPE=ALL_CURRENT_UNCOMMITTED_GATE_3C_SOURCE_AND_EVIDENCE`

`HUMAN_VISUAL_ACCEPTANCE=PENDING`

## Required review entry points

- `DESIGN.md` — long-term visual, motion, interaction, accessibility, and copy contract.
- `review/gate-3c-mega-f1/technical-verification.md` — authoritative technical receipt.
- `review/gate-3c-mega-f1/browser-evidence.md` — viewport and keyboard evidence map.
- `review/gate-3c-mega-f1/motion-evidence.md` — per-motion-category evidence.
- `review/gate-3c-mega-f1/browser/` — independent F1 screenshots.
- `packages/database/drizzle/` — PostgreSQL schema and migrations.
- `packages/database/src/postgres/` — durable repositories and services.
- `apps/client/app/_server/` and `apps/client/app/api/` — server-only runtime and API routes.
- `tests/integration/gate-3c-postgres.integration.test.ts` — real PostgreSQL, concurrency,
  rollback, retention, query-plan, immutability, and parity coverage.
- `tests/gate-3c-mega-f1-motion-contract.test.ts` — motion/accessibility contract coverage.

## Browser evidence counts

```text
320x812_REQUIRED_STATES=10
375x812_REQUIRED_STATES=16
1440x900_REQUIRED_STATES=10
CONSOLE_WARNINGS=0
CONSOLE_ERRORS=0
HORIZONTAL_OVERFLOW=0
```

Additional review-only files include world-transition middle frames and full-height two/three
history screenshots.

## Source-set rule

The final package must be generated from the union of:

```text
git diff --name-only 5a92c24d32e2a6397f7a7d1ad938eca11eb9de0d
git ls-files --others --exclude-standard
```

The package script normalizes and de-duplicates that set. It excludes actual environment files
and paths under `.git`, `node_modules`, `.next`, `dist`, and `coverage`. `.env.example` is retained
because it contains placeholders only.

## Explicit exclusions

```text
.git
node_modules
.next
dist
coverage
database volumes
actual .env files
secrets and private keys
runtime credentials
```

## Scope declarations

```text
REAL_WECHAT_AUTH_CONNECTED=NO
REAL_PHONE_SMS_CONNECTED=NO
REAL_PAYMENT_CONNECTED=NO
REAL_USER_DATA_USED=NO
CLOUD_RESOURCE_CREATED=NO
PRODUCTION_DEPLOYED=NO
GIT_ADD_PERFORMED=NO
GIT_COMMIT_PERFORMED=NO
GIT_PUSH_PERFORMED=NO
```

The ZIP-level `REVIEW_MANIFEST.txt` is generated during packaging and records the exact branch,
baseline, current HEAD, source file count, and packaged file list. ZIP entry count, source-set
comparison, excluded-path check, and SHA-256 are verified after archive creation and reported in
the final receipt.

`ANSWER_MYSTERY_RESULT=READY_FOR_GATE_3C_MEGA_F1_REVIEW`

This manifest is a technical handoff only. It does not set `PASS_LOCKED`.

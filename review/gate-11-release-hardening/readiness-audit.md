# Gate 11 Release Hardening Readiness Audit

Audit baseline: `9a6225bf7987862ac62a407a365b130fce97c1a5` on `codex/v1-gate10-china-production-foundation`.

Audit date: 2026-09-09 (Asia/Shanghai).

This is a pre-implementation engineering audit. `READY` means an existing code boundary can be reused; it does not mean production deployment, legal approval, WeChat approval, commercial-asset approval, or real-device acceptance.

## READY

- Canonical users, WeChat auth identities, guest credentials, opaque authenticated sessions, identity claims, attempts, answers, immutable ResultSnapshots, and Stage Profile V2 checkpoints already have explicit repository or service boundaries.
- Server authority is derived from opaque session credentials. Mini Program request bodies do not currently choose the authenticated user.
- Guest-to-WeChat claim is transactional and revokes guest credentials after ownership transfer.
- Core PostgreSQL persistence has a read-only `SELECT 1` ping and a bounded connection timeout.
- Liveness and readiness routes are separate. The liveness route has no dependency probe.
- WeChat code exchange has a bounded timeout, no automatic retry of the single-use code, a response-size cap, and safe response parsing.
- Gate 10 provides four explicit environments, fail-closed production secrets/origins/persistence checks, server-only AppSecret handling, a production asset allowlist, and text-first image fallback.
- ResultSnapshot, published/history, guest-first, retake, result projection, Stage Profile V2, and two-tab Mini Program semantics are reusable and are `DO_NOT_CHANGE` below.

## PARTIAL

- `users.status` has `active`, `disabled`, and `deletion_pending`, but there is no complete account-deletion state transition, deletion receipt, or terminal `deleted` state.
- Single-session revocation exists; bulk revocation by account and post-deletion retry semantics do not.
- WeChat identities support disabled-state checks, but there is no explicit unlink policy/service.
- The existing in-process limiter has per-operation buckets, but no `RateLimitStore`, shared-store readiness, or multi-instance guard.
- Migrations are ordered and explicit, but the current runner is local-only, has no status/dry-run command, no production confirmation boundary, and no concurrency lock.
- Readiness checks core and published persistence, but not schema compatibility, growth persistence, the rate-limit store, or the complete production startup gate.
- Runtime pools expose `close()`, but Next owns the HTTP listener and there is no verified hosting-level SIGTERM/SIGINT drain contract.
- Commercial assets have a Gate 10 approved-only manifest, but approval completeness, content-hash pinning, revocation, and deterministic manifest generation are missing.
- Local-review data is isolated in device storage, but there is no explicit product action labelled `清除本机审查记录`.
- Logging has recursive secret/profile/answer redaction, but account-deletion event categories and a minimal deletion audit record are not yet implemented.

## MISSING

- One authoritative account-lifecycle application service and stable account deletion endpoint.
- Cross-user delete/unlink/revoke tests, deletion idempotency, retry-after-timeout receipt behavior, and post-delete login policy.
- A deletion data-classification policy covering core history, profile checkpoints, shares, claim history, growth/reward ownership, analytics, sessions, and identity mapping.
- `RateLimitStore`, in-memory/test implementations, shared production contract, account-delete/unlink buckets, and multi-instance fail-closed readiness.
- Production migration status, offline dry-run, explicit production runner, advisory-lock concurrency policy, and app-required schema-version readiness.
- Backup policy, isolated restore drill, and restore integrity verification beyond file existence.
- Independent growth-persistence ping and complete production startup assertion.
- Approval registry metadata (`source`, `owner`, proof reference, review status, approval references, content hash), deterministic production manifest, hash invalidation, and revocation tests.
- Mini Program account settings/deletion confirmation surface and LOCAL_REVIEW-only clear-data flow.
- Formal iPhone/Android real-device plan and Gate 11 review package.

## EXTERNAL

- Real shared rate-limit infrastructure, production PostgreSQL, real backup storage, production restore drill, real domain/CDN, ICP filing, live WeChat AppSecret/login, WeChat backend category/domain confirmation, commercial asset human approval, and physical-device review.
- `PERSONAL_SUBJECT_CATEGORY_MATCH=NO` and `MINIPROGRAM_CATEGORY_STATUS=BLOCKED_NO_APPLICABLE_CATEGORY_FOR_PERSONAL_SUBJECT` remain unchanged.
- Legal retention/deletion classification and any concrete backup deletion window require product/legal confirmation. Engineering documentation will mark these decisions `LEGAL_CONFIRMATION_REQUIRED` and will not invent a statutory conclusion.

## DO_NOT_CHANGE

- Gate 8 F3 100 questions, 325 options, 136 characters, Personality Engine, character vectors, `WEIGHTED_RMS_DISTANCE_V1`, Stage Profile V2 aggregation semantics, and normal ResultSnapshot/published/history immutability.
- Gate 9 WeChat IA, guest-first authority, result projection, guest authority, retake semantics, and two-tab structure.
- Gate 10 four-state environment contract, fail-closed rules, server-side AppSecret, provider abstraction, guest claim reuse, HTTPS rules, and commercial-asset production gate.
- Payment, paid tests, membership payment, withdrawal, sharing rebate behavior, real deployment, and all real external resources.

## Tool capability audit

- Skills and repository tools: TypeScript 5.9, ESLint 10, Vitest 4, Drizzle/Postgres.js, Git, pnpm, Docker, browser/Developer Tools scripts.
- Direct `psql`, `pg_dump`, and `pg_restore` executables are not on PATH. Docker is present; the isolated restore drill must still be attempted before assigning its final status.
- No installed skill, plugin, MCP tool, or repository dependency named `马尾辫` / `Ponytail`, and no dedicated dead-code/duplicate-implementation tool was found.
- `PONYTAIL_PLUGIN_AVAILABLE=NO`. Equivalent audit will use compiler/lint/test evidence plus targeted symbol/path and duplicate-implementation scans. No unknown global tool will be installed.

## Planned minimal implementation boundaries

1. One account-lifecycle service backed by one persistence port; normal history immutability gets a narrowly scoped account-deletion exception only.
2. One `RateLimitStore` abstraction used by the existing application limiter.
3. One migration support module shared by status, dry-run, production migration, and schema readiness.
4. One commercial-asset approval registry/validator that deterministically derives the production allowlist.
5. One secondary account page under `我的`; the existing two-tab shell remains unchanged.

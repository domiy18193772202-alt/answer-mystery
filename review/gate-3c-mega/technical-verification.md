# Answer Mystery Gate 3C MEGA technical verification

Status: `READY_FOR_GATE_3C_MEGA_REVIEW`

This is technical readiness evidence only. It is not `PASS_LOCKED`, production approval, deployment approval, or human visual acceptance.

## Repository gate

- Project root: `D:\Projects2\answer-mystery`
- Branch: `codex/v1-gate3-three-kingdoms`
- Baseline/current HEAD: `5a92c24d32e2a6397f7a7d1ad938eca11eb9de0d`
- Commit count: 9
- Staged files: 0
- `git add`, commit, push, deploy: not performed

## Persistence and transactions

- PostgreSQL 16 Alpine, Drizzle ORM 0.45.2, postgres-js 3.4.9, and drizzle-kit 0.31.10.
- Ten application tables with owner XOR, lifecycle/provenance, uniqueness, canonical snapshot, foreign-key, and active-attempt constraints.
- Eight application triggers/functions protect immutable claims, claim requests, snapshots, completed answers, attempt state/provenance, snapshot ownership, Auth sessions, and Guest credentials.
- Completion and claim use real database transactions plus deterministic row-lock order.
- Migration generation was idempotent: no schema changes after the checked-in migrations.
- Migration replay succeeded on the existing review database.
- Database check: 10 tables and 8 triggers.
- Browser review state: 2 synthetic Mock users, 3 completed attempts, 36 answers, and 3 canonical snapshots. All data is local and synthetic.

## Identity and security boundary

- Guest and Mock Auth credentials are server-generated opaque tokens; only keyed digests are persisted.
- Guest keys support versioned rotation. Auth and Guest sessions survive process restarts when the configured secrets remain stable.
- Production rejects Mock Auth and rejects a non-PostgreSQL persistence provider.
- Cookies are protected, HTTP-only, same-site, path-scoped, and secure in the production boundary.
- Mutation APIs enforce exact configured Origin, JSON media type, valid media parameters, a 4 KiB declared and actual body limit, and exact body-key allowlists.
- Private API responses use `Cache-Control: no-store`.
- SQL detail and internal identifiers are not returned through generalized API errors.
- Minimal security events cover invalid credentials, cross-user claim attempts, and rate limiting without recording raw tokens or provider subjects.
- Client production static chunks contained none of the PostgreSQL libraries, database URL identifiers, HMAC/Auth secret identifiers, or local review values.
- Repository secret-pattern scan passed without printing candidate values.

## Archive, collection, and retention

- `/my-mystery` is an authenticated server projection of completed attempts and canonical snapshots; it contains no fabricated profile percentage.
- `/collection` groups only acquired identities by world/character, with maximum match, first acquisition time, and acquisition count.
- Authenticated retakes create distinct user-owned attempts and do not fabricate Guest-claim provenance.
- Retention policy is explicitly non-production by default: Guest credentials 30 days, anonymous identity 30 days, anonymous draft 7 days, completed Guest access 90 days, tombstone cleanup 30 days.
- Cleanup supports dry-run and execution, never deletes user-owned attempts, and retains completed immutable audit rows/snapshots.
- Production scheduling/operations for retention remain deferred.

## Automated verification

- Full suite: 21 files, 232 tests passed.
- PostgreSQL integration: 1 file, 38 tests passed from a migrated zero-state database.
- Non-PostgreSQL unit/contract/regression tests: 194 passed.
- Concurrency coverage includes duplicate starts/completions, answer/complete races, same-user and cross-user claims, four rollback checkpoints, claim/start and claim/complete races, duplicate Auth/answer writes, and a 50-iteration invariant stress test with zero violations.
- Lint: passed with zero warnings.
- Typecheck: root, Client, and Studio passed.
- Client build: passed; API routes remained dynamic/server-only.
- Studio build: passed.
- Foundation check: passed.
- Prettier check: passed. Exact locked Gate 1 artifacts are ignored rather than reformatted.
- `git diff --check`: passed; line-ending notices are informational only.

## Browser verification

See `browser-evidence.md` and the `browser/` screenshots. The complete Guest, edit, resume, empty per-tab cache, restart, claim, archive, collection, retake, non-Zhuge, anonymous empty-state, repeated-identity, and User B isolation checks were completed.

## Known risks and deferred work

- Human visual acceptance is pending.
- The review uses local PostgreSQL and development Mock Auth; no real WeChat, phone/SMS, payment, user account, cloud resource, or production deployment is connected.
- The in-process rate limiter is a development boundary, not a distributed production rate limiter.
- Retention cleanup has no production scheduler or operator runbook.
- Cross-device production session behavior and production observability are not validated.
- Real authentication, payment, production infrastructure, Gate 4, and later product/profile work are deferred.

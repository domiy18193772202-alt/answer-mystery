# Gate 3C PostgreSQL runtime

This guide covers the local, review-only Gate 3C MEGA runtime. It does not describe a production
deployment and does not claim that real authentication, payments, user data, or cloud resources
are connected.

## Stack and provider selection

- PostgreSQL 16 is the validated local database runtime.
- Drizzle ORM `0.45.2` defines the schema and repository queries.
- `postgres` (postgres-js) `3.4.9` is the server-only driver.
- `drizzle-kit` `0.31.10` generates SQL migrations.
- `ANSWER_MYSTERY_PERSISTENCE_PROVIDER=postgres` selects durable persistence.
- `ANSWER_MYSTERY_PERSISTENCE_PROVIDER=memory` remains available only outside production for
  deterministic parity tests. PostgreSQL failures never fall back to it.

The Next runtime owns one hot-reload-safe persistence composition with a bounded postgres-js pool.
Connections are created lazily on first query. Tests call the explicit close boundary. A request
does not create its own unbounded pool.

## Environment variables

Use synthetic local values only. Never commit or package populated `.env` files.

```dotenv
ANSWER_MYSTERY_APP_ORIGIN=http://localhost:3100
ANSWER_MYSTERY_PERSISTENCE_PROVIDER=postgres
DATABASE_URL=postgresql://local_user:local_password@127.0.0.1:55432/answer_mystery_gate3c_test
TEST_DATABASE_URL=postgresql://local_user:local_password@127.0.0.1:55432/answer_mystery_gate3c_test
GUEST_SESSION_HMAC_KEYS=v2:replace-with-at-least-32-private-bytes,v1:replace-with-an-older-32-byte-key
GUEST_SESSION_HMAC_CURRENT_VERSION=v2
MOCK_AUTH_SESSION_SECRET=replace-with-a-different-32-byte-development-secret
ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY=replace-with-a-third-32-byte-private-key
# Keep 0 for direct local development. Production requires 1 behind a trusted proxy.
ANSWER_MYSTERY_TRUST_PROXY=0
AUTH_PROVIDER=mock
```

`GUEST_SESSION_HMAC_KEYS` is a comma-separated list of `version:secret` entries. The current key
signs new token digests; every configured prior key can validate its old digest. Versions are
unique, the current version must exist, and every secret must contain at least 32 bytes. Invalid
production configuration fails closed without printing secret material.

`MOCK_AUTH_SESSION_SECRET` is development/test-only. Keeping it stable makes the hashed opaque
Mock Auth session survive a local server restart. Production never constructs the Mock Auth
adapter, never authenticates its cookie, and does not render its registration UI.

`ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY` is separate from authentication keys. It derives a
privacy-safe rate subject and is never emitted to logs, analytics, security events, or browser
bundles. Direct development/test clients send a random session-scoped identifier; the server
stores only its keyed HMAC in the process-local limiter. Production rejects startup unless
`ANSWER_MYSTERY_TRUST_PROXY=1` and the separate key are configured. In that mode the application
accepts exactly one valid address from `x-real-ip`, on the explicit operational assumption that a
trusted edge replaces that header and direct access is blocked. `X-Forwarded-For` is deliberately
ignored. A missing or malformed trusted subject fails closed.

## Schema and migrations

The migrations create ten application tables:

```text
anonymous_identities
users
auth_identities
guest_session_credentials
auth_session_credentials
identity_claims
identity_claim_requests
test_attempts
answers
result_snapshots
```

The database enforces owner XOR, claim provenance, completed-at consistency, provider-subject and
digest uniqueness, one answer per question, one active attempt per owner/test/version, one
canonical ResultSnapshot per attempt, and the canonical claim/idempotency keys. Foreign keys use
restrictive historical semantics except the safe cascade from an in-progress attempt to its
answers.

Triggers reject ordinary updates/deletes of ResultSnapshot and claim audit rows, reject completed
answer mutation, protect pinned attempt fields and state transitions, validate claim provenance,
and ensure session/identity ownership matches.

Run:

```powershell
pnpm db:generate
pnpm db:migrate
pnpm db:check
pnpm db:test
```

`db:migrate` and `db:check` require a loopback PostgreSQL URL whose database name contains
`answer_mystery`. The destructive reset additionally requires a database name containing `test`
and truncates only the explicit Gate 3C tables. The integration suite creates a uniquely named
loopback test database from zero, reruns migrations, and drops that database with force only after
closing its own connections.

## Transaction and concurrency semantics

Every application unit of work maps to a real database transaction. The attempt lifecycle locks in
owner → attempt order. Guest claim locks anonymous owner → target user → Guest credential → sorted
attempts. This shared order prevents partial transfer and limits deadlocks.

The database unique indexes are the final backstop for double-click start. Completion locks the
attempt before validating/storing its canonical ResultSnapshot, so concurrent completion returns
one snapshot. Claim records the canonical idempotency request, transfers every retained attempt,
marks the anonymous identity claimed, and revokes all Guest credentials in one transaction.

Validated race outcomes are:

- completion before claim: the completed attempt and snapshot are transferred;
- claim before Guest completion: Guest authorization loses and no snapshot is fabricated;
- start before claim: the new attempt is included in the transfer;
- claim before start: the stale Guest authority cannot create an attempt;
- same-user retries: the original canonical claim is returned;
- cross-user retries: one target wins and the other receives a generic conflict.

## Restart semantics

With the same database and HMAC configuration:

- the same Guest cookie resolves to the same `AnonymousIdentity` and active/completed attempt;
- the same Mock Auth cookie resolves through the hashed `AuthSessionCredential` to the same user;
- a completed result refresh reads the same canonical `ResultSnapshot` without recomputation;
- a claimed user still sees the same `/my-mystery` history and `/collection` projection;
- an authenticated retake creates a new user-owned attempt after the previous attempt completes.

`sessionStorage` is only an optimistic question-position cache. Missing, stale, or attacker-edited
browser storage cannot create ownership, answers, results, or archive records.

## Archive and collection

`GET /api/me/attempts` and `GET /api/me/collection` derive their user solely from the current
server-resolved Auth principal. They reject query overrides such as `userId` and return private
`Cache-Control: no-store` DTOs validated by `packages/schemas`.

History fetches all canonical snapshots in one batch rather than performing N+1 reads. Collection
is a projection grouped by world and character, with highest match, first acquisition, and count;
it never overwrites attempt history or invents locked identities.

## Retention boundary

The current `AnonymousRetentionPolicy` is explicitly labeled `NON-PRODUCTION DEFAULT`:

- Guest credential lifetime: 30 days;
- unclaimed identity lifetime: 30 days;
- in-progress anonymous attempt lifetime: 7 days;
- completed Guest attempt access lifetime: 90 days;
- revoked credential tombstone/idempotency window: 30 days.

`cleanupExpiredAnonymousData({ dryRun: true })` reports eligible credentials, tombstones, drafts,
identities, and completed Guest audit rows without mutation. Execution revokes expired credentials,
deletes stale unclaimed in-progress drafts and their answers, expires eligible anonymous identities,
and deletes credential tombstones only after the configured window.

Completed Guest ResultSnapshots and claims remain immutable audit rows in this Gate. Expiring the
anonymous identity removes access, but physical deletion/anonymization of those immutable rows is
deferred to a future legally reviewed retention design. User-owned attempts are never selected
merely because `originAnonymousIdentityId` has expired, and claim provenance remains intact.

No scheduler is created in this Gate; a future scheduler can call the cleanup service.

## Known runtime boundaries

- The limiter is interface-based but process-local. Client subjects are isolated and privacy-safe,
  and production subject resolution fails closed at a declared trusted-proxy boundary. A
  distributed production limiter is still required before multi-instance deployment.
- Real WeChat/phone authentication, SMS, payment, production secrets, production user data, cloud
  resources, deployment, account export/deletion compliance, and Gate 4 Studio work are not
  implemented.
- `PersonalityProfile` and `StageSnapshot` remain unimplemented. Archive pages intentionally show
  only real attempts and canonical results, never a fabricated completeness percentage.

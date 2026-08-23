# Gate 3C-0 Cloud Persistence, Identity, and Claim Contract

Status: `READY_FOR_GATE_3C_0_REVIEW`

This document is the normative design baseline for Gate 3C-0. It defines cloud persistence,
anonymous identity, attempt ownership, and Guest → User claim semantics. It does not implement a
database, ORM, authentication provider, API route, UI, deployment, or runtime behavior.

The keywords **MUST**, **MUST NOT**, **SHOULD**, and **MAY** describe requirements for a later
authorized implementation.

## 1. Scope and source baseline

This contract is derived from the following accepted repository boundaries:

- `README.md`: guests experience value before registration; a registered user can claim eligible
  anonymous history; published attempts preserve `testVersion`, `modelVersion`, and
  `resultTemplateVersion`; historical records are not overwritten.
- `docs/architecture.md`: the product is a TypeScript modular monolith; `domain` and `schemas` are
  stable boundaries; database and Auth are replaceable adapters; claim is one transaction and must
  be idempotent.
- Gate 2 public Engine contract: `scoreAttempt` accepts validated answers plus exact test/model
  versions and returns deterministic score evidence. The Engine has no identity, network, or
  persistence responsibility.
- Gate 3A Three Kingdoms domain: the published candidate provides stable world, test, question,
  option, character, `testVersion`, `modelVersion`, and `resultTemplateVersion` identifiers.
- Gate 3B guest integration: the current Client keeps only `testId`, `testVersion`, question index,
  and answers in `sessionStorage`; results are recomputed locally and there is currently no cloud
  identity, cloud persistence, or claim behavior.

### Gate 3C-0 non-goals

- No database schema, migration, repository, query, or transaction implementation.
- No ORM selection or installation.
- No PostgreSQL or cloud database connection.
- No Auth runtime, Mock Auth runtime, WeChat login, phone/SMS login, or account linking.
- No Client or Studio UI change.
- No change to Gate 2 Engine runtime, Gate 3A content/model, or Gate 3B behavior.
- No profile, Stage Engine, payment, analytics, deployment, commit, or push.

## 2. Trust and responsibility boundary

```text
Untrusted browser
  ├─ sessionStorage quiz cache
  ├─ answer commands
  └─ opaque Guest Session Token cookie (not readable by JavaScript)
             │
             ▼
Server application boundary
  ├─ Guest Session Token validation
  ├─ Auth adapter → authenticated User principal
  ├─ attempt and answer validation
  ├─ version resolution
  ├─ deterministic Engine invocation
  └─ atomic Guest → User claim service
             │
             ▼
Future persistence boundary
  ├─ identity and credential records
  ├─ TestAttempt and Answer records
  ├─ immutable ResultSnapshot records
  └─ immutable IdentityClaim audit records
```

The browser is never authoritative for identity ownership, result fields, timestamps, version
artifacts, or claim outcome. Stable IDs in a request identify an intended operation; they do not
prove permission to perform it.

## 3. Normative conceptual contracts

The following TypeScript-like definitions are documentation only. They are not a commitment to a
specific ORM, physical column type, validation library, or API transport.

All entity IDs and lifecycle timestamps are generated or resolved by the server. IDs are opaque,
stable within their entity type, and never accepted as proof of authorization.

```ts
type AnonymousIdentityId = string;
type UserId = string;
type AuthIdentityId = string;
type GuestSessionId = string;
type TestAttemptId = string;
type AnswerId = string;
type ResultSnapshotId = string;
type IdentityClaimId = string;
type Instant = string; // server-issued UTC instant

interface AnonymousIdentity {
  readonly id: AnonymousIdentityId;
  readonly status: 'active' | 'claimed' | 'expired' | 'revoked';
  readonly createdAt: Instant;
  readonly lastSeenAt: Instant;
  readonly expiresAt: Instant;
}

interface User {
  readonly id: UserId;
  readonly status: 'active' | 'disabled' | 'deletion_pending';
  readonly createdAt: Instant;
}

type AuthProvider = 'mock' | 'wechat' | 'phone';

interface AuthIdentity {
  readonly id: AuthIdentityId;
  readonly userId: UserId;
  readonly provider: AuthProvider;
  readonly providerSubject: string;
  readonly verifiedAt: Instant;
  readonly createdAt: Instant;
  readonly disabledAt: Instant | null;
}

interface GuestSessionCredential {
  readonly id: GuestSessionId;
  readonly anonymousIdentityId: AnonymousIdentityId;
  readonly tokenHash: string;
  readonly tokenHashKeyVersion: string;
  readonly createdAt: Instant;
  readonly lastUsedAt: Instant;
  readonly expiresAt: Instant;
  readonly revokedAt: Instant | null;
}

type AttemptOwnership =
  | {
      readonly anonymousIdentityId: AnonymousIdentityId;
      readonly userId: null;
    }
  | {
      readonly anonymousIdentityId: null;
      readonly userId: UserId;
    };

type AttemptStatus = 'in_progress' | 'completed' | 'abandoned';

type TestAttempt = AttemptOwnership & {
  readonly id: TestAttemptId;
  readonly worldId: string;
  readonly testId: string;
  readonly testVersion: string;
  readonly modelVersion: string;
  readonly resultTemplateVersion: string;
  readonly originAnonymousIdentityId: AnonymousIdentityId | null;
  readonly ownershipClaimId: IdentityClaimId | null;
  readonly status: AttemptStatus;
  readonly locale: string;
  readonly startedAt: Instant;
  readonly completedAt: Instant | null;
};

interface Answer {
  readonly id: AnswerId;
  readonly attemptId: TestAttemptId;
  readonly questionId: string;
  readonly optionId: string;
  readonly answeredAt: Instant;
}

interface ResultSnapshot {
  readonly id: ResultSnapshotId;
  readonly attemptId: TestAttemptId;
  readonly testVersion: string;
  readonly modelVersion: string;
  readonly resultTemplateVersion: string;
  readonly answerSetDigest: string;
  readonly rawDimensionScores: unknown;
  readonly normalizedDimensionScores: unknown;
  readonly localDimensionScores: unknown;
  readonly topMatches: unknown;
  readonly finalCharacterId: string;
  readonly matchScore: number;
  readonly resultContentSnapshot: unknown;
  readonly supersedesResultSnapshotId: ResultSnapshotId | null;
  readonly createdAt: Instant;
}

interface IdentityClaim {
  readonly id: IdentityClaimId;
  readonly anonymousIdentityId: AnonymousIdentityId;
  readonly targetUserId: UserId;
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
  readonly claimedAttemptCount: number;
  readonly completedAt: Instant;
}
```

The `unknown` snapshot fields above mean “a future versioned schema is required,” not “accept
arbitrary JSON.” Gate 3C-1 MUST replace them with explicit schema versions before persistence.

## 4. Entity semantics

### 4.1 `AnonymousIdentity`

`AnonymousIdentity` is a server-side identity for an unauthenticated visitor. It is not a User and
does not contain a password, phone number, WeChat identity, real name, or Client-chosen identity ID.

- `active`: a non-expired Guest Session Token may act within this anonymous scope.
- `claimed`: every extant attempt it owned was atomically moved to one User; it cannot be claimed
  again by another User.
- `expired`: its configured anonymous retention or credential lifetime ended.
- `revoked`: the server invalidated access for a security or administrative reason.

An anonymous identity MAY have more than one historical credential record, but only valid,
non-revoked credentials can authorize its guest operations. Credential rotation MUST NOT create a
new anonymous identity or duplicate attempts.

### 4.2 `User`

`User` is the product account aggregate. It is deliberately separate from login providers. The
claim service receives `User.id` only from an authenticated server principal, never from a Client
request body.

Disabling or deleting an AuthIdentity does not silently transfer the User's attempts. Account
deletion/export behavior is a later policy and implementation gate.

### 4.3 `AuthIdentity`

`AuthIdentity` links one verified provider subject to one User.

- The pair `(provider, providerSubject)` MUST be unique.
- A User MAY later have multiple AuthIdentity rows.
- Provider access tokens, SMS verification codes, and raw provider credentials MUST NOT be copied
  into `User`, `TestAttempt`, `Answer`, `ResultSnapshot`, or `IdentityClaim`.
- Linking or merging two existing Users is not Guest → User claim and is outside this contract.

### 4.4 `TestAttempt` ownership and provenance

Every TestAttempt has exactly one current owner:

```text
anonymous owner: anonymousIdentityId != null AND userId == null
user owner:      anonymousIdentityId == null AND userId != null
```

`originAnonymousIdentityId` records provenance, not current authorization:

- An attempt started anonymously sets `originAnonymousIdentityId` to its original
  `anonymousIdentityId`.
- Claim changes current ownership to a User but MUST NOT change or clear
  `originAnonymousIdentityId`.
- An attempt started by an authenticated User sets `originAnonymousIdentityId` to `null`.
- No request may use `originAnonymousIdentityId` as proof of current ownership.

`ownershipClaimId` is `null` before claim and for User-origin attempts. A claimed attempt points to
the single successful IdentityClaim that changed its owner.

### 4.5 `Answer`

Answers belong to a TestAttempt, not directly to a User or AnonymousIdentity. This prevents claim
from rewriting every answer row and ensures ownership is derived through one aggregate root.

- `(attemptId, questionId)` MUST be unique.
- While an attempt is `in_progress`, a later valid selection MAY replace the answer for that
  question, matching Gate 3B behavior.
- Once an attempt is `completed`, its answers MUST be immutable in ordinary product flows.
- Every question and option MUST resolve inside the attempt's exact `testVersion`.
- Client-provided question/option combinations MUST be validated server-side.

### 4.6 `ResultSnapshot`

A ResultSnapshot is the server-produced historical record of one deterministic scoring event.

- It MUST be created from server-validated Answers and server-resolved immutable version artifacts.
- Its three version fields MUST equal those pinned by the TestAttempt.
- `answerSetDigest` is an audit check; the Answer rows plus immutable versioned artifacts remain the
  replay basis.
- Snapshot score evidence and result copy MUST use versioned schemas.
- A persisted ResultSnapshot MUST NOT be updated or replaced in place.
- If a later authorized correction or replay must be recorded, it appends a new snapshot and links
  `supersedesResultSnapshotId`; the historical snapshot remains queryable.
- Claim changes the owning attempt, not the snapshot contents.

### 4.7 `IdentityClaim`

IdentityClaim is the immutable audit fact that one anonymous identity was successfully claimed by
one User.

- There is at most one successful IdentityClaim per `anonymousIdentityId`.
- A claim row represents only a committed outcome. A rolled-back or rejected request MUST NOT leave
  a completed claim row.
- Rejected security events MAY be recorded in a separate bounded-retention security log, without
  raw tokens or unnecessary personal data.
- `requestFingerprint` is a server-computed digest of the normalized operation identity. It MUST NOT
  contain or reproduce the raw Guest Session Token.

## 5. Required invariants

The future physical schema and service layer MUST enforce all of these invariants. Application-only
checks are insufficient where a database constraint or transaction can enforce the same fact.

| ID            | Invariant                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `INV-OWN-01`  | A TestAttempt has exactly one non-null current owner: AnonymousIdentity XOR User.                                                                |
| `INV-OWN-02`  | `originAnonymousIdentityId` is immutable after TestAttempt creation.                                                                             |
| `INV-OWN-03`  | An anonymous-owned attempt has `originAnonymousIdentityId == anonymousIdentityId`.                                                               |
| `INV-OWN-04`  | A User-owned attempt with non-null anonymous origin has a matching successful IdentityClaim and `ownershipClaimId`.                              |
| `INV-OWN-05`  | Answer and ResultSnapshot authorization is always derived through TestAttempt ownership.                                                         |
| `INV-VER-01`  | `testVersion`, `modelVersion`, and `resultTemplateVersion` are pinned when an attempt is created and never silently changed.                     |
| `INV-VER-02`  | ResultSnapshot versions exactly match its TestAttempt versions.                                                                                  |
| `INV-ANS-01`  | One answer exists at most once per `(attemptId, questionId)`.                                                                                    |
| `INV-ANS-02`  | Completed-attempt answers are immutable in ordinary flows.                                                                                       |
| `INV-RES-01`  | Client-submitted result identity, score, dimensions, matches, or result copy are never authoritative.                                            |
| `INV-RES-02`  | Historical ResultSnapshot rows are append-only and immutable.                                                                                    |
| `INV-CLM-01`  | One AnonymousIdentity can be successfully claimed at most once.                                                                                  |
| `INV-CLM-02`  | Claim transfers every extant attempt currently owned by the AnonymousIdentity atomically; it transfers none on failure.                          |
| `INV-CLM-03`  | Claim never overwrites, deduplicates, or merges distinct attempts already owned by the target User.                                              |
| `INV-CLM-04`  | An identity claimed by one User cannot be claimed or inspected by another User.                                                                  |
| `INV-TOK-01`  | Raw Guest Session Tokens are never persisted, logged, analyzed, or returned after issuance.                                                      |
| `INV-TOK-02`  | Expired or revoked credentials authorize no new operation; a revoked digest may only locate the same User's canonical idempotent claim response. |
| `INV-AUTH-01` | `(provider, providerSubject)` identifies at most one AuthIdentity.                                                                               |

The conceptual database check for `INV-OWN-01` is:

```text
exactly_one_non_null(anonymousIdentityId, userId)
```

This is a portable invariant, not ORM-specific SQL.

## 6. Guest Session Token security boundary

The Guest Session Token is a bearer credential for one AnonymousIdentity. Possession grants only
the limited guest operations explicitly allowed for that anonymous identity. It MUST NOT authorize
a User, another anonymous identity, Studio, administration, payment, or cross-identity lookup.

### Issuance and transport

- Generate at least 256 bits of entropy using a cryptographically secure random generator.
- The token is opaque and contains no anonymous ID, User ID, timestamp, provider subject, or PII.
- For the web Client, deliver it in a host-only `Secure`, `HttpOnly`, `SameSite=Lax` cookie in
  production. JavaScript MUST NOT read it or copy it to `localStorage` or `sessionStorage`.
- State-changing endpoints MUST additionally enforce the selected CSRF/origin policy. SameSite is
  defense in depth, not the only CSRF control.
- Local Mock development MAY relax `Secure` only for loopback HTTP; that exception MUST be
  environment-guarded and unavailable in production.

### Server-side storage

The server stores only a non-reversible token digest:

```text
tokenHash = HMAC-SHA-256(server-held key version, raw random token)
```

- The HMAC key remains outside the database and Client bundle.
- `tokenHashKeyVersion` allows controlled key rotation.
- The raw token MUST be discarded server-side after the response is constructed.
- Logs, traces, errors, analytics, URLs, and support tooling MUST redact the cookie and token.
- New guest operations require a matching digest plus active identity, unexpired credential, and
  non-revoked credential state.
- A revoked credential digest MAY be consulted only for the narrow purpose of returning an already
  committed idempotent claim response to the same authenticated User with the same idempotency key
  and fingerprint. It grants no guest data access and authorizes no new mutation.
- Credential comparison MUST avoid secret-dependent early-exit behavior where comparison occurs in
  application code.

### Rotation and loss

- A successful claim revokes every active Guest Session credential for the claimed anonymous
  identity in the same transaction. A redacted digest tombstone MUST remain for at least the claim
  idempotency window, then follow the configured cleanup policy.
- Security-sensitive rotation creates a new raw token and new digest, then revokes the old
  credential without changing AnonymousIdentity ownership.
- Losing an unclaimed Guest Session Token can make anonymous cloud history unrecoverable. The raw
  anonymous ID is not a recovery credential.

## 7. Versioned scoring and result authority

### 7.1 Pinned versions

At TestAttempt creation, the server pins:

```text
testVersion
modelVersion
resultTemplateVersion
```

The identifiers MUST resolve to immutable published artifacts. A version string that points to
mutable “current” data is insufficient. Question/option validation uses `testVersion`; Engine input
uses `testVersion` plus `modelVersion`; visible result content uses `resultTemplateVersion`.

### 7.2 Server-authoritative completion

The completion command accepts answer intent, not a claimed result:

```text
validated Answers
  + immutable test artifact
  + immutable model artifact
  + immutable result-template artifact
  → server scoreAttempt(...)
  → server result mapping
  → immutable ResultSnapshot
```

The server MUST ignore or reject Client-supplied values for:

- `finalCharacterId`
- `matchScore`
- raw, normalized, or local dimension scores
- TOP matches or dimension evidence
- result-template copy
- completion timestamps
- identity owner IDs

Gate 3B's locally computed result remains a non-authoritative preview until a later Gate implements
this server completion contract. Gate 3C-0 does not change the current Client behavior.

### 7.3 Replay basis

The canonical replay basis is:

1. immutable Answer rows for the completed attempt;
2. the exact immutable artifact addressed by `testVersion`;
3. the exact immutable artifact addressed by `modelVersion`;
4. the locked deterministic Engine version implied by the model publication contract;
5. the exact immutable artifact addressed by `resultTemplateVersion`.

A replay can verify or append evidence, but MUST NOT mutate the historical ResultSnapshot. If an old
artifact is no longer resolvable, the system must report that the attempt cannot be replayed; it
must not substitute a newer version.

## 8. Guest → User claim command

### 8.1 Request and response contract

The conceptual request is:

```ts
interface ClaimGuestHistoryCommand {
  readonly idempotencyKey: string;
  // target User comes from the authenticated server principal.
  // Guest Session Token comes from the protected cookie transport.
}

interface ClaimGuestHistoryResult {
  readonly claimId: IdentityClaimId;
  readonly outcome: 'claimed' | 'already_claimed';
  readonly claimedAttemptCount: number;
}
```

The request MUST NOT accept `targetUserId`, `anonymousIdentityId`, result IDs, or attempt IDs as
authorization. The service derives the target User from Auth and the source AnonymousIdentity from
the validated token.

### 8.2 Preconditions outside the transaction

1. Authenticate an existing, active User through the Auth adapter.
2. Enforce CSRF/origin checks and claim rate limits.
3. Read the Guest Session Token from its protected transport and compute its server-side digest.
4. Validate idempotency-key shape and size.
5. Construct a canonical request fingerprint from the resolved anonymous identity, target User,
   and claim-operation version. Never include the raw token.

No external provider call belongs inside the ownership transaction. Provider authentication must
already have produced a trusted principal.

### 8.3 Atomic transaction

The future database implementation MUST provide equivalent atomic and concurrency-safe semantics,
without this document choosing an ORM or isolation-level spelling:

```text
BEGIN
  1. Resolve and lock the GuestSessionCredential and AnonymousIdentity.
  2. Resolve any prior idempotency or IdentityClaim outcome.
  3. If the same key and fingerprint already committed for this User, return the canonical result;
     a revoked credential may be used only for this lookup.
  4. If a prior IdentityClaim targets this User under a different key, return that canonical claim
     as already_claimed; a revoked credential may be used only for this lookup.
  5. If already claimed by another User, reject without revealing that User.
  6. For a new claim, reject invalid, expired, or revoked credentials with a generic response.
  7. Lock every extant TestAttempt currently owned by the AnonymousIdentity.
  8. Create the immutable IdentityClaim record.
  9. For every locked attempt, set:
       anonymousIdentityId = null
       userId = authenticated principal User.id
       ownershipClaimId = new IdentityClaim.id
     while preserving originAnonymousIdentityId, answers, versions, and snapshots.
 10. Mark AnonymousIdentity as claimed.
 11. Revoke all GuestSessionCredential rows for that AnonymousIdentity.
COMMIT
```

Attempt creation under an anonymous identity MUST check the same locked identity state. It cannot
commit a new anonymous-owned attempt after claim has committed, preventing an orphan race.

The claim includes every extant attempt still currently owned by the anonymous identity, including
`in_progress`, `completed`, and any retained `abandoned` attempt. Data already removed or
irreversibly anonymized by retention policy is not recoverable and no longer participates. The
claim MUST NOT leave a surviving attempt owned by an AnonymousIdentity whose status becomes
`claimed`. Repeated tests remain distinct attempts; claim does not deduplicate them against the
User's existing history. A valid identity with zero extant attempts can still be claimed and returns
`claimedAttemptCount: 0`.

### 8.4 Claim idempotency and duplicate request behavior

| Situation                                                           | Required behavior                                                                      |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Same idempotency key, same fingerprint, first request still running | Wait for or read the single canonical outcome; do not run a second transfer.           |
| Same idempotency key and same fingerprint after commit              | Return the original `claimId`, outcome, and count.                                     |
| Same idempotency key with a different fingerprint                   | Reject as idempotency-key reuse; perform no mutation.                                  |
| New key, anonymous identity already claimed by the same User        | Return the canonical claim as `already_claimed`; perform no mutation.                  |
| Two concurrent requests from the same User                          | One transaction performs the transfer; the other resolves to the same canonical claim. |
| Two concurrent requests from different Users                        | At most one can commit; the loser receives the generic cross-user conflict.            |
| Client times out after server commit and retries                    | Retry returns the canonical committed result.                                          |
| User already has another attempt for the same test/version          | Preserve both attempts; do not overwrite or merge either record.                       |

The implementation needs uniqueness equivalent to:

- one completed claim per `anonymousIdentityId`;
- one canonical operation per `(targetUserId, idempotencyKey)`;
- the stored request fingerprint must match for a duplicate key.

### 8.5 Cross-user claim rejection

If an anonymous identity has been claimed by User A, User B MUST NOT:

- claim it;
- learn User A's identifier or provider;
- enumerate its attempts, answers, results, or claim count;
- use a stale Guest Session Token to access it.

Return one generic conflict/invalid-claim response that does not distinguish “claimed by another
user” from other non-actionable credential states more precisely than product UX requires. Record
only a minimum, redacted security event under the configured retention policy.

### 8.6 Rollback behavior

Any constraint failure, write failure, transaction conflict not safely retried by the server, or
unexpected error MUST roll back all of the following together:

- IdentityClaim insertion;
- TestAttempt owner changes;
- `ownershipClaimId` changes;
- AnonymousIdentity status change;
- Guest Session credential revocation.

After a transient rollback, the anonymous identity and token remain in their pre-transaction state
unless an independent security rule explicitly revoked them. No partial attempt transfer is
visible. The Client receives a retryable generic error and may retry with the same idempotency key.

Derived profile updates, analytics, messages, or other external side effects are outside the claim
transaction and outside Gate 3C-0. They must not be emitted as successful before commit. A later
implementation should use a committed outbox or equivalent mechanism if such effects are added.

## 9. `sessionStorage` versus cloud responsibility

| Concern        | Current Gate 3B `sessionStorage`                     | Future cloud responsibility                                            |
| -------------- | ---------------------------------------------------- | ---------------------------------------------------------------------- |
| Purpose        | Tab-local UX resume cache                            | Authoritative durable product record                                   |
| Identity       | None                                                 | AnonymousIdentity or User ownership                                    |
| Credential     | None                                                 | Hashed Guest Session credential; raw token only in protected transport |
| Attempt fields | `testId`, `testVersion`, question index, answers     | All pinned versions, lifecycle, owner, server timestamps, locale       |
| Answers        | Untrusted local cache                                | Server-validated rows scoped to the pinned test version                |
| Result         | Deterministic local preview, recomputed from answers | Server-computed immutable ResultSnapshot                               |
| Claim          | Impossible                                           | Atomic server transaction with idempotency and audit                   |
| Lifetime       | Browser tab/session behavior                         | Explicit server retention and account policy                           |

Rules for a later integration:

- `sessionStorage` MAY remain an optimistic draft/resume cache, but never an ownership or
  authorization source.
- Cloud data is authoritative after a server attempt exists. The Client must not overwrite a
  completed server attempt with stale local state.
- Draft conflict/revision semantics must be designed before bidirectional synchronization; Gate
  3C-0 does not invent them.
- Clearing browser storage does not delete cloud data. Deleting cloud data requires an authorized
  server operation and the applicable policy.
- Gate 3B's existing storage key and behavior remain unchanged in this design-only Gate.

## 10. Auth adapter boundary

The claim application service consumes a provider-neutral principal:

```ts
interface AuthPrincipal {
  readonly userId: UserId;
  readonly authIdentityId: AuthIdentityId;
  readonly provider: AuthProvider;
}

interface AuthAdapter {
  authenticate(requestContext: unknown): Promise<AuthPrincipal | null>;
}
```

These definitions are conceptual and do not authorize a runtime package.

### Mock Auth

- Mock Auth is allowed only in local development and automated tests.
- It uses synthetic provider subjects and must be explicitly environment-gated.
- It MUST NOT trust a Client header/body `userId` as an authenticated principal.
- Production startup must fail closed if the Mock adapter is selected.
- Mock credentials and Users must never be presented as real WeChat/phone accounts.

### Future WeChat adapter

- Verifies the provider exchange/assertion according to the future approved integration.
- Maps the stable provider subject to a unique AuthIdentity.
- Keeps provider tokens and secrets inside the Auth boundary.
- Returns the same provider-neutral AuthPrincipal to the claim service.

### Future phone adapter

- Performs rate-limited SMS challenge issuance and verification inside the Auth boundary.
- Stores only the phone data needed for login, under the later encryption, masking, deletion, and
  legal policy.
- Never copies the phone number into attempts, answers, results, or claims.
- Returns the same provider-neutral AuthPrincipal to the claim service.

Provider-specific account linking, collision resolution, and recovery need a separate reviewed Auth
contract. They must not be hidden inside Guest → User claim.

## 11. Minimum privacy collection

Anonymous quiz participation MUST NOT require or infer:

- real name;
- national ID or other government identifier;
- gender;
- birth date;
- city or precise location;
- contacts or address book;
- phone number or WeChat identity before the user chooses Auth.

The anonymous identity stores only opaque IDs, lifecycle timestamps, policy state, and the minimum
security metadata needed to protect the session. IP address and User-Agent, if later justified for
abuse prevention, belong in a bounded-retention security log rather than core identity, attempt, or
result entities.

Auth providers may collect only the provider subject and attributes required for the selected login
flow. Product profile fields must be justified separately and cannot be silently populated from
test answers. Analytics must use purpose-limited pseudonymous identifiers and must never receive raw
Guest Session Tokens or Auth credentials.

## 12. Policy-configurable anonymous retention

Anonymous retention is a policy input, not a hard-coded constant in domain or Client code. A later
configuration contract must separately define, at minimum:

- Guest Session credential lifetime;
- unclaimed AnonymousIdentity lifetime;
- unclaimed in-progress attempt lifetime;
- unclaimed completed attempt/result lifetime;
- rejected-claim security-event lifetime;
- post-claim credential/tombstone cleanup timing.

Policy changes apply prospectively according to their published policy version and legal review.
They must not silently extend already-communicated retention without a valid basis.

Expiration behavior:

- Expired or revoked credentials stop authorizing access immediately.
- Unclaimed data is deleted or irreversibly anonymized according to the configured policy.
- A claimed identity's raw credentials are revoked and removable, but the minimum provenance needed
  by immutable `originAnonymousIdentityId` and IdentityClaim audit must remain internally consistent
  until the applicable User deletion or audit policy permits removal/anonymization.
- A retention worker must not delete a now User-owned attempt merely because its anonymous origin
  reached the unclaimed retention age.

Exact durations, legal basis, privacy notice copy, export format, deletion workflow, and backup
purge behavior remain decisions for a later privacy/data implementation gate.

## 13. Conceptual constraints and indexes

Without selecting a database or ORM, a later schema must provide equivalents for:

- check: exactly one of `TestAttempt.anonymousIdentityId` and `TestAttempt.userId` is non-null;
- unique: `AuthIdentity(provider, providerSubject)`;
- unique: `GuestSessionCredential.tokenHash`;
- unique: `Answer(attemptId, questionId)`;
- unique: `IdentityClaim.anonymousIdentityId`;
- unique: `IdentityClaim(targetUserId, idempotencyKey)`;
- foreign keys from Answer and ResultSnapshot to TestAttempt;
- foreign keys from claimed TestAttempt provenance to IdentityClaim and AnonymousIdentity;
- indexes for current-owner attempt lookup without using origin provenance as authorization;
- append-only protection for completed Answers, ResultSnapshot, and IdentityClaim records.

Database constraints do not replace service authorization, version validation, token validation, or
transactional locking. Service checks do not replace constraints that prevent invalid persisted
state.

## 14. Threat and failure matrix

| Threat or failure                                | Required control                                                                   |
| ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Raw token stolen from logs or analytics          | Never place it in URLs, logs, traces, analytics, or persisted plaintext.           |
| Database credential-table leak                   | Store only a keyed digest and key version; keep the HMAC key outside the database. |
| Client changes `userId` or `anonymousIdentityId` | Ignore such fields; derive both identities from trusted server contexts.           |
| Client submits a preferred character or score    | Ignore/reject result fields and recompute from validated answers and versions.     |
| CSRF against cookie-authenticated claim          | Enforce CSRF/origin policy plus secure SameSite cookie settings.                   |
| Double-click, retry, or network timeout          | Idempotency key and canonical stored response.                                     |
| Two Users race to claim one guest                | Lock/unique claim invariant; one commit maximum; generic rejection for the loser.  |
| Attempt is created during claim                  | Serialize on AnonymousIdentity state; creation cannot commit after claim.          |
| Partial database failure                         | Atomic rollback of claim, ownership, status, and credential revocation.            |
| New model changes an old result                  | Pinned immutable artifacts and append-only ResultSnapshot.                         |
| Anonymous data retained indefinitely             | Explicit, configurable retention policy and purge/anonymization workflow.          |
| Mock Auth accidentally enabled                   | Environment allowlist and fail-closed production startup.                          |

## 15. Gate 3C-1 entry criteria

Gate 3C-1 MUST NOT begin until human review resolves or explicitly defers:

1. the entity and ownership model;
2. token transport, digest, expiry, rotation, and CSRF boundaries;
3. claim transaction, idempotency, concurrency, cross-user rejection, and rollback semantics;
4. immutable version artifact and ResultSnapshot strategy;
5. Mock/WeChat/phone Auth adapter separation;
6. anonymous retention and minimum privacy policy ownership;
7. which package owns runtime-independent domain contracts versus transport schemas;
8. which database and single ORM, if any, are authorized for the implementation Gate.

## 16. Known risks and deferred decisions

- No database exists, so atomicity, locking, constraints, and append-only enforcement are design
  requirements rather than validated runtime behavior.
- No Auth adapter exists, so authenticated-principal integrity and production Mock exclusion are not
  yet executable.
- Cookie domain, deployment origin, proxy topology, CSRF mechanism, and HMAC key management depend on
  a later approved hosting design.
- Published test/model/result-template artifact archival is not implemented; version identifiers
  alone do not yet guarantee future replay availability.
- Exact anonymous retention durations, deletion/anonymization rules, backup handling, and privacy
  notice language require product/legal review.
- Draft synchronization and conflict resolution between `sessionStorage` and future cloud attempts
  remain intentionally undefined.
- Account merge/link/recovery behavior is separate from anonymous claim and remains undefined.
- Result snapshot JSON substructures need explicit versioned schemas before persistence.

## 17. Review checklist

- [ ] AnonymousIdentity, User, AuthIdentity, TestAttempt, Answer, ResultSnapshot, and IdentityClaim
      semantics are accepted.
- [ ] `originAnonymousIdentityId` immutability and anonymous/User XOR ownership are accepted.
- [ ] Guest Session Token security and server-side token hashing are accepted.
- [ ] Claim transaction, idempotency, duplicate behavior, cross-user rejection, and rollback are
      accepted.
- [ ] Version pinning, server-authoritative scoring, replay basis, and immutable historical snapshots
      are accepted.
- [ ] `sessionStorage` and cloud responsibilities are accepted.
- [ ] Mock Auth and future WeChat/phone adapters remain cleanly separated.
- [ ] Minimum collection and policy-configurable anonymous retention are accepted.
- [ ] Gate 3C-1 remains blocked until this design receives human review.

Next safest step: human Gate 3C-0 contract review before any Gate 3C-1 schema, Auth, database, API,
or runtime implementation.

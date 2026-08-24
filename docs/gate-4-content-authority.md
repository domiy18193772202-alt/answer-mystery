# Gate 4 content authority and versioned runtime

## Purpose

Gate 4 introduces a relational Studio authoring system without changing the authority of any historical Gate 3C attempt. The four content authorities below have different jobs and must never be collapsed into one mutable source.

## Authority map

| Authority                | Formal source                                                                                                      | Mutable?                                      | Consumers                                                  | Rule                                                                                                                                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authoring truth          | PostgreSQL `studio_*` draft tables                                                                                 | Yes, through revision-checked Studio services | Studio editor, Preview Canvas, validator, simulator        | Never public; every mutation is authenticated, authorized, validated, audited, and optimistic-concurrency protected. World and shared-character dependencies advance every affected Test revision in the same transaction. |
| Published truth          | `published_test_versions`, `published_model_versions`, `published_result_template_versions`, `studio_publications` | No                                            | Generic published content service and public Published API | A publication freezes one canonical version tuple inside one PostgreSQL transaction. UPDATE and DELETE are rejected by database triggers.                                                                                  |
| Runtime truth            | `studio_current_publications` pointer plus the immutable tuple it references                                       | Pointer only                                  | New public test definition lookups                         | Draft is never read. An explicit historical `version` reads that immutable version; current reads the pointer. Offline removes only the pointer.                                                                           |
| Historical-attempt truth | Gate 3C `test_attempts`, `answers`, immutable `result_snapshots`                                                   | Completed history is immutable                | My Mystery, Collection, claim, replay/audit                | Each attempt keeps the version IDs and result content captured when it completed. A later Studio publication never re-scores or rewrites it.                                                                               |

## Bootstrap authority

`packages/domain/src/three-kingdoms/v1.ts#THREE_KINGDOMS_V1_CANDIDATE` remains the locked Gate 3A bootstrap fixture. `ThreeKingdomsCanonicalImporter` reads it directly; it does not maintain a hand-copied second question or model file. The importer stores a SHA-256 source hash and provenance, then writes normalized World, Test, Question, Option, Dimension, test-level dimension weight, OptionWeight, Character, CharacterVector, ResultTemplate, commercial-display, and asset-metadata records.

The bootstrap fixture is not a mutable production runtime. It is retained for migration and parity evidence. Import parity must prove 12 questions, 48 options, 12 characters, stable IDs, ordering, weights, vectors, and result copy before a Studio publication can be treated as equivalent.

## Publication transaction

The publication service executes this order in one PostgreSQL transaction:

1. acquire the per-test advisory publication lock;
2. resolve idempotency and require the stored fingerprint to match Test ID, source Draft revision, status, and notes before allocating a version;
3. lock the draft Test row and verify `expectedRevision`;
4. read and validate the complete authoring graph and formal engine model;
5. allocate the next canonical version number;
6. create immutable TestVersion, ModelVersion, and ResultTemplateVersion snapshots;
7. create the publication record;
8. switch the current pointer only for `published` status;
9. advance the draft revision and append a sanitized audit event;
10. commit.

An exception at any point rolls back every version row, publication row, pointer update, draft revision update, and audit row. The five injected checkpoints used by integration tests are after TestVersion, after ModelVersion, after ResultTemplateVersion, before Publication, and before pointer update.

## Generic runtime and parity gate

The generic lookup is `testSlug -> PublishedContentDefinition`. The returned definition is composed only from immutable version snapshots. The server derives the formal Personality Engine model from the published ModelVersion and never evaluates a second Studio scorer.

The Client exposes `/api/public/tests/:slug` and `/api/public/tests/:slug?version=N`. `?draft=1` is rejected with HTTP 403. Unversioned current reads use `no-store` because the current pointer is revocable authority; explicit immutable versions use durable public immutable caching. The current Gate 3 client experience continues to use the locked Gate 3 runtime until the parity harness proves the fixed profiles, all-one-option patterns, mixed patterns, and seeded random patterns have identical `finalCharacterId`, ranking, normalized global dimensions, and local dimensions.

## Offline and history

Offline removes the current-publication pointer and advances the draft status/revision. It does not delete or mutate any publication or version. New starts through the generic current lookup stop resolving; explicit historical versions remain readable. Existing Gate 3C attempts, answers, claims, archives, and ResultSnapshots are untouched.

## Security boundaries

- Development/test Mock Studio Admin is server-created and database-backed; the browser cannot choose a role.
- Production without a formal Admin Provider fails closed.
- Studio session tokens are random 256-bit values, stored as SHA-256 hashes in PostgreSQL, and delivered in HttpOnly, SameSite=Strict cookies.
- Writes require server-side RBAC, exact Origin, strict schemas, bounded bodies, private no-store responses, and safe error mapping.
- Ordinary Test edits cannot change world ownership or lifecycle status; ordinary Character edits cannot change world ownership. Publication and offline transitions require `PUBLISH_CONTENT`.
- Database guards require test-character and local-vector relationships to remain within one world and one owning test.
- Asset metadata allows only `/assets/`, `http:`, or `https:` URLs without URL userinfo; the server does not fetch submitted URLs.
- Structured React text rendering is used; no arbitrary HTML is accepted.
- Audit snapshots and reasons are sanitized in both application and persistence layers. Secret-shaped fields, authorization/cookie/session values, database URL credentials, URL userinfo, and sensitive signed query parameters are redacted before append-only storage.
- No database URL, HMAC key, admin token, postgres driver, or Drizzle implementation is exported to a browser component.

## Deliberate non-authorities

Dashboard statistics and simulator output are derived evidence, not content authority. Simulator distribution is seeded synthetic model QA and must not be described as production choice rate, completion rate, psychometric validity, or mathematical reachability. Commercial display configuration is publishable copy and integer-cent pricing only; it is not an Order, Payment, refund, membership, point, or commission system.

# Gate 4 Studio MEGA F1 verification evidence

Verification date: 2026-08-24 (Asia/Shanghai)

## Repository gate

| Check                       | Verified value                             |
| --------------------------- | ------------------------------------------ |
| Project root                | `D:\Projects2\answer-mystery`              |
| Branch                      | `codex/v1-gate3-three-kingdoms`            |
| Baseline/current HEAD       | `30fc2762ae792ad108e76d86ee50fbce93fc4c50` |
| Commit count                | `10`                                       |
| HEAD changed during F1      | No                                         |
| Git add / commit / push     | No / No / No                               |
| Deployment / cloud creation | No / No                                    |

The first-level gate matched before exploration. Existing uncommitted Gate 4 work was preserved. Final staged count and exact payload counts are recorded in the final package receipt.

## Automated matrix

| Verification                     | Final result                                                                                                                                                                                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Root Vitest discovery/run        | PASS; 22 files passed and 2 PostgreSQL files skipped without a DB environment; 219 tests passed and 61 PostgreSQL tests skipped                                                                                                                                            |
| Gate 4 PostgreSQL integration    | 21/21 passed in one real PostgreSQL test file                                                                                                                                                                                                                              |
| Gate 3C PostgreSQL regression    | 40/40 passed in one real PostgreSQL test file                                                                                                                                                                                                                              |
| Complete distinct runnable total | PASS; the 61 skipped PostgreSQL cases were run separately below, producing 24 distinct test files and 280/280 distinct tests passed                                                                                                                                        |
| Lint                             | PASS; `eslint . --max-warnings=0`, zero warnings                                                                                                                                                                                                                           |
| Root + Client + Studio typecheck | PASS; root `tsc` and both app typechecks                                                                                                                                                                                                                                   |
| Client + Studio production build | PASS; both Next.js optimized production builds completed                                                                                                                                                                                                                   |
| Prettier                         | PASS; all matched files use Prettier style                                                                                                                                                                                                                                 |
| Git whitespace                   | PASS; `git diff --check` exited 0 (line-ending notices only)                                                                                                                                                                                                               |
| Migration repeat safety          | PASS; formal local database and clean integration database both repeat-migrated                                                                                                                                                                                            |
| Schema drift                     | PASS; Drizzle reported 34 tables and no schema changes to generate                                                                                                                                                                                                         |
| Database structure               | PASS; 34 public tables and 23 distinct protection triggers                                                                                                                                                                                                                 |
| Secret scan                      | PASS_WITH_CLASSIFIED_TEST_FIXTURES; 166 payload files scanned, zero private/high-confidence API keys and zero literal long Authorization headers; credential URL and sensitive literal matches occur only in the named sanitizer/integration fixtures that prove redaction |
| Targeted Browser review          | PASS_TECHNICALLY; 8 required screenshots, no document overflow, no Gate 4 console errors/warnings                                                                                                                                                                          |

## PostgreSQL and migration receipts

- Migration: `packages/database/drizzle/0004_stiff_vapor.sql` with generated `0004_snapshot.json` and journal entry.
- The migration adds and backfills non-null publication request fingerprints while temporarily disabling only the immutable publication trigger for the bounded backfill, then immediately re-enabling it.
- The formal local database retained its three pre-existing publication rows across migration.
- Repeat migration completed successfully.
- `DATABASE_CHECK=PASS database=answer_mystery_gate4 host=loopback tables=34 triggers=23`.
- `pnpm db:generate` reported “No schema changes, nothing to migrate.”
- No database URL or credential is recorded in this evidence.

## Required preserved regressions

- Canonical importer parity: 12 Questions, 48 Options, 12 Characters; exact stable IDs, ordering, weights, vectors, and canonical provenance.
- Generic `shanhai-*` second-World authoring, validation, publication, current lookup, and immutable historical lookup.
- Formal Personality Engine deterministic simulations at 100, 1,000, and 10,000 samples.
- Gate 3C completed Attempt, Answer, and ResultSnapshot immutability after later Studio publication.
- Five transactional failure checkpoints with zero partial publication artifacts.
- Concurrent exact idempotent retries deduplicate; distinct keys serialize to sequential versions.

## HTTP authority receipts

| Route state                                        | HTTP | Cache-Control                                             |
| -------------------------------------------------- | ---- | --------------------------------------------------------- |
| Client current                                     | 200  | `no-store, max-age=0`                                     |
| Client explicit V1                                 | 200  | `public, max-age=31536000, immutable`                     |
| Client Draft request                               | 403  | `no-store, max-age=0`                                     |
| Studio current                                     | 200  | `no-store, max-age=0`                                     |
| Studio explicit V1                                 | 200  | `public, max-age=31536000, immutable`                     |
| Authenticated Studio mutation sent as `text/plain` | 422  | `VALIDATION_FAILED`; exact `application/json` requirement |

## Outcome boundary

This evidence establishes technical readiness and `SELF_REVIEW` only. It does not establish `HUMAN_VISUAL_ACCEPTANCE` and is not `PASS_LOCKED`.

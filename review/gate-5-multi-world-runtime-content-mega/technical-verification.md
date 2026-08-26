# Gate 5 F1 technical verification

Date: 2026-08-26

The final matrix below was run after the last Gate 5 product source, contract-documentation, config, and permanent-test change. Evidence/manifest recording followed the runs and did not change product behavior.

## Official commands

The repository’s actual integration script is:

```text
pnpm test:integration
```

It expands to Vitest 4.1.11 with scripts/vitest.integration.config.ts and the four permanent PostgreSQL files. The config uses pool: forks and fileParallelism: false; the removed unsupported --poolOptions.forks.singleFork flag is not used.

The review bootstrap remains a separate explicit command with GATE5_DATABASE_URL:

```text
pnpm exec vitest run --config scripts/vitest.integration.config.ts \
  tests/integration/gate-5-review-database-bootstrap.integration.test.ts
```

## Fresh results

| Gate                           | Current command/result                                                  |
| ------------------------------ | ----------------------------------------------------------------------- |
| Targeted B1/B2 permanent tests | 2 files, **80/80 PASS**                                                 |
| Route V1/V2 pin regression     | 1 file, **3/3 PASS**                                                    |
| Root non-DB                    | pnpm exec vitest run --no-file-parallelism → **24 files, 299/299 PASS** |
| Gate 3C PostgreSQL             | **40/40 PASS**                                                          |
| Gate 4 PostgreSQL              | **21/21 PASS**                                                          |
| Gate 5 PostgreSQL              | **6/6 PASS**                                                            |
| Gate 5 route version pin       | **3/3 PASS**                                                            |
| Official PostgreSQL total      | 4 files, **70/70 PASS**, 0 failed                                       |
| Review DB bootstrap            | **1/1 PASS**                                                            |
| Lint                           | pnpm lint → PASS, 0 warnings                                            |
| Root typecheck                 | pnpm exec tsc --noEmit -p tsconfig.json → PASS                          |
| Client typecheck               | pnpm --filter @answer-mystery/client typecheck → PASS                   |
| Studio typecheck               | pnpm --filter @answer-mystery/studio typecheck → PASS                   |
| Client production build        | pnpm --filter @answer-mystery/client build → PASS                       |
| Studio production build        | pnpm --filter @answer-mystery/studio build → PASS                       |
| Prettier                       | pnpm format:check → PASS                                                |
| Git whitespace                 | git diff --check → PASS                                                 |
| Review schema drift            | pnpm --dir packages/database db:check → PASS, 36 tables / 26 triggers   |
| Secret scan                    | high-confidence credential/private-key scan → 0 matching files          |

Two pre-final runs exposed a deterministic test-infrastructure gap: the Gate 5 full-database truncate/reseed beforeEach hook inherited Vitest's 10-second default and occasionally crossed that limit before assertions (69/70), including once without concurrent bootstrap load. The permanent hook now has an explicit 30-second ceiling, matching the file's database setup scale; no assertion or product timeout was relaxed. After that change, the focused Gate 5 PostgreSQL file passed 6/6, the final official command passed 70/70 in 192.98 seconds, root non-DB passed 299/299 in 80.47 seconds, and bootstrap passed 1/1 in 17.48 seconds.

## Permanent F1 regression locations

- tests/unit/gate-5-cross-bundle-error-mapping.test.ts
- tests/gate-5-content-pack-and-model.test.ts
- tests/integration/gate-5-route-version-pin-regression.integration.test.ts
- tests/integration/gate-5-multi-world-postgres.integration.test.ts
- tests/integration/gate-5-review-database-bootstrap.integration.test.ts

There is no temporary module-identity probe in the final source payload. Cross-bundle behavior is verified through constructed foreign Error objects plus the real Next lazy guest flow.

## Local PostgreSQL isolation

- Official integration tests use the local root URL answer_mystery_gate5_test_root and create/drop scoped temporary databases.
- Review bootstrap and final truth queries use only the local answer_mystery_gate5 review database.
- A reversible postgres:16-alpine helper exposed the existing review volume on loopback port 56599 for this session; it is stopped and removed after verification.
- No production database or real user data is in scope.

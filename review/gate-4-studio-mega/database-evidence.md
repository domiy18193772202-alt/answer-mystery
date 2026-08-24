# Gate 4 Studio MEGA database evidence

## Environment

- Engine: local `postgres:16-alpine` container
- Host classification: loopback only
- Formal local database: `answer_mystery_gate4`
- Integration root database: `answer_mystery_test_root`
- No cloud database, production database, database volume export, or credential is included in the review package.

## Schema and migration receipts

| Receipt                     | Result                                          |
| --------------------------- | ----------------------------------------------- |
| Drizzle migrations recorded | 5 (`0000`–`0004`)                               |
| Public base tables          | 34                                              |
| Public indexes              | 94                                              |
| Distinct public triggers    | 23                                              |
| Repeat migrate              | PASS                                            |
| Fresh integration migrate   | PASS                                            |
| Drizzle generate check      | PASS; no schema drift                           |
| `pnpm db:check`             | `DATABASE_CHECK=PASS ... tables=34 triggers=23` |

Gate 4 adds normalized tables for admin users/sessions, worlds, tests, questions, options, global and test-local dimensions, option weights, test dimension weights, characters, test-character links, global and local vectors, result templates, assets, commercial display, audit, canonical import provenance, three immutable version tables, publications, and current pointers. The ten Gate 3C tables remain present.

## Database constraints and guards

- Foreign keys preserve graph ownership and version-tuple integrity.
- Unique indexes protect slugs, stable keys, sort positions, dimension mappings, test-character links, locale templates, idempotency keys, and version numbers.
- Check constraints bound revisions, vector values, weights, statuses, prices, and publication versions.
- Question, option, character, and publication operations use explicit transactions where multi-row consistency is required.
- Published TestVersion, ModelVersion, ResultTemplateVersion, publication records, audit records, canonical import receipts, and global dimension registry rows are immutable through triggers.
- Current-publication pointers may reference only a matching test/publication tuple.
- Publication tuples require one Test ID, version number, and source Draft revision across all three immutable version rows.
- Option and test-dimension guards reject dimensions outside the allowed global-or-test-local registry.
- Test and Character world ownership is immutable through ordinary updates; test-character links require the same world; local character vectors require a dimension owned by the same test and a same-world character linked to that test.

The 23-trigger total includes the eight named Gate 3C protection triggers and fifteen Gate 4 triggers. `information_schema.triggers` lists UPDATE and DELETE events separately for multi-event triggers; the receipt counts distinct trigger names.

## Persistence and restart evidence

1. Canonical Three Kingdoms content was imported, the Studio process was restarted, and the exact 12/48/12 graph remained.
2. V1 was published, the Studio process was restarted, and V1 plus the current pointer remained.
3. A V2 Draft edit was saved, the process was restarted, and the Draft revision plus V1 remained.
4. V2 was published and another restart preserved V1, V2, and current=V2.
5. The second relational world/test, its two characters, vectors, templates, commercial config, and V1 publication survived subsequent restarts.
6. A pre-publication Gate 3C result snapshot remained byte-for-byte equal after a new Studio publication.

## Canonical and generic content counts

| Test slug        | Questions | Options | Characters | Publication state   |
| ---------------- | --------: | ------: | ---------: | ------------------- |
| `three-kingdoms` |        12 |      48 |         12 | V1 + V2, current V2 |
| `shanhai-roles`  |         1 |       2 |          2 | V1, current V1      |

Canonical import SHA-256:

`093c6a94c6a33f7e09a4fde66080729a95a3a36e0dabb5a00cd552b821552e45`

Recorded provenance:

`packages/domain/src/three-kingdoms/v1.ts#THREE_KINGDOMS_V1_CANDIDATE`

## Integration receipts

- Gate 4 real PostgreSQL integration: the F1 run expands the suite to 21 tests covering fresh/repeat migration, existing-row fingerprint backfill, canonical parity, restart durability, full graph revision propagation, lifecycle authority, multi-world guards, generic second-world publication, persisted audit sanitation, optimistic conflict, duplicate IDs/local vectors, 100/1000/10000 simulation, five rollback checkpoints, mixed-source tuple rejection, V1/V2 immutability, current/offline cache authority, idempotency fingerprints, concurrency, and historical attempt authority.
- Gate 3C real PostgreSQL regression: 40/40 passed, including Guest/Mock Auth credential hashing, restart, claims, completion, 50 concurrency races, retake/archive/collection, constraints, immutability, retention, and index-enabled query plans.

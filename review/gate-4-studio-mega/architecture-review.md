# Gate 4 Studio MEGA architecture review

## Outcome

Gate 4 adds a generic relational authoring and immutable publication system without changing the authority of the Gate 3C historical attempt store. A second world (`shanhai-mystery`) and test (`shanhai-roles`) were created, modeled, simulated, published, and read through the generic public slug endpoint without copying a TypeScript content module.

## Layer ownership

| Layer                                                   | Authority and responsibility                                                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `packages/domain/src/studio-authoring`                  | ORM-free Draft, publication, audit, permission, and repository contracts                                      |
| `packages/schemas/src/studio-authoring.ts`              | Strict bounded commands; rejects unknown/client-authority fields                                              |
| `packages/database/src/postgres/studio-repositories.ts` | The single relational Studio adapter and transaction boundary                                                 |
| `packages/application`                                  | RBAC, optimistic authoring, canonical import, graph validation, simulation, publication, and published lookup |
| `packages/personality-engine`                           | The only scorer and simulator algorithm implementation                                                        |
| `apps/studio/app/_server`                               | Server-only configuration, session/auth wiring, persistence lifecycle, and HTTP guards                        |
| `apps/studio/app/_components`                           | Authenticated browser UI; never imports Drizzle, SQL, credentials, or raw database configuration              |
| `apps/client/app/api/public/tests/[slug]`               | Published-only immutable lookup; Draft access is explicitly denied                                            |

## Four distinct content authorities

1. Canonical bootstrap authority is the locked Three Kingdoms fixture plus its recorded SHA-256 provenance. It is import material, not the mutable runtime.
2. Authoring authority is the normalized `studio_*` Draft graph in PostgreSQL. Mutations require authentication, permission, strict validation, expected revision, and audit.
3. Published runtime authority is the immutable TestVersion + ModelVersion + ResultTemplateVersion tuple selected by a publication pointer.
4. Historical attempt authority remains the Gate 3C `test_attempts`, `answers`, and immutable `result_snapshots`. Later publications never re-score or rewrite it.

## Generic authoring proof

The UI and service boundary support World, Test, Question, Option, sparse option weights, global/test-local dimensions, Character, character vectors, ResultTemplate, commercial display configuration, assets, validation, simulation, and publication for arbitrary relational IDs. The second-world exercise caught one real cross-layer defect: Studio-generated namespaced IDs use `type:value`, while the personality-engine stable-ID validator originally omitted `:`. The shared validator now explicitly accepts namespaced stable IDs, with a unit regression test; the second test then validated with zero blockers and zero warnings.

Character vectors are test-aware. Global vectors remain shared registry values; local vectors are stored and replaced under an explicit Test ID. Duplicating a Test creates fresh Test/Question/Option/local-dimension IDs and copies local vectors onto the cloned test-local dimensions without deleting the source test's vectors.

## Publication design

- Validation derives one formal EngineModel from the current Draft graph.
- One PostgreSQL transaction creates immutable TestVersion, ModelVersion, ResultTemplateVersion, publication record, audit event, and (for `published`) current pointer.
- Five injected failure checkpoints prove complete rollback: after TestVersion, after ModelVersion, after ResultTemplateVersion, before publication, and before pointer update.
- Idempotency keys deduplicate retries; concurrent publications serialize per test; concurrent retries produce exactly one publication.
- Database triggers reject update/delete of published version rows, publication rows, canonical import receipts, global dimensions, and audit history.

## Studio UI architecture

The implementation preserves the approved Precision Editorial Workbench hierarchy:

- left: Structure Tree and ordering operations;
- center: authorization-bound Draft Preview Canvas with 375×812 and 1440×900 modes;
- right: contextual Property Inspector;
- separate production surfaces for character library/vector/template, matrix, simulator, validation, publications, audit, and commercial display.

The Draft preview reuses the locked Gate 1B assets, Client copy hierarchy, question/choice/progress semantics, and result/paywall content contracts. It does not expose a public Draft route and does not contain a second scorer. Direct React component reuse is intentionally partial because the locked Client screens are coupled to Guest-attempt navigation; the shared authority is content and formal engine behavior rather than an unsafe embedding of Client runtime state.

## Review findings and bounded corrections

- Fixed optimistic conflict error translation so application `EDIT_CONFLICT` is not mistaken for a PostgreSQL transport code; browser proof confirms stale input remains visible.
- Fixed the Test dimension-weight bootstrap so every new Test receives all global dimension weights, and an update repairs a missing row. Integration coverage deletes one row and verifies repair back to eight.
- Fixed multi-test character filtering and test selection so new-world characters do not edit the first test implicitly.
- Fixed Structure Tree hover controls so they do not horizontally shrink or reflow the selected question at 1024 px.
- Added eager loading to above-fold Studio images; final fresh browser logs are clean.
- Updated the historical Gate 1C contract test to verify the live catch-all router and database-backed editor/simulator instead of deleted prototype files.
- Scoped the Gate 3C trigger regression to its eight named triggers so the eleven additional Gate 4 triggers do not create a false regression.

## Deferred boundaries

- `SPACE_7_KNOWN_DEBT=RECORDED_NOT_FIXED`
- `MOBILE_320_TOPBAR_POLISH_DEBT=RECORDED_NOT_FIXED`
- `SNAPSHOT_SUPERSEDES_DB_DEFENSE_IN_DEPTH=DEFERRED`
- Real auth, SMS, payment, orders, refunds, growth, analytics ingestion, cloud resources, and deployment remain outside this Gate.
- Human visual acceptance remains pending.

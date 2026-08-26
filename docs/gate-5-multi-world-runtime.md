# Gate 5 multi-world runtime and content mega

## Purpose

Gate 5 generalizes the Three Kingdoms-only product into an arbitrary-world runtime driven by the Studio publication pipeline. The Personality Engine stays world-agnostic: there is no per-world scoring engine. Each world is just a published test graph with dimensions, weights, vectors, and result templates.

## World inventory

Six worlds are published through the immutable publication flow:

| World           | Test slug                | Theme    |
| --------------- | ------------------------ | -------- |
| Three Kingdoms  | `three-kingdoms`         | 乱世抉择 |
| Shanhai Jing    | `shanhai-spirit`         | 山海秘境 |
| Journey to West | `journey-west-companion` | 西游秘境 |
| Jianghu         | `jianghu-role`           | 江湖秘境 |
| Afterlight      | `afterlight-role`        | 末日秘境 |
| Greek Myth      | `greek-myth-archetype`   | 希腊神话 |

Real database totals: 6 worlds, 6 tests, 72 questions, 288 options, 72 characters, 6 current publications.

## Four-layer truth

| Layer            | Formal source                                                                | Mutable? | Consumers                             |
| ---------------- | ---------------------------------------------------------------------------- | -------- | ------------------------------------- |
| Authoring truth  | Studio normalized PostgreSQL Draft graph (`studio_*`)                        | Yes      | Studio editor, portfolio QA, export   |
| Published truth  | Immutable publication tuple (`published_*_versions` + `studio_publications`) | No       | Published catalog, runtime lookup     |
| Runtime truth    | Attempt pinned tuple (`attempt_publication_bindings` binding)                | No       | Answer, complete, result              |
| Historical truth | Immutable `result_snapshots`                                                 | No       | My Mystery, Collection, claim, replay |

## Generic runtime

`resolveCurrentAttemptRuntime(testSlug)` resolves through the published resolver; without PostgreSQL it falls back to the canonical Three Kingdoms read-only adapter (`canonicalThreeKingdomsRuntime`). `resolvePinnedAttemptRuntime(attempt)` always resolves through the attempt's pinned tuple, so a completed V1 attempt keeps V1 forever even after V2 publishes.

`AttemptPublicationBinding` tuples TestVersion, ModelVersion, and ResultTemplateVersion at start. Completion authority is the attempt binding, never the current publication pointer.

## Client information architecture

- `Home` renders world cards from the published catalog (`/api/public/catalog`, `no-store`).
- `Explore`/`Worlds` is the same published catalog; it never reads Studio drafts, Content Pack JSON, or a hardcoded world array.
- `Intro` → `Question journey` → `Result` are driven by `AttemptRuntimeDefinition` from the generic runner.
- `Collection` and `My Mystery` show identities and attempts across all worlds; legacy Gate 3C Three Kingdoms history remains readable.

## Compatibility

Old Gate 3C attempts keep the canonical seven-field `ResultContentSnapshot` contract; no byte/field-level break is introduced. New publication-bound attempts use the world/test/publication metadata fields.

## Offline semantics

Offline removes only the current pointer. New starts stop resolving; explicit historical versions and existing pinned attempts remain fully readable and completable.

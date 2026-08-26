# Content Pack format

## What a Content Pack is

A Content Pack is the **transport format only**. It is the portable exchange artifact between Studio authoring environments. The **authoring truth** always remains the normalized Studio PostgreSQL Draft graph. Content Pack JSON is generated from that graph by export, and re-materializes it by import; it is never treated as the live runtime source.

Each pack contains exactly one world and one test (12 questions / 48 options / 12 characters in the Gate 5 profile).

## Top-level contract

| Field                      | Meaning                                                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------- |
| `packSchemaVersion`        | Format version, currently `1`.                                                                     |
| `packId`                   | Stable identity of the pack across revisions.                                                      |
| `packRevision`             | Monotonic revision; a stale revision is rejected on import.                                        |
| `contentHash`              | `sha256:` of the canonical stable-serialized payload (all fields except `contentHash` itself).     |
| `provenance.source`        | Free-text source description.                                                                      |
| `provenance.createdAt`     | Deterministic export time (runtime/audit timestamps are excluded from parity-sensitive fields).    |
| `provenance.rights`        | Rights statement.                                                                                  |
| `provenance.authoringNote` | Authoring note.                                                                                    |
| `world`                    | Normalized world (id, slug, display names, descriptions, theme, assets).                           |
| `test`                     | Normalized test with `worldId` relation to the pack world.                                         |
| `globalDimensions`         | Global dimension definitions (id, labels, sort order, read-only flag).                             |
| `localDimensions`          | Local/world-specific dimension definitions.                                                        |
| `dimensionWeights`         | Weight vector per dimension (`dimensionId` → `weight`).                                            |
| `questions`                | Ordered questions; each `options[]` entry carries its `weights` vector (`dimensionId` → `weight`). |
| `characters`               | Identities with global/local vectors, keywords, result copy; each carries a `resultTemplate`.      |
| `commercial`               | Commercial flags (free result, deep report, price/currency, paywall copy).                         |
| `assets`                   | Portable asset list (or empty when the pack is typography/token only).                             |

## Determinism

`contentHash` is computed over a stable JSON serialization (sorted object keys). Export deliberately excludes database-generated IDs, session/actor info, audit timestamps, and credentials so a round trip from a fresh database reproduces semantic parity.

## Service lifecycle

1. **Validate** — parse with Zod and assert semantic invariants (`contentHash` match, test→world relation, unique ids, known dimensions, vector dimensions, required result templates, supported schema version).
2. **Dry run** — report `ready` or `already_imported` plus the concrete changes, inside the same read path used by import.
3. **Import** — runs in one PostgreSQL transaction behind Studio auth, RBAC, audit, and an immutable import record. It never auto-publishes; publishing is a separate explicit publication-service call.
4. **Re-import** — same pack + same revision + same hash is idempotent (`already_imported`); a same-revision different hash is a conflict; a stale revision is a conflict. There is intentionally **no automatic update** for a newer revision today — a newer revision targeting an already-imported live Draft graph is a conflict unless/until a dedicated update workflow is designed and tested.
5. **Conflict** — a stale revision, a same-revision different hash, or a live conflict with the current Draft graph aborts the import.
6. **Export** — reads the current Draft graph and produces a canonical pack with a fresh `contentHash`.

## Security-rejected inputs

Duplicate world/test/question/option ids, invalid relationships, unknown dimensions, wrong vector dimensions, missing result templates, bad schema version, bad content hash, stale pack revision, oversized body (bounded request), unexpected fields (Zod strips/rejects per schema), URL userinfo, and sensitive URL query parameters are all rejected.

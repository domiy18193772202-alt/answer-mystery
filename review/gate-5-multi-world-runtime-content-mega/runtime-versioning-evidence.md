# Gate 5 F1 runtime versioning evidence

Date: 2026-08-26

## Enforced rule

When a usable current publication exists, every genuinely new attempt binds that exact immutable publication tuple. An existing active attempt resumes its already-pinned tuple. Historical Gate 3C attempts without a Gate 5 binding preserve their legacy behavior and are never retrofitted with invented publication identifiers.

The relevant application boundaries are:

- packages/application/src/attempt-runtime-definition.ts for current-versus-pinned resolution;
- packages/application/src/anonymous-attempt-service.ts for resume-before-create and immutable creation;
- packages/application/src/published-content-service.ts for current and exact-binding reads;
- packages/database/src/postgres/studio-repositories.ts for current pointer joins and exact version tuple queries;
- attempt_publication_bindings for the immutable one-to-one attempt binding.

## Previously discovered product defect

A genuinely new Guest after Three Kingdoms V2 could follow a stale V1 creation path. This was a product defect, not accepted behavior. The current source resolves creation from the current published pointer, while resume continues to use the attempt’s pinned tuple.

The permanent real-route regression now proves:

1. Publish Three Kingdoms V1 and start Guest A → V1 tuple.
2. Publish a distinguishable V2 → public catalog/current pointer report V2.
3. Resume Guest A → same attempt remains wholly V1.
4. Create genuinely new Guest B → a new attempt bound wholly to V2.
5. Complete both → each uses its own pinned model and result-template version.
6. Exercise the same transition for a generic non-Three-Kingdoms world.
7. Take current publication offline → an existing bound attempt can finish; a new start returns HTTP 409.
8. Republish V2 → later new starts use V2.

The route suite passes 3/3 as part of the official 70/70 PostgreSQL command.

## Cross-bundle route boundary

Next development bundling can produce a foreign constructor identity, so instanceof alone is insufficient. The F1 fix does not trust error.name by itself.

Client and Studio mappers require:

- a credible non-plain Error-like instance;
- exact stable name;
- a known valid code when the contract defines one;
- correctly typed fields consumed by the HTTP mapper;
- for Zod, a credible ZodError object with a non-empty valid issues array.

Local errors and constructed foreign equivalents map correctly. Name-only objects, invalid codes, valid-code/wrong-name pairs, malformed fields, unknown errors, and fake Zod objects remain unknown and fail safe. A fresh real Next guest journey confirms HTTP 401 → 201 → 200.

## Current review database truth

- Three Kingdoms publication history: V1 and V2.
- Three Kingdoms current pointer: V2.
- Current publication pointers: 6 usable rows.
- Published test/model/result-template version rows: 7 / 7 / 7.
- Attempts: 26.
- Immutable attempt publication bindings: 26.
- Binding gaps in the local review database: 0.

The current rows include both Three Kingdoms V1 and V2 attempts; no migration rewrote old tuples.

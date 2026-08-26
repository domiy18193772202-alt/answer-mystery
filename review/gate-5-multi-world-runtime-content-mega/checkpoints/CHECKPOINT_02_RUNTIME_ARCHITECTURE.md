# Checkpoint 02 — Runtime architecture

## Existing authorities retained

- Studio draft graph in PostgreSQL remains authoring truth.
- Gate 4 `PublishedTestVersion`, `PublishedModelVersion`, and `PublishedResultTemplateVersion` remain immutable published truth.
- `packages/personality-engine` remains the only scorer and simulator engine.
- Existing Gate 3C `TestAttempt`, `Answer`, `ResultSnapshot`, ownership, claim, and archive rows remain readable without backfill.

## Gate 5 compatibility decision

1. Keep the existing non-null Attempt version strings unchanged so old Gate 3C records preserve their exact values.
2. Add a separate nullable-by-absence, one-to-one immutable publication-binding table for new generic attempts. Do not create bindings for historical rows.
3. A new start resolves the current published test by slug, then atomically records the Attempt plus the exact immutable publication tuple.
4. A database guard validates that tuple against the current pointer while holding the same per-Test advisory lock used by publish/offline. This linearizes publish/offline/start races.
5. Answer and completion resolve only the Attempt's pinned tuple. Removing the current pointer cannot prevent an already pinned Attempt from completing.
6. The canonical Three Kingdoms resolver remains as an explicit compatibility adapter for old Gate 3C Attempt values; it is not the authority for new Gate 5 starts when PostgreSQL published content is configured.
7. Public catalog reads current published snapshots only. Explicit historical versions remain immutable-readable and cacheable.
8. Content Pack is a validated transport. Import and CLI/UI paths call the same Studio application service and normalized repository operations inside one transaction; they never publish automatically.

## Git boundary

- Gate 5 baseline HEAD: `4adeb2b109241ef1d0375ec8edcd8dc60155e9d4`
- Gate 5 add/commit/push: `NO / NO / NO`

# Gate 5 F1 architecture review

Date: 2026-08-26

## Scope and retained authorities

Gate 5 adds a generic six-world published runtime while preserving the established authorities:

- PostgreSQL Studio draft graph remains authoring truth.
- Published test, model, and result-template versions are immutable.
- packages/personality-engine remains the only scorer and simulator.
- Gate 3C attempts, answers, results, ownership, claim, and archive data remain readable without fabricated backfill.
- Historical attempts retain their recorded version strings and result snapshots.

Current content truth is 6 worlds, 6 tests, 72 questions, 288 options, and 72 characters. The five new worlds are Content Pack/data driven.

## Generic runtime and immutable binding

The runtime resolves a test slug through the current publication pointer only when creating a new attempt. Attempt creation records the exact publication, test version, model version, and result-template version in attempt_publication_bindings under the same per-test serialization boundary used by publication lifecycle operations.

Resume, answer, completion, and historical reads resolve the pinned tuple rather than re-reading the current pointer. Therefore:

- an old V1 attempt remains V1 after V2 is published;
- a genuinely new guest after V2 binds V2;
- a new Shanhai guest binds Shanhai’s current tuple;
- no attempt may mix versions from different publications;
- a bound attempt may complete after its publication is taken offline;
- a new start while offline returns HTTP 409;
- an immutable historical result snapshot remains readable.

The real route-level PostgreSQL regression suite verifies these boundaries.

## Content Pack path

The import architecture is:

validation → dry run → conflict/idempotency decision → Content Pack application service → normalized PostgreSQL repositories → Studio audit log

Import never auto-publishes and never uses raw ad hoc SQL from the transport layer.

Reimport behavior is intentionally conservative:

- same pack id + revision + hash → already_imported;
- same revision + different hash → conflict;
- stale revision → conflict;
- newer revision targeting an existing live Draft graph → conflict until a separate update workflow is designed.

## Presentation boundary

Runtime resolution, questions, scoring, immutable binding, result generation, Collection, My Mystery, claim, and retake semantics are generic across worlds. No per-world React branch or scoring engine is required for a new Content Pack.

The Client presentation layer does contain a small known mapping for theme keys, accents, labels, and card order. That mapping is presentation-only and is not used to choose questions, weights, characters, scorer behavior, or publication versions. The review therefore does not overclaim an absence of world-specific presentation mapping.

## F1 risk disposition

| Area                                            | Classification                | Disposition                                                                               |
| ----------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------- |
| Stale V1 tuple on a genuinely new post-V2 guest | Product defect                | current-publication creation path corrected; permanent real-route V1/V2 regression passes |
| Cross-bundle Error constructor identity         | Product route-boundary defect | trusted structural predicates added                                                       |
| Name-only error/Zod recognition                 | Product/security defect       | rejected unless full credible structure is present                                        |
| Sensitive Content Pack URL query keys           | Product/security defect       | normalized shared policy expanded and tested                                              |
| Unsupported Vitest integration CLI flag         | Repository tooling defect     | official config-backed command passes 70/70                                               |
| Historical 1264 × 569 files named client-375-*  | Evidence defect               | retained as history, excluded from final 375 acceptance                                   |
| Windows path-case webpack duplication           | Local environment issue       | LOCAL_ENVIRONMENT_ISSUE_NOT_GATE5_PRODUCT_DEFECT                                          |

## Git boundary

- Baseline branch: codex/v1-gate3-three-kingdoms
- Baseline/current HEAD: 4adeb2b109241ef1d0375ec8edcd8dc60155e9d4
- Gate 5 add / commit / push / deploy: NO / NO / NO / NO

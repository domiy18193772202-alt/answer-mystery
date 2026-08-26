# Gate 5 F1 blocker closure

Date: 2026-08-26

## B1 — cross-bundle error hardening

Status: **CLOSED**

- Client and Studio route boundaries require a credible non-plain error object, exact stable error name, valid known code where applicable, and typed mapper fields.
- Rate-limit recognition requires the exact RATE_LIMITED code.
- Archive/repository/claim errors require boolean retryable.
- Zod recognition requires the non-plain ZodError structure plus a non-empty, well-formed issues array.
- Name-only objects, unknown codes, wrong-name/valid-code pairs, malformed fields, unknown errors, and fake Zod errors fail safe.
- Permanent local/foreign/fake/malformed cases pass, and the real lazy guest flow is 401 → 201 → 200.

## B2 — Content Pack asset URL security

Status: **CLOSED**

- Shared Gate 4 sensitive-key normalization is reused.
- Sensitive query keys are rejected case-insensitively, including token, access token, auth/authorization, credential, signature/sig, key/api key, password, secret, and session families.
- Userinfo, malformed required URLs, and non-HTTP(S) schemes are rejected.
- Ordinary width, quality, version, and UTM query parameters remain valid.
- Permanent mixed-case and scheme/userinfo tests pass.

## B3 — official integration command

Status: **CLOSED**

- package.json invokes the checked-in deterministic integration config.
- No unsupported Vitest CLI flag remains.
- The exact official command passes 4 files / 70 tests.
- Review bootstrap passes separately 1/1.

## B4 — documentation/contract truth

Status: **CLOSED**

- Reimport semantics document idempotent same revision/hash and conservative conflicts for changed/stale/newer-on-live-draft inputs.
- Field names match the actual schema: globalDimensions, localDimensions, dimensionWeights, option weights, character resultTemplate, commercial, and assets.
- The real binding table is attempt_publication_bindings.
- The six real test slugs are used.
- No temporary-test reference remains.
- Architecture claims are limited to generic runtime/scoring/version binding; small theme/order presentation mapping is acknowledged.

## B5 — true 375 evidence and touch audit

Status: **CLOSED TECHNICALLY**

- Five required images are exactly 375 × 812.
- Each required state is present and has no page-level horizontal overflow.
- Two historical 1264 × 569 images with misleading names are explicitly excluded from final 375 acceptance.
- Sampled interactive controls meet the 44 × 44 px touch standard.
- Human visual acceptance remains a separate review step.

## Defect disposition

| Discovered issue                                      | Classification                   | Final disposition                                                                  |
| ----------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------- |
| New guest could bind stale V1 after Three Kingdoms V2 | Product defect                   | current publication lookup/version tuple fixed; V1/V2 real route regression passes |
| Cross-bundle instanceof identity split                | Product defect at route boundary | hardened structural recognition added                                              |
| Name-only structural error trust                      | Product/security defect          | exact name + Error evidence + code/field validation; fakes fail safe               |
| Incomplete sensitive Content Pack query-key filtering | Product/security defect          | shared normalized key policy and permanent tests                                   |
| Unsupported historical Vitest CLI flag                | Tooling defect                   | official script uses checked-in config and passes 70/70                            |
| Mislabeled historical 375 screenshots                 | Evidence defect                  | retained but excluded; five true 375 files verified                                |
| Drive-letter/path-case webpack duplication            | Local environment issue          | LOCAL_ENVIRONMENT_ISSUE_NOT_GATE5_PRODUCT_DEFECT; no product workaround            |

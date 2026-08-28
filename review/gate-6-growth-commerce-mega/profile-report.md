# Stage Profile review

Source: `StageProfileService` consumes only owned completed canonical results and their formal measured global dimension values. Equal means exclude missing/unmeasured entries; local world vectors and character labels do not redefine the global score. Repeated owner/source fingerprints reuse immutable snapshots with immutable source rows.

The precise confidence and trend thresholds are documented in `docs/gate-6-growth-commerce.md`. Labels describe observation coverage, not psychometric certainty. Empty histories produce no fabricated identity, neutral vector or stored profile.

## Actual browser observation

The inviter completed Three Kingdoms (刘备, 81.9%) and Shanhai (九尾听心者, 85.4%) through actual questions. After refresh, My Mystery and Profile showed 2 completed tests, 2 worlds, confidence “正在丰富”, 16 dimension observations and two real identities. Rounded displayed global values were 49, 61, 74, 48, 53, 27, 53, 44, with two observations per dimension.

The source explanation was expanded. Trend correctly stated insufficient history instead of drawing an invented growth curve. Collection grouped the two obtained identities by world. A first one-world profile remains a separate historical snapshot; its old canonical result did not change.

## Tests

Unit tests cover equal means, missing coverage measurements, duplicate/foreign/noncanonical sources, confidence boundaries, deterministic order and sufficient/insufficient trend history. PostgreSQL tests cover empty history, multiple guest worlds, merge with existing user history, persisted reload, source ownership and raw UPDATE/DELETE rejection. Regression suites retain historical ResultSnapshot/version-pin checks.

Evidence: `my-one-world-1440.jpg`, `profile-two-worlds-1440.jpg`, `collection-two-worlds-1440.jpg` and the four `matrix-profile-*` / `matrix-my-*` screenshots. Final matrix My screenshots were recaptured only after energy and entitlement widgets also finished loading.

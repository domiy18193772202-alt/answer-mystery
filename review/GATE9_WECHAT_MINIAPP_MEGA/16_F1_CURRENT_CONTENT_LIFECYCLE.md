# Gate 9 F1 — Current Content Server Lifecycle

## Verdict

```text
CURRENT_THREE_KINGDOMS_SERVER_QUESTION_COUNT=18
CURRENT_THREE_KINGDOMS_SERVER_LIFECYCLE=PASS
CURRENT_WORLD_COUNTS=18_15_16_16_20_15
```

The final Gate 9 proof no longer relies on the older 12-question Gate 3 route fixture. It constructs the current published service from the accepted Gate 8 F3 content-pack/calibration graph, exposes it through the real public and miniapp route handlers, and runs the current Three Kingdoms definition from catalog to canonical result.

This is a deterministic in-memory server test at the real application/route boundary. It does not claim a production database, domain, deployment, or production-data write.

## Current catalog contract

| World slug       | Server catalog question count |
| ---------------- | ----------------------------: |
| `three-kingdoms` |                            18 |
| `shanhai`        |                            15 |
| `journey-west`   |                            16 |
| `honor-of-kings` |                            16 |
| `afterlight`     |                            20 |
| `greek-myth`     |                            15 |

The catalog route response is parsed by the same miniapp network contract used by the client. The selected Three Kingdoms definition is then parsed and asserted to contain exactly 18 questions.

## Executed route chain

```text
GET public catalog
→ GET current published Three Kingdoms definition
→ POST miniapp guest session
→ POST miniapp attempt start
→ PUT miniapp answer × 18
→ POST miniapp attempt complete
→ server personality engine and canonical ResultSnapshot path
→ GET owned miniapp canonical result
```

Positive assertions:

- catalog and definition return `200`;
- an opaque guest token is issued without a browser cookie;
- the attempt accepts all 18 current question IDs and response shapes;
- completed status is `completed`;
- the completed attempt contains 18 answers;
- the server produces a non-empty canonical `characterId`;
- owned result read returns `200`, `worldSlug=three-kingdoms`, the current test slug, and `saved=false`;
- canonical result includes `experience.selectedPrimaryCharacterId`;
- canonical result contains zero LOCAL_REVIEW development-placeholder phrases.

## Content-source integrity

The test adapter reads the existing Gate 8 F3 calibration and Gate 7 content-pack graph and supplies it to the existing published-content/application services. It does not edit the registry, published versions, model versions, result-template versions, engine, character vectors, or historical semantics.

The local review generator is independently checked against the same six accepted content graphs and produces the same exact count vector. Thus the review adapter and current server route proof agree; neither remains on a 12-question branch.

```text
LOCAL_REVIEW_THREE_KINGDOMS_QUESTION_COUNT=18
SERVER_BOUND_THREE_KINGDOMS_QUESTION_COUNT=18
LONG_TERM_12_VS_18_DUAL_TRACK=NO
```

## Frozen-zone verification

Against base `50d78cd5b3091fc3ca31584e6618a65730f2e2ef`, each established Gate 8 frozen manifest has both `tracked_diff_count=0` and `untracked_count=0`:

| Frozen group                        | Tracked diff | Untracked |
| ----------------------------------- | -----------: | --------: |
| Personality Engine                  |            0 |         0 |
| F3 content and calibration          |            0 |         0 |
| Gate 7 character vectors            |            0 |         0 |
| Stage Profile V2 semantics          |            0 |         0 |
| published/history version semantics |            0 |         0 |

```text
F3_CONTENT_CHANGED=NO
ENGINE_CHANGED=NO
CHARACTER_VECTORS_CHANGED=NO
STAGE_PROFILE_SEMANTICS_CHANGED=NO
PUBLISHED_HISTORY_SEMANTICS_CHANGED=NO
```

# Gate 2 Test Matrix

Engine tests live in six independent `tests/personality-engine-*.test.ts` files. The fixture contains eight global dimensions, two local dimensions, ten four-option questions, eight characters, explicit dimension weights, and version IDs.

## Required edge cases

| Case                             | Coverage                                                                   |
| -------------------------------- | -------------------------------------------------------------------------- |
| A. All-low selections            | Single-dimension theoretical minimum → 0                                   |
| B. All-high selections           | Single-dimension theoretical maximum → 100                                 |
| C. Exact middle                  | Measured neutral selection → 50                                            |
| D. Single dimension              | Only `structure` participates                                              |
| E. Entirely unmeasured dimension | `normalized: 50`, `coverage: 0`, `measured: false`, excluded from distance |
| F. Asymmetric option ranges      | Exact raw/min/max and normalized formula assertion                         |
| G. `questionWeight != 1`         | Weighted raw and theoretical bounds assertion                              |
| H. `dimensionWeight = 0`         | Measured dimension excluded from match evidence                            |
| I. Identical characters          | Stable lexical tie and unreachable diagnostic                              |
| J. Extreme 0/100 characters      | Distance and similarity exact at both extremes                             |
| K. Local-only test               | Local match with every global dimension unmeasured                         |
| L. Global + local mixed          | Both scopes participate with explicit weights                              |
| M. Missing question              | Locatable `MISSING_REQUIRED_QUESTION` error                                |
| N. Duplicate answer              | Locatable `DUPLICATE_ANSWER` error                                         |
| O. Invalid numeric values        | NaN, Infinity, negative weights, and out-of-range vectors rejected         |

## Validation coverage

- Unknown question and option
- Duplicate question/option/character IDs through model validation paths
- Direct character reference in an option weight rejected as unknown dimension
- Invalid/malformed/colliding local dimension contracts
- Missing and mismatched versions
- Invalid TOP N, sample count, seed, strategy, and thresholds
- No measured positive-weight match dimension → explicit error
- All issues retain a stable code and input path; model validation returns all found issues

## Properties and invariants

- Same scoring input is deep-equal across 100 runs.
- Reordered object properties produce a deep-equal result.
- `normalized ∈ [0,100]` across generated fixture patterns.
- `similarity ∈ [0,100]` and `distance ∈ [0,100]`.
- Equal user/character vectors produce `similarity = 100`.
- Increasing one dimension gap does not lower distance.
- Character ties use `characterId` lexical ascending, independent of input order.
- Missing and zero-weight dimensions do not contribute.
- Every numeric field in successful `ScoreResult` and `SimulationResult` objects is recursively finite.

## Gate 2-F1 correctness coverage

- Answering an unrelated optional question leaves existing dimension coverage unchanged.
- Skipping an optional measuring question leaves that dimension at `coverage: 0` and `measured: false`.
- Constant `[10,10,10]` effects are degenerate and produce no measurement.
- A mixed degenerate + valid test includes only the valid dimension in `matchVector`.
- Finite `effect × questionWeight` overflow fails with locatable `UNSAFE_NUMERIC_RANGE`.
- Finite per-question values whose aggregate theoretical range overflows also fail closed.
- A finite RMS weight that could overflow a legal 0–100 contribution fails in direct ranking and simulator validation.
- A very large but mathematically safe RMS weight produces finite contributions and pair distances.

## Simulator coverage

- Same model/sample count/seed/strategy produces a deep-equal result.
- Each question's four option counts remain approximately uniform over 4,000 samples.
- Hit counts sum to `sampleCount`; hit rates sum to 1.
- Eight fixture characters produce 28 unique pair distances.
- Unreachable, low-hit, high-hit, and overlap diagnostics come from actual engine output.
- The deferred real-attempt diagnostic is explicitly marked not implemented.
- A separate observational test runs 10,000 samples without imposing a timing threshold.

Final independent engine receipt:

```text
ENGINE_TEST_FILES=6
ENGINE_TEST_COUNT=50
ENGINE_TEST_RESULT=50_PASS_0_FAIL
```

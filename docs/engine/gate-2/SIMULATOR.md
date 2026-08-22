# Gate 2 Model Simulator Core

The simulator is a pure package capability. It is not connected to the existing Studio Simulator UI.

## Input

```text
model
sampleCount: positive integer
seed: unsigned 32-bit integer
strategy: balanced-random
optional diagnostic thresholds
```

The implementation validates the complete model and simulator input once, then scores generated valid attempts through the same normalization and Weighted RMS matching core used by `scoreAttempt`.

## Seeded sampling

`balanced-random` uses a small local 32-bit seeded PRNG. It never calls `Math.random()`. Questions and options are processed in stable ID order, so the same model, sample count, seed, and strategy produce a deep-equal result.

Each question's options receive uniform PRNG probability. `optionSelectionCounts` exposes the realized counts so approximate balance is directly auditable rather than assumed.

Gate 2 intentionally does not implement a user probability model or unrestricted enumeration. `balanced-random` is the only V1 strategy.

## Output

- `sampleCount`, `seed`, `strategy`, `testVersion`, and `modelVersion`
- `characterHitCounts` and `characterHitRates`
- stable lexical `distribution`
- `optionSelectionCounts`
- `unreachableCharacters`
- `characterPairDistances`, including distance and similarity
- sorted diagnostics

Character pair distance uses the same measured positive-weight dimension space and Weighted RMS formula as matching. Every unique character pair appears once in lexical order.

## Diagnostics

Default thresholds are configurable per simulation:

| Diagnostic              |    Default | Rule                                 |
| ----------------------- | ---------: | ------------------------------------ |
| `UNREACHABLE_CHARACTER` |     0 hits | Character has no TOP 1 result        |
| `LOW_HIT_RATE`          |         1% | Non-zero hit rate is below threshold |
| `HIGH_HIT_RATE`         |        50% | Hit rate is above threshold          |
| `CHARACTER_OVERLAP`     | distance 8 | Pair distance is below threshold     |

`LOW_QUESTION_CONTRIBUTION` is returned only as:

```text
NOT_IMPLEMENTED_UNTIL_REAL_ATTEMPT_DATA
```

It is not inferred from synthetic answers because that would pretend to know real response behavior.

## Performance observation

On the local Gate 2 review machine, the 10-question, 8-character fixture completed 10,000 seeded samples in:

```text
SIMULATION_10K_DURATION_MS=592.25
```

This is one local observation from 2026-08-22, not a performance gate or portable benchmark. No concurrency, native code, caching layer, or performance dependency was introduced.

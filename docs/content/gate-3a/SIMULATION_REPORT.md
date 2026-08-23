# Gate 3A-F1 Simulation Report

Review state: `READY_FOR_GATE_3A_F1_CONTENT_MODEL_REVIEW`

## Fixed run contract

```text
MODEL_VERSION=three-kingdoms-model-v1-candidate
TEST_VERSION=three-kingdoms-test-v1-candidate
ENGINE_ALGORITHM=WEIGHTED_RMS_DISTANCE_V1
STRATEGY=balanced-random
SAMPLE_COUNT=50000
SEED=20260822
REPEATED_RUNS_DEEP_EQUAL=YES
NON_FINITE_PUBLIC_OUTPUT=NONE
UNREACHABLE_CHARACTER_COUNT=0
MAX_BALANCED_RANDOM_TOP1_RATE=20.450%
```

This is a seeded synthetic observation with uniform option probability. It verifies model reachability and geometry; it does not predict real user answer rates. The same simulation was executed twice and returned deeply equal reports.

## Distribution before F1

| Character ID  | Display name |  Count |     Rate |
| ------------- | ------------ | -----: | -------: |
| `cao-cao`     | 曹操         |  2,927 |   5.854% |
| `guan-yu`     | 关羽         |    964 |   1.928% |
| `guo-jia`     | 郭嘉         |  8,333 |  16.666% |
| `liu-bei`     | 刘备         |  2,340 |   4.680% |
| `lv-bu`       | 吕布         |  3,202 |   6.404% |
| `sima-yi`     | 司马懿       |  2,706 |   5.412% |
| `sun-quan`    | 孙权         | 19,466 |  38.932% |
| `xun-yu`      | 荀彧         |  1,003 |   2.006% |
| `zhang-fei`   | 张飞         |  2,833 |   5.666% |
| `zhao-yun`    | 赵云         |  2,877 |   5.754% |
| `zhou-yu`     | 周瑜         |  2,258 |   4.516% |
| `zhuge-liang` | 诸葛亮       |  1,091 |   2.182% |
| **Total**     |              | 50,000 | 100.000% |

Sun Quan was the maximum at 38.932%, 8.932 percentage points above the F1 content-QA ceiling. Guo Jia was second at 16.666%; their combined share was 55.598%.

## Distribution after F1

| Character ID  | Display name |  Count |     Rate |
| ------------- | ------------ | -----: | -------: |
| `cao-cao`     | 曹操         |  4,097 |   8.194% |
| `guan-yu`     | 关羽         |  1,034 |   2.068% |
| `guo-jia`     | 郭嘉         | 10,225 |  20.450% |
| `liu-bei`     | 刘备         |  2,946 |   5.892% |
| `lv-bu`       | 吕布         |  3,201 |   6.402% |
| `sima-yi`     | 司马懿       |  3,807 |   7.614% |
| `sun-quan`    | 孙权         |  9,496 |  18.992% |
| `xun-yu`      | 荀彧         |  1,162 |   2.324% |
| `zhang-fei`   | 张飞         |  2,714 |   5.428% |
| `zhao-yun`    | 赵云         |  4,038 |   8.076% |
| `zhou-yu`     | 周瑜         |  5,481 |  10.962% |
| `zhuge-liang` | 诸葛亮       |  1,799 |   3.598% |
| **Total**     |              | 50,000 | 100.000% |

All twelve characters receive at least one TOP 1 hit. Guan Yu is now the minimum at 2.068%, above the default 1% low-hit boundary. Guo Jia is the maximum at 20.450%, which leaves 9.550 percentage points of headroom under the F1 ceiling; Sun Quan is second at 18.992%.

## Before / after concentration

| Observation                   |  Before |   After |     Change |
| ----------------------------- | ------: | ------: | ---------: |
| Sun Quan                      | 38.932% | 18.992% | -19.940 pp |
| Guo Jia                       | 16.666% | 20.450% |  +3.784 pp |
| Largest single-character rate | 38.932% | 20.450% | -18.482 pp |
| Two largest combined          | 55.598% | 39.442% | -16.156 pp |
| Lowest non-zero rate          |  1.928% |  2.068% |  +0.140 pp |

The model was not flattened into twelve equal shares. The correction moved only the overly broad Sun Quan vector to a narrower, semantically justified steward position and repaired Q06's unsupported axis. No rate target was encoded in the Engine, no diagnostic threshold changed, and the achieved maximum is comfortably—not marginally—below 30%.

## Engine diagnostics

The locked Gate 2 default thresholds are retained without content-specific relaxation:

| Diagnostic              | Default rule                  | F1 observation |
| ----------------------- | ----------------------------- | -------------- |
| `UNREACHABLE_CHARACTER` | TOP 1 count equals zero       | None           |
| `LOW_HIT_RATE`          | Non-zero rate below 1%        | None           |
| `HIGH_HIT_RATE`         | Rate above 50%                | None           |
| `CHARACTER_OVERLAP`     | Weighted RMS distance below 8 | None           |

`LOW_QUESTION_CONTRIBUTION` remains `NOT_IMPLEMENTED_UNTIL_REAL_ATTEMPT_DATA` and is not inferred from this synthetic run.

## Closest character pairs after F1

| Character pair | Distance | Similarity |
| -------------- | -------: | ---------: |
| 关羽 / 赵云    |   8.9007 |    91.0993 |
| 荀彧 / 诸葛亮  |   9.0703 |    90.9297 |
| 刘备 / 孙权    |  14.1375 |    85.8625 |
| 孙权 / 赵云    |  14.1645 |    85.8355 |
| 刘备 / 赵云    |  14.8838 |    85.1162 |
| 孙权 / 荀彧    |  15.0803 |    84.9197 |

The third required review pair, Sun Quan / Zhou Yu, is no longer in the six closest pairs after calibration:

| Required review pair | Before distance | After distance | After similarity |
| -------------------- | --------------: | -------------: | ---------------: |
| 孙权 / 周瑜          |         10.3651 |        15.6981 |          84.3019 |

No pair crosses the locked overlap threshold of 8. Guan Yu / Zhao Yun and Xun Yu / Zhuge Liang remain deliberately close enough to require answer-evidence review. Their canonical answer-pattern distinctions, together with Sun Quan / Zhou Yu, are documented in `GOLDEN_PROFILES.md`.

## Calibration decision

The original Sun Quan vector sat near the normalized random center on most axes, so many mixed answer sets found it closer than a more distinctive archetype. F1 changed Sun Quan from a broad generalist to a stable, structured, lower-risk, relationship-aware steward; replaced Q06 utility effects with uncertainty-risk effects; and repaired only Q07-A's visible tactical premise. Question weights, dimension weights, all other character vectors, Engine formula, Engine thresholds, and seeded simulation behavior remain unchanged.

The F1 content-QA goals are met: deterministic finite output, all twelve characters reachable, maximum synthetic TOP 1 rate at or below 30%, and no new low-hit, high-hit, or overlap diagnostic. Human content/model review remains required because uniform synthetic choices are geometry evidence rather than production behavior.

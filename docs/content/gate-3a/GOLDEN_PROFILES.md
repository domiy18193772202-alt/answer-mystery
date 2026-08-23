# Gate 3A-F1 Golden Profiles

Review state: `READY_FOR_GATE_3A_F1_CONTENT_MODEL_REVIEW`

These twelve profiles provide one human-readable signature for every formal character. Each intent was written as a behavior description before its answers were selected. The test then requires twelve valid answers, a finite normalized ten-dimensional vector, a deterministic TOP 3, and the intended character at TOP 1. These are content-model direction checks, not claims of objective historical personality.

The local scale is `strategyVsForce`: 0 = 武勇, 100 = 谋略; `benevolenceVsUtility`: 0 = 仁义, 100 = 功利.

## Signature result summary

| Intended character | Signature label      |           TOP 1 |           TOP 2 |           TOP 3 | TOP1–TOP2 margin |
| ------------------ | -------------------- | --------------: | --------------: | --------------: | ---------------: |
| 诸葛亮             | 全局筹策者           | 诸葛亮 85.5233% |   荀彧 83.0386% | 司马懿 81.9092% |        2.4847 pp |
| 曹操               | 务实进取的统帅       |   曹操 82.9298% |   郭嘉 80.1359% | 司马懿 73.1683% |        2.7939 pp |
| 刘备               | 以人心聚势的领导者   |   刘备 82.3198% |   赵云 78.8625% |   孙权 77.6953% |        3.4573 pp |
| 孙权               | 稳住基盘的协调者     |   孙权 86.3499% |   刘备 84.1289% |   荀彧 79.5748% |        2.2210 pp |
| 周瑜               | 锐意而有章法的主将   |   周瑜 84.3638% |   郭嘉 80.2210% |   曹操 75.2721% |        4.1429 pp |
| 郭嘉               | 从变局找破口的谋士   |   郭嘉 76.8853% |   曹操 67.7969% |   周瑜 65.3289% |        9.0884 pp |
| 司马懿             | 隐忍的长线控制者     | 司马懿 79.9255% | 诸葛亮 71.2905% |   荀彧 69.8079% |        8.6350 pp |
| 赵云               | 克制可靠的行动者     |   赵云 90.3383% |   关羽 89.1012% |   孙权 85.9641% |        1.2370 pp |
| 关羽               | 把信义放在行动之前   |   关羽 77.7179% |   赵云 70.8132% |   孙权 69.3248% |        6.9047 pp |
| 张飞               | 重情而直接的破阵者   |   张飞 82.5182% |   吕布 68.1976% |   刘备 65.1995% |       14.3206 pp |
| 吕布               | 押上锋芒的强攻者     |   吕布 78.1286% |   张飞 69.5445% |   曹操 59.8556% |        8.5841 pp |
| 荀彧               | 守住制度与根基的谋臣 |   荀彧 85.8240% | 诸葛亮 84.5821% |   赵云 79.9701% |        1.2419 pp |

`SIGNATURE_PROFILE_TOP1=12/12`. Every listed margin is calculated from the unrounded similarities. The two margins below two percentage points are explained below rather than hidden or widened through arbitrary vector movement.

## Normalized ten-dimensional vectors

| Intended character | Social | Explore | Warmth | Structure |   Risk | Dominance | Principle | Stress | Strategy | Utility |
| ------------------ | -----: | ------: | -----: | --------: | -----: | --------: | --------: | -----: | -------: | ------: |
| 诸葛亮             |  34.11 |   68.24 |  55.18 |     87.72 |  37.27 |     42.05 |     66.86 |  55.47 |    96.30 |   61.29 |
| 曹操               |  52.03 |   92.15 |  19.86 |     57.08 |  70.75 |     69.19 |     14.29 |  54.08 |    85.05 |   98.41 |
| 刘备               |  94.60 |   57.98 | 100.00 |     73.06 |  48.48 |     29.13 |     87.41 |  91.05 |    52.75 |    0.00 |
| 孙权               | 100.00 |   47.01 |  83.83 |     77.67 |  30.84 |     46.10 |     62.17 |  81.51 |    65.57 |   21.44 |
| 周瑜               |  64.63 |   90.72 |  48.15 |     63.22 |  66.37 |     70.57 |     69.73 |  23.46 |    82.25 |   43.11 |
| 郭嘉               |  14.40 |   85.99 |  32.69 |     40.33 |  80.62 |     27.75 |     30.53 |  28.03 |    85.05 |   78.79 |
| 司马懿             |  34.11 |   41.57 |  41.65 |     89.67 |   3.79 |     27.83 |     20.55 |  81.31 |    83.16 |   77.95 |
| 赵云               |  55.72 |   37.73 |  60.98 |     81.09 |  47.73 |     45.41 |     94.26 |  77.34 |    51.85 |   22.95 |
| 关羽               |  80.20 |    0.00 |  20.04 |     70.13 |  47.78 |     83.33 |    100.00 |  63.62 |    16.11 |   16.89 |
| 张飞               |  92.80 |   77.43 |  58.70 |      6.98 | 100.00 |     57.42 |     86.17 |  35.79 |     0.00 |    9.77 |
| 吕布               |  43.02 |  100.00 |   0.00 |     16.89 | 100.00 |     95.49 |     62.30 |  30.62 |     0.00 |   61.14 |
| 荀彧               |  27.00 |   74.40 |  55.18 |     91.21 |  40.66 |     25.69 |     88.52 |  68.19 |    69.35 |   39.62 |

All public values are finite. The test evaluates the full-precision vectors; this table rounds only for readability.

## Intent-first answer signatures

### 1. 诸葛亮｜全局筹策者

Intent: 先补信息、再排全局，以高谋略和稳定执行化解风险，同时保留必要的进取。

```text
tk-v1-q01-a, tk-v1-q02-d, tk-v1-q03-c, tk-v1-q04-a
tk-v1-q05-b, tk-v1-q06-a, tk-v1-q07-b, tk-v1-q08-b
tk-v1-q09-c, tk-v1-q10-d, tk-v1-q11-a, tk-v1-q12-c
```

The signature combines alternative planning, bounded trials, strategic withdrawal, multi-route verification, and supply/ambush modeling.

### 2. 曹操｜务实进取的统帅

Intent: 主动抓窗口、集中决定权，以组织执行和现实结果换取先手。

```text
tk-v1-q01-b, tk-v1-q02-b, tk-v1-q03-b, tk-v1-q04-c
tk-v1-q05-b, tk-v1-q06-b, tk-v1-q07-b, tk-v1-q08-d
tk-v1-q09-b, tk-v1-q10-c, tk-v1-q11-c, tk-v1-q12-b
```

The signature accepts opportunity risk, makes explicit exchanges, centralizes wartime authority, and changes deployment quickly after failure.

### 3. 刘备｜以人心聚势的领导者

Intent: 用信任、承诺和共同承担聚拢人心，在原则与可执行秩序之间前进。

```text
tk-v1-q01-d, tk-v1-q02-a, tk-v1-q03-a, tk-v1-q04-d
tk-v1-q05-a, tk-v1-q06-c, tk-v1-q07-c, tk-v1-q08-b
tk-v1-q09-a, tk-v1-q10-a, tk-v1-q11-b, tk-v1-q12-a
```

The signature repeatedly chooses shared burden, relationship-led coalition, consultation, and fulfillment of an explicit promise.

### 4. 孙权｜稳住基盘的协调者

Intent: 重视秩序、承诺与团队稳定，用可控试探而非孤注一掷扩大空间。

```text
tk-v1-q01-d, tk-v1-q02-a, tk-v1-q03-a, tk-v1-q04-d
tk-v1-q05-d, tk-v1-q06-a, tk-v1-q07-d, tk-v1-q08-b
tk-v1-q09-c, tk-v1-q10-b, tk-v1-q11-b, tk-v1-q12-d
```

The signature protects the base, coordinates factions through shared work, trials unknown talent within bounds, and preserves future capacity while making authority explicit.

### 5. 周瑜｜锐意而有章法的主将

Intent: 在清晰部署上主动抓住战机，以谋略、主导和进取共同推动局面。

```text
tk-v1-q01-b, tk-v1-q02-a, tk-v1-q03-c, tk-v1-q04-b
tk-v1-q05-b, tk-v1-q06-b, tk-v1-q07-b, tk-v1-q08-b
tk-v1-q09-c, tk-v1-q10-d, tk-v1-q11-c, tk-v1-q12-a
```

The signature pairs tactical initiative and key appointments with clear command, strategic feints, multiple intelligence routes, and rapid redeployment.

### 6. 郭嘉｜从变局找破口的谋士

Intent: 容忍不完整信息，以探索、奇策和灵活取舍寻找成本更低的突破口。

```text
tk-v1-q01-b, tk-v1-q02-d, tk-v1-q03-c, tk-v1-q04-c
tk-v1-q05-c, tk-v1-q06-b, tk-v1-q07-b, tk-v1-q08-d
tk-v1-q09-d, tk-v1-q10-d, tk-v1-q11-d, tk-v1-q12-b
```

The signature repeatedly tests hidden motives and reactions, uses unconventional signals, and accepts uncertainty to capture a narrow opportunity.

### 7. 司马懿｜隐忍的长线控制者

Intent: 降低外部声量，耐心校验信息与退路，在控制点成熟后再行动。

```text
tk-v1-q01-a, tk-v1-q02-d, tk-v1-q03-b, tk-v1-q04-c
tk-v1-q05-b, tk-v1-q06-c, tk-v1-q07-d, tk-v1-q08-a
tk-v1-q09-c, tk-v1-q10-c, tk-v1-q11-a, tk-v1-q12-c
```

The signature favors verification, fallback positions, bounded authority, delayed commitments, and private factual review under pressure.

### 8. 赵云｜克制可靠的行动者

Intent: 在保护与承诺明确时进入险局，以亲自担当、纪律和复核守住队伍。

```text
tk-v1-q01-b, tk-v1-q02-d, tk-v1-q03-a, tk-v1-q04-d
tk-v1-q05-b, tk-v1-q06-a, tk-v1-q07-c, tk-v1-q08-a
tk-v1-q09-c, tk-v1-q10-a, tk-v1-q11-a, tk-v1-q12-d
```

The signature accepts frontline responsibility only around a clear duty, while using controlled trials, explicit authority, disciplined verification, and factual review.

### 9. 关羽｜把信义放在行动之前

Intent: 在名分与承诺清晰时正面承担，以坚定立场和直接行动守住标准。

```text
tk-v1-q01-c, tk-v1-q02-c, tk-v1-q03-a, tk-v1-q04-b
tk-v1-q05-b, tk-v1-q06-d, tk-v1-q07-c, tk-v1-q08-a
tk-v1-q09-c, tk-v1-q10-a, tk-v1-q11-b, tk-v1-q12-d
```

The signature is more force-forward and declarative: it attacks early, refuses an unverified appointment, publicly stops a bad order, keeps the position and promise, and visibly assumes responsibility.

### 10. 张飞｜重情而直接的破阵者

Intent: 遇到威胁先用声势和行动夺回主动，也愿为认定的人直接承担风险。

```text
tk-v1-q01-c, tk-v1-q02-a, tk-v1-q03-d, tk-v1-q04-b
tk-v1-q05-d, tk-v1-q06-b, tk-v1-q07-a, tk-v1-q08-c
tk-v1-q09-c, tk-v1-q10-a, tk-v1-q11-b, tk-v1-q12-b
```

The signature prefers immediate personal action, visible loyalty, concentrated breakout, and speed over procedural structure.

### 11. 吕布｜押上锋芒的强攻者

Intent: 遇到险局先夺势，以个人能力、强控制和高风险正面突破打开局面。

```text
tk-v1-q01-c, tk-v1-q02-c, tk-v1-q03-b, tk-v1-q04-b
tk-v1-q05-c, tk-v1-q06-b, tk-v1-q07-a, tk-v1-q08-c
tk-v1-q09-b, tk-v1-q10-a, tk-v1-q11-c, tk-v1-q12-b
```

The signature concentrates authority and force, accepts maximum opportunity risk, and treats personal initiative as the primary route through uncertainty.

### 12. 荀彧｜守住制度与根基的谋臣

Intent: 以原则、秩序和长期根基约束机会，在低风险路径中温和而坚定地进谏。

```text
tk-v1-q01-a, tk-v1-q02-d, tk-v1-q03-a, tk-v1-q04-a
tk-v1-q05-b, tk-v1-q06-c, tk-v1-q07-c, tk-v1-q08-b
tk-v1-q09-c, tk-v1-q10-b, tk-v1-q11-d, tk-v1-q12-a
```

The signature favors explicit rationing and authority limits, cross-validation, alternative proposals, transparent partial aid, and long-term information networks.

## Required close-pair differentiation

### Guan Yu / Zhao Yun

- More Guan Yu: Q01-C takes direct main-force action; Q04-B publicly stops the wrong order; Q06-D refuses the unverified appointment; Q11-B visibly assumes responsibility. Alongside Q07-C and Q10-A, this is principle expressed through higher dominance and more direct force.
- More Zhao Yun: Q01-B uses a bounded probe; Q04-D persuades through a trusted coalition; Q06-A trials talent in a controlled task; Q08-A and Q11-A verify and review facts. Q07-C and Q10-A preserve the shared duty core, but the surrounding pattern is more disciplined, less dominant, and more protective.

### Xun Yu / Zhuge Liang

- More Xun Yu: Q03-A applies a public rationing rule; Q06-C cross-validates advice; Q07-C preserves the stated commitment; Q09-C publishes authority limits; Q10-B gives transparent partial aid. The pattern is institution- and principle-led.
- More Zhuge Liang: Q03-C creates an alternate resource channel; Q07-B changes the enemy's deployment through a feint; Q08-B verifies several routes in parallel; Q10-D finds a substitute force; Q12-C models supply and ambush points. The pattern is more exploratory and condition-changing.

### Sun Quan / Zhou Yu

- More Sun Quan: Q01-D protects the civilian/base layer; Q04-D and Q05-D coordinate people; Q06-A bounds experimentation; Q07-D preserves future force; Q10-B and Q11-B keep relationships and organization intact. The pattern is stable, lower-risk stewardship.
- More Zhou Yu: Q01-B probes for an opening; Q04-B decisively stops the order; Q06-B makes a key appointment; Q07-B engineers a tactical withdrawal; Q11-C redeploys immediately. The pattern is more exploratory, risk-tolerant, dominant, and tactically initiative-led.

## Margins below two percentage points

### Zhao Yun over Guan Yu — 1.2370 pp

The narrow margin is expected from the pair's shared principle, promise, and frontline-duty core; their model distance is 8.9007, above the locked overlap threshold. The result is not an arbitrary lexical flip: Zhao Yun's full-precision similarity is 90.3383% versus Guan Yu's 89.1012%, repeats deterministically, and is supported by controlled-probe, coalition, bounded-trial, verification, and factual-review answers. The corresponding Guan Yu signature moves strongly toward direct force and public dominance and leads Zhao Yun by 6.9047 points.

### Xun Yu over Zhuge Liang — 1.2419 pp

The narrow margin reflects two orderly strategic advisers whose model distance is 9.0703, also above the locked overlap threshold. Xun Yu's full-precision similarity is 85.8240% versus Zhuge Liang's 84.5821%, with deterministic repetition. Explicit rationing, cross-validation, commitment keeping, authority limits, and transparent partial aid make the profile institution-first; the Zhuge Liang signature instead uses alternate channels, feints, parallel intelligence, substitute forces, and modeled contingencies and leads Xun Yu by 2.4847 points.

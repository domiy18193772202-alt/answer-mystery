# 三国秘境 V1 Candidate Model

Review state: `READY_FOR_GATE_3A_F1_CONTENT_MODEL_REVIEW`

This is an entertainment-oriented character model for Answer Mystery. The values describe distinctions needed by this test; they are not objective historical or psychological scores.

## Version contract

```text
worldId=three-kingdoms
testId=three-kingdoms-who-are-you
testVersion=three-kingdoms-test-v1-candidate
modelVersion=three-kingdoms-model-v1-candidate
resultTemplateVersion=three-kingdoms-basic-result-v1-candidate
```

The five fields are independent. A score is replayable only when the test and model versions are both retained; result copy is independently versioned so copy revision does not silently change scoring.

## Dimension contract

### Global dimensions

| Dimension        | Low direction      | High direction           |
| ---------------- | ------------------ | ------------------------ |
| `socialEnergy`   | 内敛、低外部动员   | 外放、主动联结与动员     |
| `exploration`    | 偏好已知路径       | 主动试探未知与新机会     |
| `decisionWarmth` | 更非个人化地取舍   | 更重视关系感受与共同承担 |
| `structure`      | 灵活、依现场调整   | 计划、秩序与可复用规则   |
| `risk`           | 降低波动、保留退路 | 接受高波动以争取先手     |
| `dominance`      | 协商或间接影响     | 明确指挥并集中决定权     |
| `principle`      | 随语境务实调整     | 维持承诺与一致标准       |
| `stress`         | 压力下更易急变节奏 | 压力下仍能保持稳定执行   |

### Three Kingdoms local dimensions

| Dimension              | 0                | 100                  | Scope              |
| ---------------------- | ---------------- | -------------------- | ------------------ |
| `strategyVsForce`      | 武勇、正面行动   | 谋略、间接改变条件   | 仅用于本次三国匹配 |
| `benevolenceVsUtility` | 仁义、关系与承诺 | 功利、结果与资源效用 | 仅用于本次三国匹配 |

Local dimensions do not enter a long-term personality profile in Gate 3A.

## Match dimension weights

| Dimension              | Weight | Reason                                             |
| ---------------------- | -----: | -------------------------------------------------- |
| `socialEnergy`         |   0.95 | 稍降外放表达的影响，避免把健谈直接等同领导力。     |
| `exploration`          |   1.00 | 保持通用探索维度标准权重。                         |
| `decisionWarmth`       |   1.00 | 保持关系取舍维度标准权重。                         |
| `structure`            |   1.05 | 乱世资源与军令场景中，组织方式略有区分价值。       |
| `risk`                 |   1.05 | 多个核心情境包含真实的风险—退路取舍。              |
| `dominance`            |   1.05 | 角色池对主导方式有明确差异，但不让它压倒其他维度。 |
| `principle`            |   1.00 | 保持承诺与现实之间的标准权重。                     |
| `stress`               |   1.00 | 保持压力稳定性的标准权重。                         |
| `strategyVsForce`      |   1.15 | 是三国世界最有辨识度的局部轴，采用克制的小幅强调。 |
| `benevolenceVsUtility` |   1.10 | 用于区分相近的领导与谋士角色，仍低于强制性权重。   |

All weights remain in the ordinary business range. No extreme weight is used to manufacture a character result.

## Question weights

| Question                             | Weight | Model reason                                       |
| ------------------------------------ | -----: | -------------------------------------------------- |
| `tk-v1-q01-border-fire`              |   1.15 | 突发敌情同时暴露风险、秩序、抗压与谋勇路径。       |
| `tk-v1-q02-alliance-table`           |   1.00 | 联盟谈判采用标准权重。                             |
| `tk-v1-q03-empty-granary`            |   1.10 | 稀缺资源迫使原则与效用发生真实取舍。               |
| `tk-v1-q04-wrong-order`              |   1.10 | 面对错误上令能区分主导、原则、温度和谋略。         |
| `tk-v1-q05-generals-at-odds`         |   1.00 | 内部冲突采用标准权重。                             |
| `tk-v1-q06-unfamiliar-talent`        |   0.95 | 单次用人判断略降权，避免陌生人信任偏好被放大。     |
| `tk-v1-q07-besieged-pass`            |   1.20 | 守诺、保存实力与破围方式是本测试最核心的复合取舍。 |
| `tk-v1-q08-conflicting-intelligence` |   1.10 | 不完整信息下的判断方式具有稳定区分力。             |
| `tk-v1-q09-temporary-seal`           |   1.05 | 权力边界略作强调，但不等同一般领导力。             |
| `tk-v1-q10-promised-reinforcements`  |   1.10 | 承诺与现实冲突对原则、风险和效用均有区分力。       |
| `tk-v1-q11-after-defeat`             |   1.15 | 失败后的第一反应直接观察抗压、动员与调整方式。     |
| `tk-v1-q12-unknown-valley`           |   1.00 | 新机会场景采用标准权重。                           |

The maximum question weight is 1.20. Effects have absolute values from 4 to 20, within the requested restrained range.

## True measurement coverage

Measurement uses the locked Gate 2 definition: `questionWeight > 0` and the option-effect maximum is greater than its minimum, with omitted effects treated as 0.

| Dimension              | Measuring questions |
| ---------------------- | ------------------: |
| `socialEnergy`         |                   4 |
| `exploration`          |                   4 |
| `decisionWarmth`       |                   4 |
| `structure`            |                   6 |
| `risk`                 |                   6 |
| `dominance`            |                   6 |
| `principle`            |                   5 |
| `stress`               |                   4 |
| `strategyVsForce`      |                   5 |
| `benevolenceVsUtility` |                   4 |

Every global and local dimension exceeds the minimum of three non-degenerate measuring questions.

## Character vectors

| Character | Social | Explore | Warmth | Structure | Risk | Dominance | Principle | Stress | Strategy | Utility |
| --------- | -----: | ------: | -----: | --------: | ---: | --------: | --------: | -----: | -------: | ------: |
| 诸葛亮    |     38 |      70 |     58 |        82 |   32 |        59 |        78 |     84 |       92 |      34 |
| 曹操      |     70 |      78 |     38 |        73 |   68 |        88 |        42 |     76 |       75 |      86 |
| 刘备      |     78 |      57 |     88 |        61 |   48 |        70 |        86 |     68 |       58 |      18 |
| 孙权      |     72 |      52 |     68 |        82 |   38 |        66 |        70 |     86 |       60 |      38 |
| 周瑜      |     72 |      74 |     55 |        76 |   64 |        79 |        69 |     67 |       82 |      45 |
| 郭嘉      |     55 |      88 |     48 |        58 |   72 |        52 |        50 |     73 |       94 |      65 |
| 司马懿    |     34 |      64 |     34 |        86 |   27 |        70 |        52 |     92 |       90 |      80 |
| 赵云      |     48 |      55 |     70 |        74 |   58 |        57 |        88 |     86 |       42 |      23 |
| 关羽      |     53 |      40 |     65 |        78 |   56 |        72 |        95 |     74 |       35 |      17 |
| 张飞      |     86 |      54 |     62 |        30 |   88 |        90 |        72 |     38 |       12 |      28 |
| 吕布      |     66 |      67 |     42 |        25 |   94 |        91 |        27 |     35 |        8 |      72 |
| 荀彧      |     50 |      60 |     67 |        88 |   24 |        47 |        91 |     79 |       84 |      31 |

All 12 complete vectors are unique. They are calibrated as recognizable entertainment archetypes rather than twelve equal-distance mathematical points.

## Gate 3A-F1 calibration

### Original center-space issue

The original Sun Quan vector was comparatively central across most of the ten axes (`64, 61, 60, 75, 49, 68, 64, 80, 66, 47`). Uniformly sampled answers tend to normalize toward the middle of each measured range, so that broad central vector absorbed 38.932% of the fixed 50,000-answer simulation. Guo Jia received 16.666%; together they held 55.598% of synthetic TOP 1 results. This was stable in the supplied one-million-sample sanity check and was therefore model geometry, not sample noise.

### Exact model changes

Only the Three Kingdoms content model changed:

1. Sun Quan moved from a broad generalist center to a more specific stable steward: Social `64 → 72`, Explore `61 → 52`, Warmth `60 → 68`, Structure `75 → 82`, Risk `49 → 38`, Dominance `68 → 66`, Principle `64 → 70`, Stress `80 → 86`, Strategy `66 → 60`, and Utility `47 → 38`.
2. Q06 replaced the semantically unsupported `benevolenceVsUtility` effects with `risk` effects. Its visible wording, question weight, and four-option structure did not change.
3. Q07-A visible copy changed from attacking the enemy's strongest point to attacking a flank before it closes. Its high-risk, concentrated-force, direct-breakout effects did not change.

Dimension weights, question weights, all other character vectors, and the locked Engine formula are unchanged. The Sun Quan shift is semantic rather than rate-equalizing: sustainable organization, pressure stability, controlled risk, and relationship-aware coordination now describe a narrower steward archetype. The resulting maximum rate is 20.450%, leaving 9.550 percentage points of headroom under the F1 ceiling rather than targeting a value just below 30%.

### Q06 effect rationale

| Option             | Exploration | Structure | Dominance | Risk | Semantic basis                                                          |
| ------------------ | ----------: | --------: | --------: | ---: | ----------------------------------------------------------------------- |
| A controlled task  |         +14 |       +16 |        +4 |   -6 | Tries new talent inside a bounded, observable trial.                    |
| B key appointment  |         +20 |        -4 |        +8 |  +18 | Accepts maximum uncertainty exposure to seize an immediate opening.     |
| C cross-validation |          +8 |       +12 |        -4 |  -10 | Keeps access to the idea while distributing verification and control.   |
| D refusal          |         -16 |       +14 |       +10 |  -18 | Chooses a known pool and a firm control boundary over uncertain upside. |

Each Q06 option still affects exactly four dimensions. No Q06 answer now makes a claim about benevolence or utility. Across all questions, `risk` measurement rises from five to six questions and `benevolenceVsUtility` falls from five to four; both remain above the required minimum of three.

### Calibration outcome

With the same `balanced-random` strategy, 50,000 samples, and seed `20260822`, Sun Quan moves from 38.932% to 18.992%; Guo Jia becomes the maximum at 20.450%; their combined share moves from 55.598% to 39.442%. All twelve characters remain reachable, the minimum rate is 2.068%, and unreachable, low-hit, high-hit, and overlap diagnostics remain empty. The full before/after table is recorded in `SIMULATION_REPORT.md`.

Twelve intent-first signature profiles now cover all twelve characters, each with finite ten-dimensional output, deterministic TOP 3, and its intended character at TOP 1. Two intentionally transparent close boundaries remain below a two-point signature margin—Zhao Yun over Guan Yu at 1.2370 points, and Xun Yu over Zhuge Liang at 1.2419 points. Their answer-level distinctions and the three required close-pair reviews are documented in `GOLDEN_PROFILES.md`; neither result depends on lexical tie-breaking.

## Model rationales

### 诸葛亮

- Structure 较高：先拆局、排步骤，再让行动进入可控节奏。
- Risk 较低：用信息、预案与时机降低不必要的正面风险。
- Dominance 中等偏高：通过方案而不是声势推动全局。
- Strategy vs Force 显著偏谋略：改变条件、制造选择，不只依靠正面力量。
- Benevolence vs Utility 偏仁义：会权衡现实，但不把关系与承诺只看成筹码。

### 曹操

- Structure 较高：把复杂局势迅速变成可执行的组织与次序。
- Risk 较高：愿意为先手和机会承担经过判断的风险。
- Dominance 很高：统一方向、集中资源并承担最终决断。
- Strategy vs Force 偏谋略：重视布局、用人和时机。
- Benevolence vs Utility 明显偏功利：结果与局势效用常优先于情面。

### 刘备

- Structure 中等偏高：需要秩序，也为人和局势留下转圜空间。
- Risk 中等：不回避关键险局，也不把冒险本身当成价值。
- Dominance 较高：通过共情和关系承诺聚拢方向。
- Strategy vs Force 略偏谋略：会借势与用人，也保留亲自承担。
- Benevolence vs Utility 明显偏仁义：看重人心、承诺和共同承担。

### 孙权

- Structure 很高：维护可持续的组织节奏与稳定基盘，不只追逐一时锋芒。
- Risk 较低：用可控试探寻找机会，同时为基盘和退路保留余地。
- Dominance 较高：能够定方向，也愿意吸收多方力量。
- Strategy vs Force 略偏谋略：通过平衡、配置和长期位置建立优势。
- Benevolence vs Utility 略偏仁义：重视关系与承诺，同时以能否守住整体为边界。

### 周瑜

- Structure 较高：行动进取，但建立在清晰部署之上。
- Risk 较高：判断成熟后愿意把握决定性窗口。
- Dominance 较高：鲜明领军，把复杂意图变成一致行动。
- Strategy vs Force 明显偏谋略：重视战场设计、节奏和对手预期。
- Benevolence vs Utility 略偏仁义：看重关系与名分，也保留现实调度能力。

### 郭嘉

- Structure 居中：保留必要框架，不让程序压住新判断。
- Risk 较高：信息不完整时也愿意押注最有解释力的趋势。
- Dominance 居中：影响力主要来自洞察和建议。
- Strategy vs Force 极偏谋略：从人心、时机和连锁反应寻找突破。
- Benevolence vs Utility 偏功利：更强调局势效果和取舍效率。

### 司马懿

- Structure 很高：偏好长线秩序、信息积累和可控窗口。
- Risk 较低：等待风险收益真正转向，而不被局势催促。
- Dominance 较高：不外放，但持续争取关键控制点。
- Strategy vs Force 显著偏谋略：善用等待、试探和后手。
- Benevolence vs Utility 明显偏功利：重视长期安全与现实结果。

### 赵云

- Structure 较高：临阵行动仍重视职责、路线和队伍完整。
- Risk 中等偏高：关键时刻敢进险地，但不是为了逞强。
- Dominance 中等：可以独当一面，不需要持续占据中心。
- Strategy vs Force 略偏武勇：愿意亲自解决危险，仍保留判断和节制。
- Benevolence vs Utility 明显偏仁义：保护、责任和承诺高于短期收益。

### 关羽

- Structure 较高：重视名分、秩序和一以贯之的标准。
- Risk 中等偏高：若承诺与原则在前，会承担直接风险。
- Dominance 较高：立场鲜明，愿意凭个人担当稳住局面。
- Strategy vs Force 偏武勇：信任正面承担与清晰行动。
- Benevolence vs Utility 强烈偏仁义：情义、信誉和自我要求高于便利取舍。

### 张飞

- Structure 较低：相信临阵反应和直接行动，不耐过多程序。
- Risk 很高：遇到威胁倾向迎上去，用行动夺回主动。
- Dominance 很高：表达直接、存在感强，迅速形成现场中心。
- Strategy vs Force 显著偏武勇：用气势、速度与正面压力解决问题。
- Benevolence vs Utility 偏仁义：情感立场鲜明，常为认定的人直接出手。

### 吕布

- Structure 很低：依靠个人能力和即时判断，不愿被长期框架束缚。
- Risk 极高：抓住眼前最强突破口，接受高波动后果。
- Dominance 很高：追求直接掌控和个人决定权。
- Strategy vs Force 极偏武勇：强调正面力量、速度和个人锋芒。
- Benevolence vs Utility 偏功利：关系与选择更容易随当前利益和局势变化。

### 荀彧

- Structure 很高：重视制度、后方与长期可持续秩序。
- Risk 较低：避免让短期机会破坏根基。
- Dominance 中等偏低：通过判断、进谏和组织影响局面。
- Strategy vs Force 明显偏谋略：重视全局配置、长期名分和间接影响。
- Benevolence vs Utility 偏仁义：现实能力服务于稳定原则和公共秩序。

## Engine boundary

The formal domain data contains no Engine import. `tests/gate-3a-three-kingdoms-helpers.ts` performs the minimal field mapping from visible option `effects` to Engine option `weights`. Validation, normalization, matching, tie-breaking, and seeded simulation remain the locked Gate 2 implementation.

# Gate 2 Personality Engine Specification

Status: `READY_FOR_GATE_2_F1_ENGINE_REVIEW` after the Gate 2-F1 quality gates complete. This package is an algorithm contract, not a production character model or an application integration.

## Runtime boundary

`packages/personality-engine` is TypeScript-only and has no runtime dependencies. Its core is made of pure, deterministic functions and does not use React, Next.js, browser APIs, network calls, a database, cloud SDKs, AI, current time, process environment, filesystem writes, or `Math.random()`.

The package does not modify or connect the frozen Client and Studio prototypes. The fixture is explicitly named `ENGINE_TEST_FIXTURE_NOT_FORMAL_CHARACTER_MODEL`; its values are test data, not historical or final character truth.

## Global dimensions V1

The algorithm keys are stable English IDs. Chinese labels are descriptive only.

| ID               | Label    | Low → High          |
| ---------------- | -------- | ------------------- |
| `socialEnergy`   | 社交动能 | 独处蓄能 → 人群蓄能 |
| `exploration`    | 探索倾向 | 熟悉稳定 → 新奇未知 |
| `decisionWarmth` | 决策温度 | 理性权衡 → 情感共鸣 |
| `structure`      | 行动秩序 | 即兴应变 → 规划控制 |
| `risk`           | 风险姿态 | 谨慎避险 → 冒险尝试 |
| `dominance`      | 主导倾向 | 配合支持 → 主动领导 |
| `principle`      | 原则弹性 | 灵活务实 → 坚守原则 |
| `stress`         | 压力节奏 | 高敏反应 → 稳定恢复 |

## Global/local separation

- Every character carries all eight versioned global values in the range 0–100.
- A test may declare lower-camel-case local dimension IDs. Every character in that test must carry those local values.
- An option weight can reference only one declared global or local dimension. It cannot reference a character.
- Local values may affect the current test's normalization, matching, evidence, and simulation.
- Local values are returned separately and never promoted into the long-term global eight-dimension signal.

## Public API

The stable entry point is `packages/personality-engine/src/index.ts`:

- `validateModel(model)` returns all locatable model issues without changing the input.
- `scoreAttempt(input)` validates versions and answers, normalizes the attempt, ranks characters, and returns the final character plus TOP N evidence.
- `rankCharacters(input)` ranks an already normalized global/local vector.
- `simulateModel(input)` runs a deterministic seeded model simulation and returns distribution and separation diagnostics.

The public types include `QuestionDefinition`, `OptionDefinition`, `OptionWeight`, `CharacterVector`, `AnswerInput`, `ScoreInput`, `DimensionScore`, `NormalizedVector`, `CharacterMatch`, `ScoreResult`, and their simulator contracts.

## Input contract

- `questionWeight` defaults to 1 and must be finite and non-negative.
- A test-level dimension weight defaults to 1, must be finite and non-negative, and may be 0 to exclude a dimension from matching. Its maximum accepted value is the mathematically derived `Number.MAX_VALUE / 100²`, ensuring that every possible 0–100 squared-difference contribution remains finite.
- Option effects must be finite and may be negative, zero, or positive.
- Character dimension values must be finite and in 0–100.
- Questions, options, characters, and local dimensions require stable unique IDs in their scope.
- Required questions default to `required: true`.
- `ScoreInput.testVersion` and `ScoreInput.modelVersion` must exactly match the model; both are returned in `ScoreResult`.

Validation rejects unknown questions/options, duplicate answers, missing required answers, invalid or unknown dimensions, duplicate character IDs, malformed local vectors, missing/mismatched versions, NaN, Infinity, negative weights, out-of-range character values, invalid TOP N, unsafe derived numeric ranges, and a match space with no measured positive-weight dimension. Errors contain a code and a precise input path; there is no silent fallback.

## Gate 2-F1 correctness contract

- A question measures a dimension only when its weight is positive and its option effects for that dimension have `max > min`; missing effects count as 0.
- Constant-effect questions produce no evidence. If no other dimension participates, scoring fails with `NO_MATCH_DIMENSIONS`.
- Coverage is `answered measuring questions for d / all test questions with questionWeight > 0`. The denominator does not depend on which optional questions were answered.
- Derived normalization products, totals, and spans are validated. Unrepresentable finite-input arithmetic fails with `UNSAFE_NUMERIC_RANGE`.
- Rank and simulator character-pair distance share one scale-stable Weighted RMS implementation.
- Every successful public numeric output is finite; NaN and positive or negative Infinity are never returned.

Simulator `UNREACHABLE_CHARACTER` continues to mean TOP 1 hit count equals zero in this finite seeded simulation. It is not a mathematical proof that the character can never be reached.

## Determinism contract

For the same model, answers, test version, and model version, the complete result is deep-equal across runs. Object property insertion order is irrelevant. Questions, options, dimensions, and character tie-breaking are processed using stable IDs where their input array order has no business meaning. Character ties resolve by `characterId` lexical ascending.

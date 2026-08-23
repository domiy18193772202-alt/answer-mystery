# Gate 3A-F1 Content and Model Review

Review state: `READY_FOR_GATE_3A_F1_CONTENT_MODEL_REVIEW`

## Review target

- Formal owner: `packages/domain/src/three-kingdoms/`
- Engine adapter and evidence: `tests/gate-3a-three-kingdoms-*`
- Human-readable evidence: `docs/content/gate-3a/`
- Formal world: `三国秘境`
- Formal test: `你在三国会是谁？`

`packages/domain` owns the versioned business content because the questions, vectors, and static result copy are product-domain data. It remains a pure TypeScript, zero-runtime-dependency package. It does not import Personality Engine, React, or Next.js. The minimal conversion to the locked Engine contract exists only in the Gate 3A test helper.

## Preserved candidate contract

- 12 required scenario questions and 48 plausible single-choice options
- Every option affects 2–4 dimensions with restrained absolute effects from 4 to 20
- 8 locked global dimensions and exactly 2 Three Kingdoms local dimensions
- Every dimension truly measured by at least 3 non-degenerate questions
- 12 locked character IDs with complete, unique 8+2 vectors
- Five-field model rationale per character
- Four keywords, one-line result, and three reasons per character
- Independent world, test, model, and result-template version fields
- No added character, question, paid report, or integration surface

## F1 blocker resolution

### A. Sun Quan center-space concentration

The original Sun Quan vector was broad and central across most axes, while uniformly sampled answers naturally normalize toward the middle. In the fixed 50,000-sample run this made Sun Quan the synthetic TOP 1 for 38.932% of attempts; Sun Quan and Guo Jia together held 55.598%.

F1 narrows Sun Quan to a stable, structured, lower-risk, relationship-aware steward. No dimension or question weight changed, and no other character vector changed. With the same seed and sampler, Sun Quan is now 18.992%, Guo Jia is the maximum at 20.450%, and their combined share is 39.442%. The maximum is 9.550 percentage points below the 30% content-QA ceiling. All twelve characters remain reachable and the diagnostic list is empty.

### B. Q07 option balance

Q07-A now reads: “趁夜集中精锐，猛攻敌军尚未合拢的侧翼，强行突围。” It retains concentrated force, direct action, and high risk, but replaces the artificially inferior “attack the strongest point” premise with a credible timing window. The other three choices remain a deceptive phased withdrawal, commitment-first defense, and force-preserving retreat; each carries a real benefit and cost.

### C. Q06 effect semantics

Q06 no longer maps unfamiliar-talent caution onto `benevolenceVsUtility`. All four options now measure exploration, structure, dominance, and risk: bounded trial `-6 risk`, immediate key appointment `+18`, peer cross-validation `-10`, and refusal `-18`. Every option still affects exactly four dimensions. True measurement coverage becomes six questions for `risk` and four for `benevolenceVsUtility`; every global and local dimension remains at four or more.

### D. Twelve character signatures

Golden profiles expand from six directional examples to exactly twelve intent-first signatures—one per character. All twelve have twelve answers, finite normalized ten-dimensional vectors, deeply repeatable TOP 3 output, and their intended character at TOP 1. Two margins are below two points and are explicitly retained for review: Zhao Yun over Guan Yu at 1.2370 points, and Xun Yu over Zhuge Liang at 1.2419 points. Both have positive full-precision margins, stable repetition, model distances above the locked overlap threshold, and reciprocal signature evidence that changes the lead without relying on lexical ordering.

## Required close-pair reading

- Guan Yu / Zhao Yun: Guan Yu's evidence is more direct, public, force-forward, and dominant; Zhao Yun's evidence combines the same promise-and-duty core with bounded probes, coalition, verification, and disciplined review.
- Xun Yu / Zhuge Liang: Xun Yu favors explicit rules, cross-validation, authority limits, and transparent obligation; Zhuge Liang favors alternate channels, feints, parallel intelligence, substitution, and modeled contingencies.
- Sun Quan / Zhou Yu: Sun Quan preserves the base through lower-risk coordination and organizational continuity; Zhou Yu more readily seizes tactical openings through exploration, command, risk, and rapid redeployment.

The exact option IDs, normalized vectors, similarities, margins, and reciprocal evidence are recorded in `GOLDEN_PROFILES.md`.

## Frozen boundaries

- The five Gate 2 runtime files are untouched.
- The Gate 2 demo fixture remains an engine-only fixture and is not the formal content source.
- No Client or Studio source is connected to this candidate.
- No database, authentication, payment, analytics, Stage Engine, AI report, or deployment work is included.
- Character choice remains deterministic dimension-vector matching through `WEIGHTED_RMS_DISTANCE_V1`.
- No file has been staged, committed, or pushed for this work order.

## Technical verification

```text
domain package typecheck: 通过
Gate 3A unit: 1 file / 10 tests 通过
Gate 2 Engine regression: 6 files / 50 tests 通过
workspace lint: 通过
workspace typecheck: 通过
workspace unit: 12 files / 73 tests 通过
Client production build: 通过
Studio production build: 通过
Gate 3A scoped format check: 通过
Git diff check: 通过
```

The full-repository formatter still reports pre-existing files outside the Gate 3A candidate scope. They were present on the locked baseline and remain untouched; all Gate 3A candidate files conform to the repository formatter.

## Remaining known risks

- Uniform synthetic answers are model-geometry evidence, not a forecast of real user behavior; live answer distributions do not yet exist.
- Zhao Yun / Guan Yu and Xun Yu / Zhuge Liang remain close model pairs even though neither crosses the locked overlap threshold and both have readable answer-evidence distinctions.
- Two canonical signature margins remain below two points and require the stated human judgment rather than further mathematical separation without content reason.
- Static character copy and the four-option balance still require human content/model review; technical evidence does not establish human approval.
- The candidate remains uncommitted and is not connected to Client or Studio.

## Human decision required

- Question quality, mobile readability, and four-way plausibility
- Q06 hidden effect semantics and measurement balance
- Sun Quan vector semantics and the before/after synthetic concentration
- Character vector differentiation and entertainment-model rationale
- Static result keywords, one-line result, and reasons
- Twelve signature directions, TOP 3 coherence, and the two disclosed low margins
- Evidence-level distinction for all three required close pairs

No Client integration, baseline commit, or later Gate work is authorized by this review package.

# Personality Engine Algorithm V1

## Option and question contribution

An option may influence multiple declared dimensions. Missing weight for a dimension means an effect of 0 for that option; it never means a character score. For a question `q`, dimension `d`, selected option `s`, option effect `e`, and non-negative question weight `w_q`:

```text
selected contribution(q,d) = e(q,s,d) × w_q
question minimum(q,d)      = min over options o of (e(q,o,d) × w_q)
question maximum(q,d)      = max over options o of (e(q,o,d) × w_q)
```

A question truly measures dimension `d` only when `w_q > 0` and the option effects have a non-zero theoretical span:

```text
max over options o of e(q,o,d)
>
min over options o of e(q,o,d)
```

An option that omits `d` contributes effect 0 to this comparison. Explicit constant effects such as `[10,10,10]`, `[0,0,0]`, or `[-5,-5,-5]` are not measurement because changing the answer cannot change that dimension.

## Per-dimension theoretical-range normalization

For each dimension `d`, over the answered questions that truly measure `d`:

```text
selectedRaw_d = Σ selected contribution(q,d)
possibleMin_d = Σ question minimum(q,d)
possibleMax_d = Σ question maximum(q,d)
```

Then:

```text
if answeredMeasuringQuestionCount_d = 0:
  raw_d        = 0
  possibleMin_d = 0
  possibleMax_d = 0
  measured_d   = false
  normalized_d = 50
else if possibleMax_d = possibleMin_d:
  measured_d   = true
  normalized_d = 50
else:
  measured_d = true
  normalized_d = clamp(
    (selectedRaw_d - possibleMin_d)
    / (possibleMax_d - possibleMin_d)
    × 100,
    0,
    100
  )
```

`DimensionScore` preserves `raw`, `possibleMin`, `possibleMax`, `normalized`, `coverage`, and `measured`. A dimension with `measured: false` is not match evidence even though its neutral display value is 50.

Coverage V1 uses a test-stable denominator:

```text
scoreableQuestionCount = count of all test questions with questionWeight > 0

answeredMeasuringQuestionCount_d = count of answered questions
  that truly measure dimension d

if scoreableQuestionCount = 0:
  coverage_d = 0
else:
  coverage_d = answeredMeasuringQuestionCount_d / scoreableQuestionCount
```

Answering an unrelated optional question therefore cannot lower an existing dimension's coverage. Skipping an optional question that really measures `d` also cannot inflate coverage. In a completed test, coverage expresses the density of evidence for `d` across the whole scoreable test.

This method does not divide by question count. It remains valid when dimensions have different question coverage, option ranges are asymmetric, or question weights differ.

## Match vector

The current match space contains:

```text
measured global dimensions with match weight > 0
+
measured test-local dimensions with match weight > 0
```

Missing test-level match weights deterministically default to 1. A weight of 0 excludes that dimension. If no dimensions participate, the engine raises `NO_MATCH_DIMENSIONS`; it never divides by zero or returns NaN.

Global and local normalized vectors remain separate in `ScoreResult`. `matchVector` states the exact value, scope, and weight used for matching. Local values do not update or synthesize any global dimension.

## Weighted RMS distance V1

For participating dimensions `d`, user value `u_d`, character value `c_d`, and non-negative match weight `w_d`:

```text
weightedContribution_d = w_d × (u_d - c_d)²

distance = sqrt(
  Σ weightedContribution_d
  / Σ w_d
)

similarity = clamp(100 - distance, 0, 100)
```

User and character values are both in 0–100, so distance and similarity are in 0–100. Rank and simulator pair distance use the same internal Weighted RMS primitive. It rescales participating weights by their maximum before accumulating the RMS numerator and denominator, preserving the formula while avoiding overflow in the sums. Internal results retain JavaScript number precision; the engine does not round for presentation.

Each `CharacterMatch` returns every participating dimension with `userValue`, `characterValue`, `absoluteDifference`, `weight`, and `weightedContribution`. It also identifies up to three closest dimensions and three largest gaps. Future copy layers may translate this evidence, but Gate 2 does not generate prose reports.

## Derived numeric safety

Finite input members are not sufficient: multiplication and addition must also remain representable as finite JavaScript numbers.

- For every truly measuring question, each `effect × questionWeight` must be finite.
- Per-dimension theoretical minima, maxima, and their total span must be finite. Scale-first summation avoids intermediate overflow when a finite final sum is representable.
- Because every user/character difference is at most 100, a match weight must satisfy `weight ≤ Number.MAX_VALUE / 100²`. This mathematical bound guarantees that the public `weightedContribution = weight × difference²` remains finite for every legal 0–100 vector.
- Weighted RMS returns a result only when every contribution, scaled sum, distance, and similarity is finite.

Unsafe models fail closed with `UNSAFE_NUMERIC_RANGE` and a locatable path. The engine never uses `clamp(NaN)` or `clamp(Infinity)` to hide invalid arithmetic. Every successful public `DimensionScore`, `DimensionContribution`, `CharacterMatch`, and `CharacterPairDistance` numeric field is finite.

## Ranking and final character

```text
1. similarity descending
2. characterId lexical ascending
```

The input array order never breaks a tie. `topN` defaults to 5 and is capped naturally by available characters. `finalCharacterId` and `matchScore` are TOP 1, while `topMatches` retains the requested ranked evidence.

## Version identity

`ScoreInput` must supply both `testVersion` and `modelVersion`, and both must match the model. `ScoreResult` returns the same values. Therefore:

```text
same answers + same testVersion + same modelVersion = same result
```

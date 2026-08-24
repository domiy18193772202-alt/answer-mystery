# Gate 4 Studio MEGA simulator evidence

## Formal-engine boundary

Studio simulation calls `packages/personality-engine` through the application service. There is no Studio-specific scorer. Draft questions, sparse option effects, test dimension weights, global/test-local character vectors, and the algorithm version are converted into the same formal EngineModel used by published scoring.

Inputs are strictly bounded:

- strategy: `random_uniform` or `structured_profiles`;
- sample count: 100, 1,000, or 10,000;
- seed: unsigned 32-bit integer;
- role, version number, and authority state cannot be supplied by the browser.

## Determinism receipts

- Seed 42 with 1,000 samples was run twice in the Studio UI. After excluding the measured duration, the complete result DOM/data was identical.
- Unit coverage verifies deep equality for repeated seeded simulations.
- Real PostgreSQL integration verifies 100, 1,000, and 10,000 sample runs and exact sample totals.
- Canonical published scoring parity covers fixed profiles, repeated-option patterns, mixed patterns, and seeded generated patterns.

## Diagnostics produced from formal results

- character hit distribution and counts;
- high/low hit-rate diagnostics;
- characters that never become reachable, including stable lexical-tie cases;
- nearest-character similarity pairs;
- dimension coverage by question/option;
- zero-contribution question/option detection;
- per-option usage counts;
- explicit `暂无真实行为数据` boundary.

The simulator does not label generated samples as real completion rate, conversion, psychological validity, or user behavior.

## Generic next-world receipt

`shanhai-roles`, structured profiles, Seed 42, 1,000 samples:

| Character | Count | Share |
| --------- | ----: | ----: |
| 应龙      |   511 | 51.1% |
| 白泽      |   489 | 48.9% |

The run reported one covered dimension (`risk`, 1 question / 2 options), zero zero-contribution entries, a 60.00% character similarity, and the expected informational high-hit-rate diagnostic at the configured 0.5 threshold. This diagnostic is model feedback, not a browser console warning.

## Evidence images

- `browser/live/31-simulator-100-results-1440x900.png.png`
- `browser/live/32-simulator-1000-seed42-results-1440x900.png.png`
- `browser/live/33-simulator-10000-results-1440x900.png.png`
- `browser/responsive/04-simulator-1024x768.png`
- `browser/generic-next-world/02-shanhai-simulator-1000-seed42-1440x900.png`

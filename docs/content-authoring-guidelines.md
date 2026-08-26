# Content authoring guidelines

## Product positioning

The product is a **fun personality / character test**, never a clinical diagnosis, fortune-telling, or psychological-professional claim. Copy must not assert accuracy, prediction of the future, "destiny", or diagnostic power. Claims like 科学人格、专业心理、准确率、AI精准、预测未来、算命、命定、心理诊断 are forbidden outside explicit disclaimers.

## World rules

- **Public-domain classical systems are allowed**: Three Kingdoms, Shanhai Jing, Journey to the West, Greek Myth.
- **Jianghu and Afterlight must be original**: no modern copyrighted characters, worlds, or expressions from film, TV, games, or novels (e.g. Jin Yong, Gu Long characters).
- No replication of modern cinematic/game/anime expression of public-domain characters.

## Question authoring

- Every identity must be reachable in simulation (each world passes 100 / 1000 / 10000 runs with all 12 reached).
- No obviously duplicated questions, no answer-pattern leakage in question copy, no humiliating option text, no empty placeholder copy, no scoring hints visible to the player.
- Each question contributes across the world's local dimensions (question-contribution pass).
- Options map to dimension weights; vectors are normalized per identity.

## Structure baseline per world

| Item                     | Count |
| ------------------------ | ----: |
| Questions                |    12 |
| Options (4 per question) |    48 |
| Characters / identities  |    12 |

## Quality gates

1. Portfolio validation passes.
2. Sample quick QA (100 runs) passes.
3. Full simulation (10,000 runs) reports `ALL_12_REACHED`, `NO_UNREACHED`, `NO_OVERLAP_BLOCKER`, `DIMENSION_COVERAGE_PASS`, `QUESTION_CONTRIBUTION_PASS`.
4. Publish through the immutable publication flow; current pointer switches only on `published`.

## Versioning discipline

Do not re-randomize the model. Calibration is locked per world. Fix real blockers with targeted model edits and re-run the full QA matrix.

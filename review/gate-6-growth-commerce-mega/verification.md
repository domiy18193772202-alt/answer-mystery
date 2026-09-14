# Verification ledger

## Executed checks

| Check                             | Result                                             | Evidence                        |
| --------------------------------- | -------------------------------------------------- | ------------------------------- |
| Baseline unit tests               | 307 / 307                                          | `logs/baseline-unit.log`        |
| Final full unit suite             | 368 / 368, 26 files                                | `logs/full-unit-final.log`      |
| Full real PostgreSQL integration  | 126 / 126, 6 files                                 | `logs/full-integration.log`     |
| Gate 6 focused domain             | 61 / 61                                            | `logs/gate6-domain-final.log`   |
| Gate 6 focused PostgreSQL / HTTP  | 56 / 56                                            | `logs/gate6-postgres-final.log` |
| Foundation structure              | PASS                                               | `logs/foundation-final.log`     |
| TypeScript root + both apps       | PASS                                               | `logs/typecheck-final.log`      |
| Both production builds            | PASS                                               | `logs/build-final.log`          |
| Studio build after dialog CSS fix | PASS                                               | `logs/studio-build-final.log`   |
| Local database object check       | PASS, 48 tables / 37 triggers                      | `logs/database-check-final.log` |
| Browser A–E and responsive matrix | PASS including final manual native-keyboard review | `browser-evidence.md`           |

Unique suite total: **494 tests = 368 unit + 126 integration**. New tests: **117 = 61 domain + 40 PostgreSQL + 16 HTTP**, compared with the baseline 377 total. Focused reruns are not added to the unique total. The explicit review-bootstrap fixture is not a product test and is excluded from these counts.

The final `pnpm check` passed foundation, lint, all three TypeScript checks, 368 unit tests and whole-scope formatting; see `logs/check-final.log`. Separate final formatting and diff-check logs corroborate the candidate closeout. Source and screenshot manifests are checked against actual file bytes. Final F1 packaging and reverse verification are performed by the external PowerShell closeout after this evidence normalization.

## Format scope

The first whole-repository format check found current-file formatting and historical formatting in closed Gate 5 / Gate 5.5 evidence. Current files were formatted. `.prettierignore` now explicitly preserves those closed review directories and the historical root design QA file, consistent with the existing locked-design exclusions. Current source, tests, migrations metadata and Gate 6 evidence are still checked. Old evidence files were not rewritten and their Git diffs remain empty. No behavioral test was removed to make a check pass.

## Preserved boundaries

The exact baseline HEAD and commit count remain unchanged, the candidate branch is isolated and staging remains empty. Engine, canonical identity/snapshot contract, core claim/publication services and approved public art have no changes. The local PostgreSQL database contains only task-created synthetic data. No real user data, real payment, production DB migration, commit, push or deployment was performed.

## Final Gate 6 closeout

The former native-keyboard blocker is closed by manual human review.

REAL_NATIVE_TAB_VERIFIED=YES
ACCESSIBILITY=PASS_MANUAL_NATIVE_KEYBOARD
HUMAN_NATIVE_KEYBOARD_ACCEPTANCE=PASS
HUMAN_VISUAL_ACCEPTANCE=PASS

No Gate 6 business source change is required by this evidence normalization. Final archive identity and reverse-verification results are recorded by the external PowerShell receipt.

## Final F1 human closeout

The previous native-keyboard blocker is closed by manual human review.

REAL_NATIVE_TAB_VERIFIED=YES
ACCESSIBILITY=PASS_MANUAL_NATIVE_KEYBOARD
HUMAN_NATIVE_KEYBOARD_ACCEPTANCE=PASS
HUMAN_VISUAL_ACCEPTANCE=PASS

No Gate 6 business source change is required by this evidence normalization.

Final archive identity, SHA-256 and reverse-extraction verification are recorded in the external PowerShell closeout receipt.

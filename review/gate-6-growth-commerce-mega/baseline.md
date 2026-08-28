# Gate 6 baseline

Read-only gate verified before branch creation and before implementation:

```text
PROJECT_ROOT=D:\Projects2\answer-mystery
BASELINE_BRANCH=codex/v1-gate3-three-kingdoms
BASELINE_HEAD=29f7c50b5b898c787c87e2f3ddd8dba4a0ca1260
BASELINE_COMMIT_COUNT=13
WORKTREE_CLEAN=YES
STAGED_COUNT=0
GATE6_BRANCH=codex/v1-gate6-growth-commerce
BASELINE_UNIT_TESTS=307/307
BASELINE_UNIT_TEST_FILES=25/25
```

The session directory is not the repository. All repository commands use the formal root above.
The requested branch was created at the exact baseline. No add, commit, push, merge or deployment is authorized.
The prior 307 tests passed before source changes; see `logs/baseline-unit.log`.

Local database: a newly created Docker container `answer-mystery-gate6-postgres`, PostgreSQL 16,
bound only to `127.0.0.1:55436`. It has the `answer-mystery.scope=gate6-local-test` label.
No pre-existing database was reused. Credentials are generated locally and are never included in evidence.

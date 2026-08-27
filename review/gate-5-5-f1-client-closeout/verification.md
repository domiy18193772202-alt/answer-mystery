# Gate 5.5 F1 — Verification

Date: 2026-08-27
Gate: GATE_5_5_F1_CLIENT_CLOSEOUT
Baseline: 7a6069b102dac967e283ae29a9a1a4a8197dc6a9

## Engineering regression

The F1 implementation completed the following checks before the Computer Use safety stop:

- Lint: PASS
- Root typecheck: PASS
- Client typecheck: PASS
- Client build: PASS
- Full test suite: PASS — 25 files / 307 tests
- F1 focused tests: PASS — 2 files / 14 tests
- Scoped Prettier check: PASS
- git diff --check: PASS

## F1-1 Image performance

- Original four PNG assets: 8409274 bytes
- Final four WebP assets: 730926 bytes
- Reduction: 91.31%
- Runtime uses WebP
- Original Gate 5.5 PNG runtime references: none detected

Result:

F1_IMAGE_PERFORMANCE=PASS

## F1-2 Guest 401 handling

The empty-attempt fallback was narrowed to:

401 + guest_session_unavailable

Other 401 responses continue through the existing error path.

Required focused cases were reported covered and passing:

1. guest_session_unavailable 401 -> empty attempt state
2. other 401 -> throws
3. non-401 error -> throws
4. normal attempt -> returns attempt
5. normal no-attempt contract -> returns empty state

Start / Answer / Complete / Claim semantics were not intentionally rewritten.

Result:

F1_401_CONTRACT=PASS

## F1-3 Product copy closeout

User-facing internal/development-style labels were removed or rewritten, including examples such as:

- PUBLISHED WORLDS
- 正式秘境
- 12 道正式题
- 正式开放
- LOCKED

IA, card structure, world count, and the approved visual direction were not redesigned in F1.

Result:

F1_PRODUCT_COPY=PASS

## F1-4 Native keyboard

Automated Computer Use could not complete the native keyboard proof because its Windows browser safety gate stopped the session.

The human reviewer then verified the real local browser manually:

- visible focus: PASS
- Tab forward: PASS
- Shift+Tab reverse: PASS
- focus trap: not observed
- wordmark focus lock: not observed
- “秘境” navigation activation with Enter: PASS

Space activation was not independently verified.

Result:

F1_NATIVE_TAB=PASS_MANUAL_HUMAN_SCOPE

## Frozen Gate 5 boundaries

No F1 work was authorized to change the following contracts:

PERSONALITY_ENGINE_CHANGED=NO
DATABASE_SCHEMA_CHANGED=NO
DATABASE_MIGRATIONS_CHANGED=NO
PUBLICATION_SEMANTICS_CHANGED=NO
CLAIM_SEMANTICS_CHANGED=NO
CONTENT_PACK_SEMANTICS_CHANGED=NO
REAL_USER_DATA_CHANGED=NO
PRODUCTION_DEPLOYED=NO
GIT_ADD_PERFORMED=NO
GIT_COMMIT_PERFORMED=NO
GIT_PUSH_PERFORMED=NO
GATE_6_STARTED=NO

## Verification conclusion

F1_ENGINEERING_REGRESSION=PASS
F1_IMAGE_PERFORMANCE=PASS
F1_401_CONTRACT=PASS
F1_PRODUCT_COPY=PASS
F1_NATIVE_TAB=PASS_MANUAL_HUMAN_SCOPE
READY_FOR_REVIEW_PACKAGE_ASSEMBLY=YES

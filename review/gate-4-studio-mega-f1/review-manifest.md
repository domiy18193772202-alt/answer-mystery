# Gate 4 Studio MEGA F1 review manifest

## Review status

`ANSWER_MYSTERY_RESULT=READY_FOR_GATE_4_STUDIO_MEGA_F1_REVIEW`

This is one concentrated F1 technical/self-review handoff. It is not a commit, deployment, production connection, human visual acceptance, or `PASS_LOCKED` decision.

## Required evidence entries

- `review/gate-4-studio-mega-f1/architecture-closure.md`
- `review/gate-4-studio-mega-f1/verification-evidence.md`
- `review/gate-4-studio-mega-f1/browser-evidence.md`
- `review/gate-4-studio-mega-f1/security-evidence.md`
- `review/gate-4-studio-mega-f1/review-manifest.md`
- `review/gate-4-studio-mega-f1/source-payload-manifest.txt`
- `review/gate-4-studio-mega-f1/tracked-deletions-manifest.txt`
- `review/gate-4-studio-mega-f1/package-review.ps1`
- all eight files under `review/gate-4-studio-mega-f1/browser/`
- the F1 migration and generated schema metadata
- the expanded Gate 4 boundary and PostgreSQL integration tests
- all pre-existing Gate 4 changed/untracked payload preserved in the working tree

## Exact tracked deletions

These six tracked paths are deleted in the working tree and are intentionally represented by path in this manifest and in `tracked-deletions-manifest.txt`:

1. `apps/studio/app/_components/character-model-editor.tsx`
2. `apps/studio/app/_components/model-simulator.tsx`
3. `apps/studio/app/_components/test-editor.tsx`
4. `apps/studio/app/characters/zhuge-liang/page.tsx`
5. `apps/studio/app/simulator/page.tsx`
6. `apps/studio/app/tests/three-kingdoms/page.tsx`

Deleted files have no byte payload in a ZIP; their exact paths are therefore first-class review records rather than silently omitted entries.

## Source-set rule

The source payload set is the normalized, sorted union of:

1. existing tracked files returned by `git diff --name-only --diff-filter=ACMRT HEAD`;
2. untracked files returned by `git ls-files --others --exclude-standard`;
3. this F1 evidence, its browser screenshots, package script, and the two exact path manifests.

`source-payload-manifest.txt` is included in that set and enumerates every byte payload. `package-review.ps1` copies exactly this set to a unique validated temporary directory, invokes Windows PowerShell `Compress-Archive`, opens the finished ZIP, and compares normalized ZIP entries back to the source set.

## Exclusions

The package rejects `.git`, `node_modules`, `.next`, `dist`, `coverage`, `.env*`, database-volume paths, credential/secret containers or key files, browser profiles, and ZIP files. The temporary packaging directory is outside the repository. No real credential is written to the package script or manifests.

## Final archive receipt

The unique Desktop archive filename, exact source/ZIP file count, excluded-entry count, and post-creation SHA-256 are recorded after the one final `Compress-Archive` run in the external final handoff. A ZIP cannot contain its own stable post-creation hash.

## Scope boundaries

- `HEAD_UNCHANGED=YES`
- `GIT_ADD_PERFORMED=NO`
- `GIT_COMMIT_PERFORMED=NO`
- `GIT_PUSH_PERFORMED=NO`
- `PRODUCTION_DEPLOYED=NO`
- `CLOUD_RESOURCE_CREATED=NO`
- `REAL_WECHAT_AUTH_CONNECTED=NO`
- `REAL_PHONE_SMS_CONNECTED=NO`
- `REAL_PAYMENT_CONNECTED=NO`
- `REAL_USER_DATA_USED=NO`
- `SPACE_7_KNOWN_DEBT=RECORDED_NOT_FIXED`
- `MOBILE_320_TOPBAR_POLISH_DEBT=RECORDED_NOT_FIXED`
- `SNAPSHOT_SUPERSEDES_DB_DEFENSE_IN_DEPTH=DEFERRED`

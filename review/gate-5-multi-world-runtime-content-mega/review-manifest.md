# Gate 5 F1 source-complete review manifest

Date: 2026-08-26
Archive: ANSWER_MYSTERY_GATE_5_MULTI_WORLD_RUNTIME_CONTENT_MEGA_F1_FINAL_REVIEW_20260826-153532.zip

## Payload authority

The review payload is a source-change package, not a repository clone. It is derived from:

1. every current tracked non-deletion path reported by git diff;
2. legitimate untracked Gate 5 source under the scoped apps, packages, tests, Content Packs, and Gate 5 tooling paths;
3. the four Gate 5 contract documents;
4. final review evidence, checkpoints, and screenshots selected below.

Counts before adding the self-describing source manifest:

- tracked modified paths: 57
- scoped legitimate untracked paths: 79
- payload paths listed and byte-hashed in source-payload-manifest.txt: 136
- source-payload-manifest.txt itself: 1
- expected ZIP entry count: 137

Tracked deletions are recorded separately and equal zero.

## Required review material

- Client and Studio generic runtime source, route boundaries, and current publication resolution.
- Application/domain/schema/database publication, Content Pack, claim/archive, and immutable binding changes.
- Migrations 0005 and 0006 plus journal/snapshots.
- Five Content Packs and the checked-in generator.
- Permanent B1/B2 unit tests and PostgreSQL Gate 5/version-pin/bootstrap tests.
- Official package.json integration command and scripts/vitest.integration.config.ts.
- Architecture, runtime/versioning, browser, touch, database, migration, security, environment, and technical receipts.
- Checkpoints 01鈥?6.
- All screenshots in the Gate 5 screenshot evidence directory, including the five true 375 脳 812 files. Historical mislabeled images are retained but explicitly excluded from final 375 acceptance.

## Deliberate exclusions

The archive excludes:

- .git;
- node_modules and node_modules*;
- _f1staging;
- .next and .next*;
- dist and coverage;
- .env and .env.*;
- database volumes or dumps;
- browser profiles;
- .codebuddy;
- root _f1-* scratch logs;
- install/server/cookie diagnostics and stale raw run logs;
- old review ZIP files.

The final markdown receipts replace stale machine-specific raw logs as the authoritative F1 evidence. No secret-bearing local environment data is included.

## Manifest and archive verification

Each source-payload-manifest.txt row records SHA-256, source byte length, and a normalized relative path. The manifest intentionally does not hash itself.

After Windows PowerShell Compress-Archive creates the final file:

- the ZIP entry set, excluding source-payload-manifest.txt itself, must equal the manifest path set;
- every listed entry must match the current source bytes and SHA-256;
- excluded-path patterns must match zero entries;
- required source/evidence paths must all exist.

The external final handoff reports the archive鈥檚 exact final byte count and SHA-256 because an archive cannot contain its own final hash.

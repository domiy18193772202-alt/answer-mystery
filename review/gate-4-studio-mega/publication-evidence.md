# Gate 4 Studio MEGA publication evidence

## Canonical Three Kingdoms history

| Version | TestVersion                          | ModelVersion                          | ResultTemplateVersion                  | Status             |
| ------- | ------------------------------------ | ------------------------------------- | -------------------------------------- | ------------------ |
| V1      | `three-kingdoms-who-are-you:test:v1` | `three-kingdoms-who-are-you:model:v1` | `three-kingdoms-who-are-you:result:v1` | published/readable |
| V2      | `three-kingdoms-who-are-you:test:v2` | `three-kingdoms-who-are-you:model:v2` | `three-kingdoms-who-are-you:result:v2` | published/current  |

The browser/API sequence was:

1. Validate zero blockers/warnings.
2. Publish V1 through the confirmation dialog.
3. Read and hash the immutable V1 public definition.
4. Edit only the Draft helper text.
5. Re-read V1 and confirm the V1 response hash did not change.
6. Publish V2.
7. Read V1 explicitly, V2 explicitly, and the current endpoint; current resolved to V2.
8. Request Draft through the public endpoint and receive the intentional HTTP 403 `draft_access_denied` response.

Public response SHA-256 receipts:

- V1: `b191d3f2abee2792041000b26444b5b127e399dd9ef0d21da5cec9b1397becd4`
- V2: `8d6b688dc655c2025d16000185e23f50fda19e0ea20beb76a764c3aedb103748`

V1 retained the original empty helper text; V2 contains `V2 草稿：保持第一直觉，选择你真正会执行的命令。` This proves the edit affected only the next Draft/publication.

## Generic next-world publication

The Studio-created `shanhai-roles` test validated with zero blockers and zero warnings, then published:

- TestVersion: `test:0f5c0ba8e88a4415941d3ec448ebff8b:test:v1`
- ModelVersion: `test:0f5c0ba8e88a4415941d3ec448ebff8b:model:v1`
- ResultTemplateVersion: `test:0f5c0ba8e88a4415941d3ec448ebff8b:result:v1`
- Current public slug endpoint: `/api/public/tests/shanhai-roles`

The public definition returned the one authored question, two authored options/weights, two character vectors/templates, eight test dimension weights, and commercial display configuration. No copied TypeScript world module was created.

## Atomicity and concurrency

The real PostgreSQL suite injected a failure at each publication checkpoint:

- `afterTestVersion`
- `afterModelVersion`
- `afterResultTemplateVersion`
- `beforePublication`
- `beforePointerUpdate`

Every failure left zero partial version/publication/pointer artifacts and preserved the Draft. Concurrent distinct publication requests queue into sequential versions when their expected revisions are sequential. Concurrent exact retries with the same idempotency key and request fingerprint return one `published` and one `already_published`, with one database row. Reusing that key with a different source revision, status, notes, or other semantic payload returns `IDEMPOTENCY_CONFLICT` and creates no version.

## Offline and authority behavior

- Offline changes only the current-publication state in a transaction and writes an audit entry; version snapshots remain immutable/readable.
- Unversioned current reads are `no-store` and stop resolving immediately after offline; explicit immutable version reads remain durable and readable.
- Re-publication creates the next version rather than mutating an offline or historical version.
- A current pointer must match the same Test ID as its publication.
- Historical Gate 3C attempts retain the Test/Model/ResultTemplate version identifiers captured at completion.
- Existing ResultSnapshots are never reinterpreted after later Studio publication.

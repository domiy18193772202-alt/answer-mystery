# Runtime version pinning

## Tuple

Every publication-bound attempt pins an immutable tuple at start:

```
AttemptPublicationBinding =
  attemptId
  + publicationId
  + testVersionId        (TestVersion)
  + modelVersionId       (ModelVersion)
  + resultTemplateVersionId (ResultTemplateVersion)
  + createdAt
```

Start resolves the tuple atomically under the per-test publication advisory lock. No torn tuple (`TestVersion=V1 / ModelVersion=V2 / ResultTemplateVersion=V1`) is possible.

## Guarantees

| Scenario                                    | Result                                                         |
| ------------------------------------------- | -------------------------------------------------------------- |
| Start observes V1, V2 publishes after       | Attempt stays pinned V1                                        |
| V2 publishes first, then Start              | New attempt pins V2                                            |
| Publish V2 while a V1 attempt is mid-flight | V1 attempt still completes and scores with V1                  |
| Offline after Start                         | Existing pinned attempt finishes normally                      |
| Offline before Start                        | New start is rejected (no half-created attempt)                |
| Retake after V2                             | New attempt pins V2 (old completed attempt stays V1)           |
| Explicit historical version                 | Remains readable after offline                                 |
| Completed V1, then V2 published             | ResultSnapshot bytes/semantics are unchanged, never recomputed |

## Authorities

- **Completion authority** = attempt binding, never the current pointer.
- **Runtime truth** = the pinned tuple; a later publication never re-scores an attempt.
- **Historical truth** = the immutable ResultSnapshot written at completion.

## Cache policy

- Catalog / current pointer: `no-store` (revocable authority).
- Explicit immutable version lookups: durable `public, max-age=31536000, immutable`.

## Concurrency linearization

Advisory lock boundaries define linearization:

- `start` and `publish` serialize on the per-test lock: whichever observes the pointer first wins.
- `offline` and `start`: if start pinned first, offline follows and the attempt completes; if offline committed first, start rejects.
- `complete` is bound to the attempt's pinned versions and does not consult the pointer.
- `claim` is idempotent and same-user concurrency safe; cross-user transfer is protected.

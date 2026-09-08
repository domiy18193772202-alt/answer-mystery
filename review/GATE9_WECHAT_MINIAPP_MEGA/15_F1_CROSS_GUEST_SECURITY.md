# Gate 9 F1 — Cross-Guest Security

## Verdict

```text
CROSS_GUEST_RESULT_ISOLATION=PASS
CROSS_GUEST_ATTEMPT_ISOLATION=PASS
CLIENT_SUBJECT_AUTHORITY=NO
```

The route-level test establishes two independent guests, two opaque tokens, two owners, two attempts, and two canonical results. Every hostile request is executed in both directions: Guest A against Guest B and Guest B against Guest A.

## Authority model

The miniapp may send `X-Answer-Mystery-Client-Subject` as client correlation metadata, but the server miniapp boundary never reads it. `resolveMiniappAuthority()` derives all three server-side identities from the verified opaque Guest token/session:

```text
AttemptPrincipal.anonymousIdentityId
GrowthOwner.id
rateSubject=guest:<server-resolved-credential-id>
```

Static audit results:

| Item                                                                | Count |
| ------------------------------------------------------------------- | ----: |
| `client-subject` reads under `apps/client/app/api/miniapp`          |     0 |
| `resolveMiniappAuthority` definitions                               |     1 |
| protected miniapp route calls to `resolveMiniappAuthority(request)` |    10 |

A dedicated `X-Answer-Mystery-Miniapp: wechat-miniapp-v1` boundary header is also required; omitting it yields `403 miniapp_client_required`. This header identifies the client boundary but does not replace the opaque-token authority.

## Bidirectional negative matrix

| Foreign operation                                        | A against B               | B against A               | Expected disclosure                    |
| -------------------------------------------------------- | ------------------------- | ------------------------- | -------------------------------------- |
| modify answer on foreign attempt                         | `404 attempt_unavailable` | `404 attempt_unavailable` | no owner/resource detail               |
| complete foreign attempt                                 | `404 attempt_unavailable` | `404 attempt_unavailable` | no owner/resource detail               |
| read foreign result                                      | `404 attempt_unavailable` | `404 attempt_unavailable` | no result body                         |
| read foreign evolution                                   | `404 attempt_unavailable` | `404 attempt_unavailable` | ownership checked before growth lookup |
| read guessed attempt result                              | `404`                     | `404`                     | guessed IDs reveal nothing             |
| read private timeline while forging other client-subject | only token owner A        | only token owner B        | forged subject ignored                 |

The evolution route performs `readOwnedAttempt` before requesting profile evolution, closing the earlier possibility of an owner-scoped growth lookup being asked about an unowned attempt ID.

## Positive controls

- Token A and Token B are different and match the opaque base64url-style token contract.
- Authority owner A and owner B are different even when each request forges the other guest’s client-subject string.
- Each guest can save all 18 answers to its own attempt, complete it, and obtain its own canonical result.
- Private timeline calls remain scoped to the owner resolved from each token.
- Guest session responses are `no-store` and do not issue browser cookies.
- The unconfigured WeChat exchange returns `NOT_CONFIGURED`; sending an `appSecret` client field is rejected as `400 unexpected_body_field`.

## Test isolation and production guard

The route tests use an injectable in-memory server runtime only when `NODE_ENV=test`. Runtime override installation fails outside tests and requires explicit reset between tests. This makes current published content and owner spies deterministic without creating a production bypass, changing database state, or writing production data.

The security/lifecycle suite is part of the final target result:

```text
TARGET_TEST_FILES=3
TARGET_TESTS=PASS_40_OF_40
PRODUCTION_DATA_WRITE=NO
```

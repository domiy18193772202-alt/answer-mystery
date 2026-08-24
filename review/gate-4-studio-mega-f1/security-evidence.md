# Gate 4 Studio MEGA F1 security and evidence corrections

## Corrected implementation truth

| Human Review discrepancy   | Final contract                                                                                                                                                                                                                               | Verification                                                                                                                                                                           |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session digest description | Development/test Studio sessions use a cryptographically random 256-bit bearer token. PostgreSQL stores its SHA-256 hash, not an HMAC. The cookie is HttpOnly and SameSite=Strict.                                                           | Documentation now consistently says SHA-256. No evidence claims HMAC.                                                                                                                  |
| JSON Content-Type          | Studio JSON mutation/session parsers accept the `application/json` media type, including parameters, and reject other media types before JSON parsing. Bodies remain bounded.                                                                | Unit coverage checks the pure media-type guard. A live authenticated local `text/plain` Studio command returned HTTP 422, `VALIDATION_FAILED`, with “请求必须使用 application/json。”. |
| Public Draft access        | `?draft=1` intentionally returns HTTP 403 and `no-store`; it is not a 400 contract.                                                                                                                                                          | Source assertions plus a live Client route request returned 403/no-store. Evidence files were corrected.                                                                               |
| Audit sanitation claims    | Only implemented rules are claimed: recursive sensitive-key redaction; authorization/basic bearer redaction; database/HTTP URL userinfo stripping; sensitive query-value redaction; and application plus persistence-layer defense in depth. | Unit tests and real PostgreSQL AuditLog inspection cover malicious metadata, reasons, nested values, append-only behavior, and URL userinfo rejection.                                 |

## Audit sanitation boundary

Sensitive field matching covers token, credential, password, secret, authorization/auth, cookie, session, digest, and database URL-shaped keys after punctuation/case normalization. String sanitation additionally:

- strips usernames/passwords from supported URL forms;
- redacts sensitive query parameters including token, access token, auth/authorization, credential, signature/sig, key/API key, password, secret, session, and digest;
- redacts Basic/Bearer authorization material;
- redacts sensitive assignment and JSON-text forms that could otherwise enter `reason` or error metadata.

The application sanitizes `before`, `after`, and `reason` before append. The PostgreSQL repository sanitizes the AuditLog input again before insertion. AuditLog UPDATE/DELETE remains rejected by its immutable trigger.

Author-supplied Asset metadata permits only `/assets/`, `http:`, or `https:` references and rejects URL userinfo. The server does not fetch a submitted remote URL. Non-secret origin, checksum, license, and provenance fields remain intact.

## Request and publication boundaries

- Mock Studio Admin is server-created and database-backed only in development/test. Production without a formal Admin Provider fails closed.
- Browser-supplied role or actor identity is not accepted as authority.
- Mutations require authenticated server session, RBAC, exact Origin, strict bounded JSON, and safe error mapping.
- Ordinary edit commands cannot change Test/Character World ownership or Test lifecycle authority.
- Publication idempotency conflicts map to HTTP 409 and never return an unrelated prior publication.
- Current publication reads are `no-store`; explicit immutable versions receive durable immutable caching; errors and Draft denial are `no-store`.
- No arbitrary HTML is accepted or rendered for authored content.

## External-data boundary

No production deployment, cloud resource, real WeChat authentication, phone/SMS integration, payment integration, or real user data was used. The only runtime dependencies exercised were loopback development servers, a loopback PostgreSQL container, Mock Auth/Guest identity, and synthetic deterministic test fixtures.

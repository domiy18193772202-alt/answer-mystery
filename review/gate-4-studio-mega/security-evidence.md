# Gate 4 Studio MEGA security evidence

## Studio authentication and authorization

- The Mock Studio Admin can be created only when the server environment is development/test and the explicit mock switch is enabled.
- A production environment fails closed even if the mock switch is set; the boundary test rejects the session before persistence is called.
- The browser never chooses its user ID or role. The server creates the development principal and resolves permissions from database-backed admin/session rows.
- Session tokens are random 256-bit values, stored only as SHA-256 hashes, and returned in HttpOnly, SameSite=Strict cookies. This is token hashing, not HMAC.
- RBAC includes Owner, Admin, Editor, Analyst, Finance, and Support permission sets. Commands require the exact named permission on the server.

## Mutation boundary

- Every Studio mutation authenticates the session, performs RBAC, checks the exact configured Origin, enforces JSON content type and a 128 KiB limit, and parses a strict Zod discriminated union.
- Unknown fields—including client-supplied role, publication version, or authority state—are rejected.
- Optimistic revision mismatch produces `EDIT_CONFLICT`; stale browser input remains present for recovery.
- Response caching is `private, no-store` for authenticated state.
- Browser components do not import PostgreSQL, Drizzle, `DATABASE_URL`, or raw credentials and do not use `dangerouslySetInnerHTML`.
- Asset metadata accepts bounded URL schemes but the server does not fetch author-supplied remote URLs.

## Draft and publication isolation

- Draft is readable only through authenticated Studio state/preview services.
- The Client endpoint reads immutable published tuples only.
- `?draft=1` intentionally returns HTTP 403 `draft_access_denied`; a non-numeric version selector returns HTTP 400.
- The publication API creates version numbers and authority metadata on the server.
- Database triggers reject mutation of published version and audit rows.
- Unversioned current publication reads use `no-store`; only explicit immutable `?version=N` reads receive durable public immutable caching.

## Audit sanitation

Audit entries include actor, action, entity type/ID, before/after, reason, and time. Application and persistence layers both sanitize recursive secret-shaped fields; string and URL sanitation removes userinfo, authorization values, database credentials, and sensitive query parameters including token, access token, auth, credential, signature, key, password, secret, session, cookie, and digest forms. Author-supplied Asset URLs with userinfo are rejected. Persisted-audit tests prove the original values are absent. Audit rows remain append-only.

## Secret and prohibited-path scan

The changed/untracked text source set was scanned for OpenAI-style keys, AWS access keys, private-key headers, MongoDB/PostgreSQL credential URLs, API keys, and assigned secret literals.

Result: no real credential or private key was found. One match is the deliberate string `gate4-integration-only-hmac-secret-at-least-32-bytes` inside a PostgreSQL integration test. It is deterministic test data, is not used by either running app configuration, and grants no access to any service.

The review package excludes `.git`, `node_modules`, `.next`, `dist`, `coverage`, `.env*`, database volumes, browser profiles, temporary packaging paths, and earlier review ZIP files.

## External-service boundary

| Capability                 | Connected |
| -------------------------- | --------- |
| Real WeChat authentication | No        |
| Real phone/SMS             | No        |
| Real payment               | No        |
| Real user data             | No        |
| Cloud resource             | No        |
| Production deployment      | No        |

Mock Auth and generated Guest/attempt data are local/test-only.

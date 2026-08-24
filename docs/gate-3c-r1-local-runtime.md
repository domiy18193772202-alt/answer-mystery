# Gate 3C-R1 local runtime boundary

Gate 3C-R1 introduced the Guest Session, server-authoritative attempt/result, development Mock
Auth, and atomic Guest → User claim boundaries. Gate 3C MEGA now keeps the R1 in-memory adapter only
as a deterministic contract-parity test/local option; the durable review runtime uses PostgreSQL.

The authoritative operational guide is [gate-3c-postgres-runtime.md](./gate-3c-postgres-runtime.md).

## Compatibility boundary

- `ANSWER_MYSTERY_PERSISTENCE_PROVIDER=memory` selects the in-memory adapter outside production.
- Production rejects the memory provider. There is no database-outage fallback to memory.
- `resetServerRuntimeForTests()` remains synchronous and is valid only for the memory runtime.
- `closeServerRuntimeForTests()` closes a PostgreSQL test runtime without truncating data.
- The in-memory adapter implements the same repository contracts, including durable-auth-session
  records, row-lock method semantics under its serialized unit of work, archive projections, and
  retention primitives.

## Security boundary retained from R1

Guest and development Mock Auth tokens remain opaque 256-bit bearer values. Only HMAC-SHA-256
digests and key versions are stored. Raw credentials travel only in branded host-only `HttpOnly`,
`SameSite=Lax`, `Path=/` cookies; production cookies are always `Secure`.

Every state-changing JSON route requires the explicitly configured application origin, a real
`application/json` media type (parameters such as `charset=utf-8` are allowed), a 4 KiB body limit,
and an exact field allowlist. Owner IDs, result values, snapshots, and raw Guest tokens are never
accepted as client authority.

Anonymous rate subjects are never global and never logged raw. Development/test browser contexts
use a random session-scoped client identifier that is converted to a server-keyed HMAC. Production
requires a separate HMAC key plus an explicit trusted proxy that replaces a single `x-real-ip`
header; the application ignores `X-Forwarded-For` and fails closed when the trusted subject is
unavailable. The current limiter remains process-local rather than distributed.

Mock Auth remains development/test-only. It creates synthetic local `User`,
`AuthIdentity(provider=mock)`, and hashed `AuthSessionCredential` rows. It is not WeChat, phone,
SMS, OAuth, or a production account system.

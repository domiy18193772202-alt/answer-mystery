# Security and integrity review

Scope is local candidate code and synthetic PostgreSQL/HTTP tests, not a production penetration test or external security certification.

| Boundary        | Implementation and verification                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| Identity / IDOR | Session-derived owner, retained claim authority; cross-user profile/order/share-source/claim cases reject           |
| Mutation origin | Exact configured Origin; lookalike, hostile, null and absent values reject                                          |
| JSON            | Exact JSON media type with optional UTF-8; text/plain, application/jsonx and GBK reject                             |
| Private cache   | Private no-store and Vary Cookie on profile/history/ledger/rights/order responses                                   |
| Public share    | Cryptographic opaque code, strict field allowlist, safe asset URL validation, no private result/profile payload     |
| Payment         | Server price and snapshot, signed bounded callback, subject/amount/currency/transaction comparison, atomic grant    |
| Ledger          | Owner locks, idempotency/source uniqueness, nonnegative database guard, immutable rows, one exact reversal          |
| Referral        | First direct attribution, old-user/self protections, durable completion+claim qualification, rule cap, replay tests |
| Access          | Server resolver, exclusive expiry and immediate revocation, production local-only exclusion                         |
| Studio          | Stored active actor/role, command allowlist, reason, confirmation, revision lock, immutable audit                   |
| Analytics       | View-only client allowlist, server critical facts, no arbitrary secret/answer metadata, dedupe                      |
| Persistence     | Composed transactions, retries for serialization/deadlock, unique-conflict mapping, explicit unavailable errors     |

Raw SQL integration checks reject immutable profile/source/share/ledger edits and invalid owner/source/order/payment/grant relationships. Concurrency tests exercise earns, redemptions, identical order creation, payment callbacks and qualification replays. Injected grant failure proves rollback instead of a partial paid/spent state.

The existing in-process rate limiter is reused for private mutations and public-share probes. This is not claimed to be a distributed production anti-abuse system. No credential, signature, connection URL/password, private browser storage or real user data is included in public share responses or review evidence.

Engine, canonical ResultSnapshot, publication and claim core contracts remain unchanged and have regression coverage. New access checks apply to new attempts; historical pinned result semantics remain intact. No raw SQL import/publish bypass was introduced.

## Outstanding operational boundaries

Real auth/payment adapters, production deployment, distributed rate-limit capacity, analytics retention/deletion policy and live-user privacy operations remain separately gated. The local provider and synthetic seed are not production-ready commerce configuration. Human visual acceptance and native keyboard proof are separate from these security checks.

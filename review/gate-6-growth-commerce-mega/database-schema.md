# Database schema

Two new migrations, twelve new tables. Final local root and browser-review databases each have 48 public tables, 37 distinct triggers and 9 applied migrations. See `logs/database-check-final.log` and `logs/database-browser-truth.log`.

| New table             | Purpose and integrity boundary                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| profile_snapshots     | Owner XOR guest owner, immutable JSON read model, unique owner/source fingerprint                          |
| profile_sources       | Profile/result composite key; canonical owned completed-result guard; immutable                            |
| share_links           | Random unique public code, owner-scoped request key, strict immutable public snapshot                      |
| referral_attributions | First visitor/user attribution, direct source share, qualification and ownership checks                    |
| reward_rules          | Stored active window, amount, cap, revision                                                                |
| reward_ledger         | Signed append-only entries, owner/request/source uniqueness, nonnegative balance and exact reversal guards |
| products              | Typed grants, integer cents, availability and local-only flag, revision                                    |
| offers                | Product foreign key, time-bounded configured price, revision                                               |
| orders                | Buyer/request uniqueness, immutable price/product snapshot, legal state transitions                        |
| payment_attempts      | Unique order/provider transaction, retained audit and paid-order guard                                     |
| entitlements          | Owner/product/source constraints, grant uniqueness, expiration and one-way revocation                      |
| analytics_events      | Strict first-party event schema, dedupe key, internal insertion sequence                                   |

Foreign keys reuse the existing users, anonymous identities, attempts, result snapshots and Studio data. Migrations add no parallel user/attempt/publication store. Owner and foreign-key checks are enforced both in services and, where required, PostgreSQL guards.

Migration 0007 creates normalized tables, indexes and checks. Migration 0008 adds the internal analytics sequence and 11 triggers for ledger, profiles, shares, orders, payments, grants and referrals. These hand-written function/trigger bodies live in versioned migration SQL; Drizzle snapshots represent the structural model, not a substitute for running those guards.

`db:check` was extended to require all new tables and triggers, retaining every baseline requirement. Legacy integration assertions now expect 48/37; their historical behavioral assertions remain present.

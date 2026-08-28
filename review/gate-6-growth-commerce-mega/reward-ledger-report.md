# Noncash energy ledger

Energy is a nonwithdrawable product balance, never a cash liability. Balance is computed from append-only signed entries. Stored rule amount/cap/window controls referral reward; the Client reads the rule instead of promising a hard-coded award. The review seed happens to configure 10 energy, a cap of 100 and a report redemption cost of 5.

Every mutation has owner authority, unique idempotency/source keys and owner locking. PostgreSQL repeats nonnegative-balance and qualified-referral checks. Corrections append an exact REVERSAL with the original entry reference; historical rows cannot be updated/deleted, and duplicate/cross-owner/reversal-of-reversal requests fail.

## Observed journey E

- Zero balance redemption: visible insufficient-energy alert; no spend or grant persisted.
- Qualified direct invitation: +10 EARN once.
- Report-position redemption: -5 SPEND plus one entitlement in one transaction.
- Refresh: balance 5, exactly two ledger entries, report position unlocked. The owned-product UI removes a further redemption CTA.

Concurrent/replayed requests are verified by service/HTTP integration, including two competing redemptions and injected entitlement persistence failure. The browser refresh proves persisted state; it is not described as a raw HTTP concurrency harness.

Rule edits were tested in Studio and restored to cap 100. They do not rewrite prior ledger entries. Non-referral event names reserve future domain vocabulary; automatic purchase/binding/gift rewards are not enabled or claimed.

Evidence: insufficient-balance, invitation-earned and redeemed-ledger screenshots; `logs/database-browser-truth.log` confirms one EARN +10 and one SPEND -5; integration log contains the concurrency and rollback tests.

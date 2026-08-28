# Gate 6 — Growth, Commerce and Operations contracts

This document describes the local Gate 6 candidate on `codex/v1-gate6-growth-commerce`, based on commit `29f7c50b5b898c787c87e2f3ddd8dba4a0ca1260`. It does not authorize deployment, real payment, or production data changes. Review evidence is in `review/gate-6-growth-commerce-mega/`.

## Authority and transactions

The existing published runtime, Personality Engine, canonical ResultSnapshot, version binding and Guest → User claim remain authoritative. The new services consume their records; they do not rescore historical answers or replace publication rules. Growth uses the existing PostgreSQL identity and Studio repositories inside a composed `GrowthUnitOfWork`.

Client routes derive the owner from the existing authenticated/guest session resolver. Request bodies cannot supply a trusted owner, price, entitlement or payment result. Mutations require the exact configured Origin and JSON content type. Private responses use `private, no-store` and `Vary: Cookie`. Invalid/expired credentials retain explicit error states; they are not silently treated as a new guest.

Attempt/claim transactions finish through their existing services. Growth lifecycle processing subsequently reconciles those durable facts, with unique event/reward keys. A growth failure is retryable and cannot rewrite the canonical result or claim. This is not a new distributed outbox: retries and subsequent reconciliation recover local growth side effects, and no automatic remote-delivery guarantee is claimed.

## Stage Profile V1

The source is one canonical, completed ResultSnapshot per owned attempt. Only global dimension entries with `measured=true` and positive coverage contribute; missing values stay `null`, not an invented neutral score. Each valid completed-result observation has equal weight. Means and deltas round to two decimal places. Local world dimensions and character labels do not enter the global mean.

Profiles include counts, source result IDs, a deterministic source fingerprint, world distribution and up to twelve recent identities. Persisted profiles and source rows are immutable. The same owner/source fingerprint reuses an existing snapshot. An empty history returns an empty representation without inserting a fake profile.

| Confidence      | Deterministic rule                                                                  |
| --------------- | ----------------------------------------------------------------------------------- |
| LOW_OBSERVATION | Fallback, including a first completed result                                        |
| GROWING         | At least 2 completed results and 8 valid dimension observations                     |
| MULTI_WORLD     | At least 3 results, 2 worlds and 16 dimension observations                          |
| ESTABLISHED     | At least 8 results, 3 worlds and at least 4 observations for every global dimension |

The strongest satisfied rule wins. These are product coverage labels, not statistical confidence intervals or psychological diagnoses. Trend compares the latest three results with the preceding three, only when the latest six span at least two UTC dates and all six measured that dimension. Otherwise its delta is `null` and the Client explains the missing history.

## Sharing and direct referral

Share kinds are WORLD, RESULT, IDENTITY and PRODUCT (the Answer Mystery entry, not an individual sale SKU). A share has a cryptographically random 32-byte, 43-character base64url public code. Public output is restricted to schema version, kind, brand, world name/slug, test slug, identity name, description, safe image URL and CTA. Private owner/result/attempt IDs, raw answers, vectors and credentials never form that DTO.

First eligible direct attribution wins. Existing registered accounts, guests with prior completed history, self-invites, conflicting inviters and replay cannot earn another referral. Qualification requires a new user's actual post-attribution attempt completion and successful account claim. A guest inviter can save later; reconciliation resolves the legitimate claimed identity. There are no tiers, commissions, downstream rewards or withdrawal.

## Noncash energy ledger

Balance is the sum of append-only signed ledger entries. Owner row locks, idempotency keys, source uniqueness and PostgreSQL guards enforce nonnegative balances and prevent duplicate credit/spend. Corrections use an exact opposite REVERSAL referencing the original entry, never update/delete history. A reversal cannot be reversed or applied twice.

Only the active, time-valid REFERRAL_QUALIFIED rule is executable in this version. Amount and per-inviter qualification cap come from stored configuration. Other event names reserve a contract but are not advertised as automatic rewards. Disabled or capped qualifications do not later receive retroactive rewards. Redemption spends energy and grants its entitlement in one transaction; either both persist or neither does.

## Commerce and payment boundary

Products support TEST_ACCESS, REPORT_ACCESS, MEMBERSHIP and BUNDLE, with explicit grant specs. Prices are integer CNY cents. Offers supply an active, time-bounded server price. Orders freeze the product/rights and selected price at creation; later configuration does not change them. Creation is idempotent per buyer/request and expires after 30 minutes.

```mermaid
stateDiagram-v2
    CREATED --> PENDING_PAYMENT
    CREATED --> CANCELLED
    CREATED --> EXPIRED
    PENDING_PAYMENT --> PAID
    PENDING_PAYMENT --> CANCELLED
    PENDING_PAYMENT --> EXPIRED
    PAID --> REFUNDED
```

MockPayment is a server adapter, not a payment processor. It requires a local secret of at least 32 bytes and cannot be constructed in production. Callbacks use HMAC-SHA256 over the exact body, constant-time signature comparison and strict fields. The transaction checks order, buyer, currency, amount and provider transaction, then atomically marks paid, completes the payment attempt, grants rights and records events. Replays return the same outcome. The browser never supplies a success flag.

The application-level local refund command requires a stored authorized Studio actor, confirmation and reason; it revokes the order's grants and records an audit. It does not send money and is not a deployed refund facility. No real provider, recurring charge, automatic renewal or real priced content is enabled here.

## Unified access

The resolver evaluates FREE access, direct active grants, configured membership inclusion and campaign grants. Expiry is exclusive; revocation takes effect immediately. Unknown TEST_ACCESS resources with no matching active commercial product remain free, preserving the six existing worlds. New attempts consult this resolver; historical pinned attempts/results remain readable. Local-only products and their grants are excluded in production.

The local review catalog contains a report-position placeholder and a 30-day membership. The placeholder explicitly says formal report content is not available. It demonstrates the resolver, not fabricated paid analysis. Membership does not renew itself.

## Analytics and privacy

`packages/domain/src/growth/analytics.ts` defines 24 event names. Only eight view events may come from the Client: landing_view, world_list_view, world_view, result_viewed, save_archive_cta_viewed, profile_viewed, collection_viewed and offer_viewed. Completion, claim, referral, ledger, payment and grant events are server-derived. Event payloads have no arbitrary metadata or answer/secret fields. Database insertion sequence breaks equal-time ordering ties internally and is excluded from public/domain DTOs.

Funnels require ordered steps for the same canonical identity; claimed guest aliases merge into that identity. The sharing funnel additionally requires the same share. Its first displayed share_created figure counts created links, while downstream steps count distinct share/recipient subjects; it is not a same-denominator conversion stage. Save conversion uses eligible save-CTA subjects; referral conversion uses share-open subjects. Empty conversion denominators return `null` / “样本不足”.

New/returning users are registered subjects by observed UTC activity days, including claimed guest history. A return at the end of the exploration funnel additionally requires completion of that ordered funnel and activity on a later day. These are retention foundations, not a D1/D7 cohort warehouse. Small-sample percentages are not business-growth claims.

## Studio and operational boundaries

Stored active roles owner/admin/finance/analyst may read operations; owner/admin/finance may write configuration. Editor/support, disabled actors and forged role claims are rejected. Product, Offer and RewardRule writes require explicit confirmation, a reason, expected revision and an append-only before/after audit. Historical orders, results and ledger entries do not change with configuration.

Studio exposes aggregate profiles, funnels, noncash ledger totals, catalog and redacted order summaries; it does not expose user vectors or answer histories. Its analytics route alone has a mobile read-only layout. Other authoring pages retain the existing desktop guard.

The existing in-memory/auth mock behavior remains local/test-only. Gate 6 review runs on dedicated loopback PostgreSQL; there is no production fallback to an in-memory growth database. Production rollout would separately require approved auth/payment providers, operational monitoring, retention/deletion policy, abuse controls and capacity review. None is activated by this candidate.

## Reproduction

Use the normal workspace installation and existing database migration scripts. For this review, `scripts/gate-6/run-local.ps1` verifies the dedicated labelled container and loopback port before reading locally generated credentials. Its migrate, check, integration, gate6, seed, client, invitee and studio actions never target a production host. Review bootstrap is an explicit synthetic-data operation, excluded from the default test suite.

Run `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, the helper's integration action, `pnpm build`, `pnpm format:check` and `git diff --check`. Follow the browser report for the separate real-browser acceptance steps. A successful build or automated self-review is not human visual approval or native keyboard proof.

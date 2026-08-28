# Architecture review

Formal contract: `docs/gate-6-growth-commerce.md`. This candidate extends existing workspace packages; it does not add a framework or external dependency.

| Layer                            | Gate 6 responsibility                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| domain/growth                    | Owner, profile, public share, referral, ledger, product/order/payment/grant, analytics contracts                                           |
| schemas/growth                   | Strict public/input validation and configuration commands                                                                                  |
| application                      | StageProfileService, SharingService, GrowthLifecycleService, RewardLedgerService, CommerceService, AccessResolver, GrowthOperationsService |
| database/postgres                | 12 relational tables, composed identity/Studio unit of work, locks, repositories, constraints                                              |
| analytics / payments / referrals | Existing placeholder packages receive deterministic analytics, local signed payment and direct-referral helpers                            |
| Client                           | Actual fetch-driven profile, collection, public share, energy, offer, checkout and entitlement experiences                                 |
| Studio                           | Existing shell plus growth, commerce, analytics and profile-aggregate views; real validated forms and audit                                |

Core freeze review: no Personality Engine source, canonical snapshot contract, publication service or claim service is rewritten. Existing completion/start/claim HTTP entry points gain access checks or post-transaction lifecycle reconciliation. They retain authority and version pinning.

The profile is a derived immutable read model. It never writes back a new score to historical ResultSnapshots. Product configuration is independent of published content. Orders freeze a product/price snapshot; grants are derived from server-verified payment or atomic energy redemption.

PostgreSQL is the tested runtime, including concurrency. Client-only flags, localStorage balances, fake order arrays and browser-generated payment success are not authorities. API failures remain visible and recoverable.

Performance boundary: current operations aggregation reads first-party records in the application; this is a local foundation, not a claim of production-scale analytics capacity. No new bitmap asset was added; approved WebP art and the four-item navigation remain in use.

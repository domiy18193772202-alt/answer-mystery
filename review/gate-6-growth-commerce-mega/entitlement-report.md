# Entitlement and access resolver

Entitlements are durable, owner-bound records with product, resource type/id, source, start, expiry and optional revocation. Unique source/spec keys prevent duplicate grants. PostgreSQL verifies order/energy source ownership and that the grant belongs to the relevant product snapshot.

One resolver handles FREE access, direct entitlements, configured membership inclusion and campaign-sourced rights. It evaluates actual server time: expiry is exclusive and revocation immediate. Local-only products/grants are invisible in production. No Client localStorage/boolean is treated as access authority.

All six existing tests remain free without new purchase requirements. A configured gated test is covered by integration tests through the same new-attempt route; historical pinned attempts/results do not become rewritten or hidden. Generic runtime behavior is not forked by world.

The local report-position placeholder shows either locked or unlocked using this resolver, while clearly stating that actual deep-report content is not available. The membership fixture lasts 30 days and can include configured products. There is no auto-renewal, fabricated paid report or hidden account charge.

Browser: +10 invitation reward → -5 redemption → one report grant, then a paid local order → one membership grant. Refresh retained both. Owned/direct and membership-included product states suppress unnecessary purchase/redemption actions. PostgreSQL tests cover source uniqueness, refund revocation, membership inclusion, exact expiry, ownership mismatch and transaction rollback.

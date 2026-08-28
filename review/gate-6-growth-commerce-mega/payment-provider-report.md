# Payment provider boundary

The only implemented provider is local MockPayment. It is constructed server-side, requires a secret of at least 32 bytes and is rejected in production. It does not contact a bank, WeChat, Alipay or any external payment processor. No real merchant key or transaction was used.

`PaymentProvider` returns and verifies an exact-body HMAC-SHA256 callback. Verification checks signature format/length, bounded JSON, exact fields, integer amount and provider identity. The application then checks order, buyer, currency, amount and provider transaction against stored server records. A browser success flag, a client price and an unsigned callback cannot grant an entitlement.

PENDING_PAYMENT → PAID, COMPLETED payment, entitlement grants and corresponding critical events are committed in the same database transaction. Replayed completed callbacks return the stored outcome. A failed grant rolls back payment/order/event changes together.

Tests include wrong signature, malformed/oversized callback, changed amount/currency/buyer/provider transaction, cross-user payment, concurrent callbacks and injected persistence failure. Browser proof uses the server-backed pay button and repeated verification, followed by a database count of exactly one completed payment and one order grant.

The domain adapter is an extension boundary, not a claim that a real provider can simply be switched on without further implementation and approval. Real settlement, reconciliation, merchant onboarding, consumer refund processing and automatic renewal remain out of scope. The local refund application command only changes local mock order/entitlement/audit state.

REAL_PAYMENT_EXECUTED=NO

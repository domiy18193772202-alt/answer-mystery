# Commerce foundation

Product, Offer, Order, PaymentAttempt and Entitlement are stored relationally. Product types cover tests, report access, membership and bundles; availability is explicit. The six current worlds have no active paid requirement and remain free. The optional review catalog is local-only and visibly marked as a noncharging exercise.

Server price is integer CNY cents. An active time-valid Offer may replace the product price. The order snapshots the product, rights and chosen price; the browser cannot send price/owner/rights fields. Order creation is buyer/request-idempotent and conflicting payload replay fails. Orders expire 30 minutes after creation.

Allowed state transitions: CREATED → PENDING_PAYMENT/CANCELLED/EXPIRED; PENDING_PAYMENT → PAID/CANCELLED/EXPIRED; PAID → REFUNDED. Terminal states cannot be resurrected. PostgreSQL guards retain the immutable order snapshot.

## Actual browser journey D

The early 5900-cent membership order became EXPIRED during a long review pause. It has no paid timestamp, payment row or entitlement. A submitted command or HTTP log was not accepted as success evidence.

A new 5900-cent order completed the local signed payment path. Checkout showed 已完成 and the account showed a 30-day membership. Repeating “再次核验付款结果” and refreshing preserved one order/payment/grant outcome. Final SQL confirms one payment row and one order entitlement for that paid order. The separate energy-redemption report grant makes two active account entitlements in total.

The report-position review product costs 390 cents or 5 energy and is membership-included. The review Offer price is also 390 cents; a separate integration fixture uses another price to test server Offer authority. Neither is a proposed production price.

Integration verifies price injection, edited-price historical snapshots, eight concurrent identical creations/payments, callback replay, expiration/cancellation, illegal transitions, ownership, refund revocation and atomic rollback on grant failure. Evidence: `logs/full-integration.log`, checkout/benefits screenshots and `logs/database-browser-truth.log`.

# First-party analytics and retention

The domain defines 24 event names. Eight strictly validated view events are accepted from Client: landing_view, world_list_view, world_view, result_viewed, save_archive_cta_viewed, profile_viewed, collection_viewed and offer_viewed. Critical completion, claim, share qualification, ledger, payment and grant events are recorded from server facts. Unknown fields, secrets and forged critical event names fail validation.

Events carry only the named owner/context references required for first-party aggregation; there is no arbitrary metadata, raw answers, complete profile vector, phone/email or credential payload. The internal database insertion sequence orders equal-time events and is not leaked as a domain/public field.

## Definitions

The exploration funnel counts ordered steps for the same canonical visitor/account, merging a guest's history through legitimate claims. It does not join different visitors to manufacture conversion. The return step requires a completed prior funnel and a later UTC activity day.

The sharing funnel additionally uses the same share/subject key. The displayed share_created number counts links; downstream steps count distinct share/recipient histories, so that first figure is not a recipient conversion denominator. Effective referral conversion is qualified histories divided by eligible ordered opens. Save conversion is ordered claimed subjects divided by ordered save-CTA subjects. Empty denominators display “样本不足”.

New/returning-user cards describe registered subjects by first observed and cross-day UTC activity, including guest history. They are not calendar registration counts and do not pretend to provide D1/D7 cohort analysis. Mean completed tests and worlds use actual registered subjects with observed activity.

## Observed data

At the final Studio capture: two registered subjects with three completed tests, mean tests/worlds 1.5; Shanhai completed twice and Three Kingdoms once; one qualified referral. The UTC day boundary was crossed during review, so “today” changed from first visits to one returning subject. This is documented temporal behavior, not a fixed seed statistic.

The Client baseline `/result` path and generic result paths both emit view/save exposure events; benefits also emits offer_viewed. Real Studio funnels and aggregate counts were inspected, and invalid client events/repeated server reconciliation were exercised by unit/PostgreSQL/HTTP tests.

This local dataset is synthetic and small. Its displayed 100% conversions are arithmetic observations, not market-performance claims. No third-party analytics SDK, external tracking service or production user event was used.

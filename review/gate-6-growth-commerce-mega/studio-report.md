# Studio operations review

The existing Studio shell now opens Growth/Rewards, Commerce, Analytics and Profile Aggregates. No second admin application was introduced. Existing content authoring, publication and audit routes remain.

Stored active owner/admin/finance/analyst roles can read operations; only owner/admin/finance can configure. Editor/support, disabled users and forged role claims fail. The application rechecks the stored actor instead of trusting a browser role. Tests cover all six roles.

Product, Offer and RewardRule editors use labeled fields, explicit confirmation, required reason and expected revision. Each accepted command writes before/after/reason to the existing immutable audit log. Revision conflicts and invalid dates remain visible errors. The native dialog now has explicit accessible title/description associations.

## Actual browser operations

1. Opened actual analytics, growth, commerce and profile aggregates through the local Studio account.
2. Changed the review referral cap 100 → 101 with confirmation and reason; persisted revision advanced.
3. Entered an invalid ISO date; the error alert appeared and no new revision was saved.
4. Restored cap 100 through another confirmed write; verified both edit audit records. The final database has three SAVE_REWARD_RULE audits: one bootstrap creation and two UI edits.
5. Opened Product and Offer forms and inspected current values, grants, labels and confirmation gating; cancelled without changing prices.
6. Checked analytics at 1440×900, 1280×720, 375×812 and 320×568. A narrow fix allows only this read-only route on mobile; content editors retain the existing desktop-width requirement.

Profiles are counted as historical snapshots, not falsely presented as distinct people. Order summaries omit buyer identity; profile views show distributions, not individual vectors or answers. Environment and local noncharging-provider boundaries are visible in Studio.

The refund application command has integration coverage for roles, audit and grant revocation; there is no claim of a live financial refund button or external refund processing.

Evidence: `studio-*` and `matrix-studio-analytics-*` screenshots, final browser measurements, database audit count and full integration tests. Native Tab/Shift+Tab/Escape evidence is separately tracked and must not be inferred from dialog markup or locator actions.

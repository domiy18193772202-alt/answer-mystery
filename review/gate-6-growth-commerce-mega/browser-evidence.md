# Real-browser verification

## Environment and evidence limits

Real in-app Chromium browser against dedicated loopback Client 3106, Studio 3107 and invitee Client 3108, all using synthetic PostgreSQL data. No production account, real charge or external identity provider was used. The invitee uses `127.0.0.1` while the inviter uses `localhost`, giving independent host-cookie authority in the same browser. It is not a separate browser process/profile.

Screenshots are actual browser captures, not generated design references. `browser-measurements.json` records DOM viewport dimensions, horizontal overflow, controls and visible navigation. A full-page image can be taller than its viewport and show a fixed bar at the capture position; bottom-clearance checks use ordinary viewport screenshots instead. Image width can exclude the scrollbar, while the manifest viewport uses the actual DOM width. The browser returned JPEG bytes; filenames were corrected to `.jpg` without recompression or changing any image bytes.

## Journeys

| Journey                                 | Actual outcome                                                                                                                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A: Guest → result → save                | Completed twelve Three Kingdoms questions, resumed after six, saw full 刘备 81.9% before account save; saved result and one-world archive survived refresh                             |
| B: Second world → profile               | Completed twelve Shanhai questions on the same account, obtained 九尾听心者 85.4%; profile/collection accumulated two real worlds and identities without changing the first result     |
| C: Share → new guest → save → reward    | Safe result share opened under independent host cookies; invitee completed twelve Shanhai questions, saw 玄龟镇渊者 86%, then saved; inviter earned +10 once, not before save          |
| D: Order → local signed payment → grant | The old paused order expired without a grant; a new 5900-cent order became paid with one payment and one order entitlement; repeated verification and refresh did not duplicate either |
| E: Energy → redemption → grant          | Zero-balance attempt failed visibly; after earning +10, a -5 redemption granted report-position access; refreshed balance remained 5 with exactly two ledger entries                   |

Actual UI actions are recorded in `browser-journey.json`; database counts in `logs/database-browser-truth.log` corroborate paid/expired state, one qualified referral and +10/-5 ledger entries. Tests separately cover forged/replayed/concurrent requests; those are not mislabeled as manual browser journeys.

## Four-size matrix

Each row has captures at **1440×900, 1280×720, 375×812 and 320×568**, for 48 matrix captures.

| Page             | Route / state                                        | Horizontal overflow / clipped horizontal controls |
| ---------------- | ---------------------------------------------------- | ------------------------------------------------- |
| Home             | `/`, two-result account                              | None                                              |
| Worlds           | `/worlds`, six actual open worlds and two completed  | None                                              |
| Collection       | `/collection`, two real identities                   | None                                              |
| Result           | `/result/shanhai-spirit`, saved result               | None                                              |
| My Mystery       | `/my-mystery`, profile plus balance 5 / two rights   | None                                              |
| Profile          | `/my-mystery/profile`, two-world profile             | None                                              |
| Reward           | `/my-mystery/energy`, two ledger entries             | None                                              |
| Commerce         | `/my-mystery/benefits`, owned products/rights/orders | None                                              |
| Offer            | `/offer/gate6-local-membership`                      | None                                              |
| Checkout         | Paid local membership order                          | None                                              |
| Share            | Opaque public result share                           | None                                              |
| Studio analytics | `/analytics`, actual aggregates                      | None                                              |

Viewport changes apply only to the selected tab. Early mismatched 1280 captures were recaptured at measured 1280 width. My/Worlds screenshots were recaptured after all account/access data finished loading. One repeated share measurement was deduplicated by final filename. The screenshot manifest corresponds to the final file bytes, not discarded captures.

## Layout corrections and checks

- Studio's previous desktop guard hid analytics at mobile widths. Only the read-only analytics route now renders below 900px; authoring restrictions are preserved. The final two mobile analytics captures show real stats and tables.
- At 320×568, the My page's final exploration CTA ends at y=319.30 while the visible bottom nav begins at y=496. The page frame reserves 104px at the bottom. Safe-area CSS remains in place; this desktop browser has zero physical device inset, so no real-device notch claim is made.
- The 320px checkout viewport capture shows its three final actions inside the viewport and no bottom navigation overlay.
- Self-review found clipped Studio configuration footer buttons from a negative sticky offset. The operations dialog was given bounded width/padding and bottom=0. After a real reload, both Product and Offer dialogs were remeasured at 1440×900 and 1280×720: all footer buttons fit inside the dialog and viewport. Final `studio-*-editor-*` screenshots replace the earlier defective captures. See `dialog-measurements.json`.

## Accessibility and reduced motion

Native semantic buttons/links, headings, labeled form controls, current navigation state, public image descriptions, status and alert roles were inspected. Invalid Studio input and insufficient energy produced visible alert states. Native dialog accessible names were verified; its automatic close-button focus had a visible 3px outline. These facts do not prove native Tab navigation.

Reduced-motion mode was exercised from Home to Worlds. The browser reported `prefers-reduced-motion: reduce=true`; the explicit reduced mode retained visible content and measured 0.001s animations/transitions. No operating-system setting was changed. See `reduced-motion.json` and the reduced-mode screenshot.

The automated browser attempt did not establish native keyboard proof. Final native keyboard acceptance was subsequently completed manually by the human reviewer in a real local Chrome window: visible focus, Tab, Shift+Tab, focus movement and Enter navigation passed; no focus trap was observed. Escape was not applicable to the tested path. See `keyboard-tab-evidence.md`.

## Runtime and self-review

The final stable Client/Studio warning/error arrays were empty in `browser-console-final.json`. Earlier editing sessions included HMR reload warnings and explicitly recovered expired-session states; this is not a claim that the entire development log was error-free. During production-build restart, an old tab reached an unsupported error-page URL. A new tab to the authorized local Studio restored normal checks; no browser or network security setting was changed.

Visual self-review included desktop My/Studio, mobile Home/My/Commerce/Share/Checkout and corrected configuration dialogs. Brand artwork, WebP assets and the four-item navigation are retained. `SELF_REVIEW` covers the inspected captures, not human approval.

```text
RESPONSIVE_MATRIX=48/48_TECHNICAL_CHECKS
HORIZONTAL_OVERFLOW=NONE_IN_MATRIX
REAL_NATIVE_TAB_VERIFIED=YES
ACCESSIBILITY=PASS_MANUAL_NATIVE_KEYBOARD
HUMAN_VISUAL_ACCEPTANCE=PASS
```

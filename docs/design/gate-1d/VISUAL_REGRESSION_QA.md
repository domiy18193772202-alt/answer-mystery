# Gate 1D — visual regression QA

Date: 2026-08-22<br>
Reference: frozen Gate 1X files in `docs/design/gate-1x/`<br>
Result: `NO_MEANINGFUL_VISUAL_DRIFT`<br>
Pixel result: `11 / 11 PIXEL_EXACT`

Gate 1X human visual acceptance is the user-provided locked baseline. Gate 1D did not perform a redesign and does not replace the required human technical review.

## Method

- The pre-existing Gate 1X PNGs were read in place and were not copied or changed.
- The post-refactor production build was opened in the selected in-app browser.
- The same commanded viewports and frozen UI states were recaptured.
- `build-visual-regression.py` compared equal-size RGB pixels, SHA-256 hashes, changed-pixel counts, mean absolute channel delta, and difference bounds.
- Client and Studio side-by-side overview boards were then inspected directly.

Transient pointer/scrollbar hover state was removed before the final deterministic captures. The final result is stronger than the Gate requirement: every current PNG has the same dimensions, SHA-256, and RGB pixels as its Gate 1X reference.

## Required comparison set

| Surface | Screenshot | Dimensions | SHA-256 match | Changed pixels |
| --- | --- | ---: | --- | ---: |
| Client | `01-client-home-mobile.png` | 375 × 812 | Yes | 0 |
| Client | `03-client-question-mobile.png` | 375 × 812 | Yes | 0 |
| Client | `04-client-result-mobile.png` | 375 × 812 | Yes | 0 |
| Client | `05-client-my-mystery-mobile.png` | 375 × 812 | Yes | 0 |
| Client | `07-client-home-desktop.png` | 1425 × 891 | Yes | 0 |
| Client | `08-client-result-desktop.png` | 1425 × 891 | Yes | 0 |
| Studio | `09-studio-overview-1440.png` | 1440 × 900 | Yes | 0 |
| Studio | `10-studio-editor-1440.png` | 1425 × 891 | Yes | 0 |
| Studio | `11-studio-character-1440.png` | 1425 × 891 | Yes | 0 |
| Studio | `12-studio-simulator-1440.png` | 1425 × 891 | Yes | 0 |
| Studio | `13-studio-editor-1024.png` | 1009 × 757 | Yes | 0 |

The commanded browser viewports were 390 × 844 and 1440 × 900 for Client, plus 1440 × 900 and 1024 × 768 for Studio. The browser screenshot surface excludes scrollbar chrome, which accounts for the stored content dimensions above.

## Visual self-review

The final overview boards show no layout shift, font-hierarchy change, spacing change, color drift, missing asset, or responsive break:

- `client-visual-regression-overview.png`
- `studio-visual-regression-overview.png`

The approved Echo Threshold world imagery and Luminous Relief identity asset are unchanged. Home, selected Question state, Result chapter handoff, My Mystery composition, desktop Client hierarchy, Studio Overview, all three Studio workbenches, and the 1024 inspector drawer render identically to the locked Gate 1X references.

## Evidence inventory

- 11 current screenshots listed above;
- two compact side-by-side overview boards;
- `visual-regression-metrics.json` with full reference/current hashes and pixel metrics;
- `build-visual-regression.py` for deterministic regeneration.

No full Gate 1X evidence package was duplicated.

## Status vocabulary

- `GATE_1X_HUMAN_VISUAL_ACCEPTANCE=PASS` — supplied and frozen by the user.
- `SELF_REVIEW=PASS` — completed against the 11 deterministic reference/current pairs.
- `technical_visual_regression_status=PASS_PIXEL_EXACT`.
- `GATE_1D_HUMAN_TECHNICAL_REVIEW=PENDING`.

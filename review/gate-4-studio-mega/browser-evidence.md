# Gate 4 Studio MEGA browser evidence

## Browser and method

All interactive QA used the Codex in-app browser selected for this task. No standalone Playwright/Chromium process or alternate browser surface was used. Final console receipts came from clean tabs via the browser's captured developer logs.

The package contains 68 screenshots:

| Directory                    | Count | Purpose                                                       |
| ---------------------------- | ----: | ------------------------------------------------------------- |
| `browser/baseline`           |     5 | Gate 1C/approved Studio visual master at matched viewports    |
| `browser/live`               |    42 | End-to-end Studio states and controls                         |
| `browser/responsive`         |     4 | 1024 and 1280 responsive receipts                             |
| `browser/client`             |    12 | Gate 3C Client regression at 375 and 1440                     |
| `browser/generic-next-world` |     5 | Second-world validation, simulator, confirmation, and history |

## Studio journey coverage

The live journey covered:

1. development-only Mock Studio Admin login and Dashboard zero state;
2. canonical import and populated Dashboard;
3. World/Test lists, create dialogs, and second-world records;
4. empty/new Test editor, Question creation, Option creation, sparse weight editor;
5. publish blocker UI for an incomplete Draft;
6. canonical Test intro, Question inspector, selected choice preview, and option weights;
7. Draft V2 edit and save;
8. result template, paywall, and share previews;
9. character library, vector editor, result template, and matrix;
10. simulator configuration plus 100/1000/10000 results;
11. dimension registry, asset provenance, commercial display, and real-data zero state;
12. audit log;
13. ready/confirmation states for V1 and V2 plus immutable history;
14. two-tab revision conflict with the stale input preserved;
15. second-world zero-blocker validation, seeded simulation, atomic publish, and combined history.

## Responsive and overflow receipts

Fresh read-only DOM measurements:

| Surface              | Viewport | Document width | Client width | Horizontal overflow |
| -------------------- | -------- | -------------: | -----------: | ------------------- |
| Studio Dashboard     | 1440×900 |           1440 |         1440 | No                  |
| Studio editor        | 1280×800 |           1265 |         1265 | No                  |
| Studio editor        | 1024×768 |           1009 |         1009 | No                  |
| Studio simulator     | 1024×768 |           1009 |         1009 | No                  |
| Client home/question | 375×812  |            360 |          360 | No                  |
| Client My Mystery    | 1440×900 |           1425 |         1425 | No                  |

The 15 px difference at scrollable states is the browser's vertical scrollbar, not horizontal overflow.

## Console receipts

A fresh Studio tab exercised Dashboard, Assets, Test list/editor, above-fold result image, and Simulator after the final image-loading correction. Captured logs: 0 errors, 0 warnings.

A fresh Client tab exercised home, test intro, preflight, question 1, and desktop My Mystery. Captured logs: 0 errors, 0 warnings.

The local server logs show successful page/API requests and no runtime stack, React error, hydration warning, or LCP image warning in the final pass. The Client's initial anonymous-attempt start can return the expected 401 before the UI issues a Guest session; the subsequent retry succeeds and is not a console/runtime failure.

## Visual self-review

The approved baseline Overview at 1440×900 was compared together with the live Overview at 1440×900. The approved Test editor at 1024×768 was compared together with the live Test editor at 1024×768. The implementation preserves the restrained editorial typography, neutral workbench palette, dense hierarchy, left structure / center preview / right inspector model, and existing Gate 1B artwork.

One visible mismatch was corrected during the paired review: hidden Structure Tree controls were shrinking the question title on hover/focus at 1024 px. Controls now expand below the row without changing title width.

`SELF_REVIEW=READY_WITH_KNOWN_DEBTS`. `HUMAN_VISUAL_ACCEPTANCE=PENDING`.

## Client regression

At 375×812 the browser completed the 12-question journey, produced 刘备 at 81.9%, registered through Mock Auth, claimed/saved the result, and verified My Mystery and Collection. At 1440×900 it rechecked home and My Mystery. These are generated local QA identities/attempts, not real user data.

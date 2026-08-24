# Gate 4 Studio MEGA F1 targeted Browser Review

Review date: 2026-08-24 (Asia/Shanghai)

## Review boundary

The in-app Browser was used against local Client and Studio development servers backed only by the formal loopback PostgreSQL database and Mock Studio Admin. This is targeted technical runtime evidence and `SELF_REVIEW`; it is not `HUMAN_VISUAL_ACCEPTANCE`.

The accepted **Precision Editorial Workbench** direction was kept. No F1 redesign was performed.

## Targeted matrix

| Surface                         | Viewport / state   | Result                                                                                                                                                                                                                                                                    | Evidence                                          |
| ------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Studio overview                 | 1440×900           | No document overflow; body/document width 1440/1440; console errors 0, warnings 0.                                                                                                                                                                                        | `browser/studio-1440-overview.png`                |
| Studio Tests                    | 1280×800           | No document overflow; body/document width 1280/1280; console errors 0, warnings 0.                                                                                                                                                                                        | `browser/studio-1280-tests.png`                   |
| Generic second-World validation | 1024×768           | `shanhai-*` is READY at R18 with 0 blockers and 0 warnings; document/body width both 1009 after the native scrollbar; console errors 0, warnings 0.                                                                                                                       | `browser/studio-1024-shanhai-validation.png`      |
| Optimistic edit conflict        | 1280 wide          | Tab A advanced Three Kingdoms from R14 to R15. Tab B submitted stale R14 and received HTTP 409. Its sentinel input remained present with the explicit retained-input conflict banner; the sentinel was not persisted. Document/body width both 1265; both consoles clean. | `browser/studio-edit-conflict-retained-input.png` |
| Publication confirmation        | Local current data | Confirmation dialog opened with source-revision and publication semantics visible, then was cancelled; no publication was created by this inspection.                                                                                                                     | `browser/studio-publication-confirmation.png`     |
| Publication history             | Local current data | History displayed Shanhai V1 and Three Kingdoms V2/V1. The table uses an intentional inner horizontal scroller at constrained width; the document itself does not overflow.                                                                                               | `browser/studio-publication-history.png`          |
| Client regression               | 375×812            | Existing Client home/runtime remained readable with no document overflow; body/document width 360/360 after native scrollbar; console errors 0, warnings 0.                                                                                                               | `browser/client-375-regression.png`               |
| Client regression               | 1440×900           | Existing Client runtime remained readable with no document overflow; body/document width 1425/1425 after native scrollbar; console errors 0, warnings 0.                                                                                                                  | `browser/client-1440-regression.png`              |

## Changed-behavior receipts

- The stale editor request returned 409 and kept the local input visible, satisfying the retained-input requirement.
- Generic second-World validation remained READY after the relational guards were added.
- Publication confirmation and immutable history remained available without performing an extra publication.
- The local server log independently recorded the intentional 409 conflict, 422 Content-Type denial, 403 Draft denial, successful current/version reads, and no unhandled runtime failure.
- The Browser console contained no Gate 4-caused error or warning for the targeted pages.

## Screenshot inventory

1. `browser/studio-1440-overview.png`
2. `browser/studio-1280-tests.png`
3. `browser/studio-1024-shanhai-validation.png`
4. `browser/studio-edit-conflict-retained-input.png`
5. `browser/studio-publication-confirmation.png`
6. `browser/studio-publication-history.png`
7. `browser/client-375-regression.png`
8. `browser/client-1440-regression.png`

All eight files were opened and visually inspected after capture. The Browser viewport override was reset and all four temporary tabs created for this review were closed at the end of the session.

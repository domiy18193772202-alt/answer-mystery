# Gate 3C MEGA browser evidence

Recorded on 2026-08-23/24 against the local review runtime at `http://localhost:3100` with the PostgreSQL provider enabled. The database ran in the scoped `answer-mystery-gate3c-postgres` container on loopback port 55432. No production service, real account, or real user data was used.

## Journey evidence

| Flow                    | Observed result                                                                                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A — Fresh Guest         | Home → 三国秘境 → 12 server-saved answers → canonical result `郭嘉 75.9%`.                                                                                                                                                     |
| B — Edit                | In the authenticated retake, question 11 was revisited and changed from A to D before completion. The server result became `荀彧 78.3%`, distinct from the first result.                                                       |
| C — Resume              | Six answers were persisted, the page was refreshed at question 7, and the server restored `07 / 12` with the expected question.                                                                                                |
| D — Empty per-tab cache | A newly created browser tab, with independent per-tab session storage, resumed the same active attempt at question 7 after the intro action. The server record, not the optimistic cache, supplied progress.                   |
| E — Restart             | The Next.js process was stopped and restarted while PostgreSQL stayed running. The original Guest cookie resumed question 7. After claim, a second restart preserved the Mock Auth session, authenticated retake, and archive. |
| F — Claim               | Guest result → save → development Mock Auth registration → claim → saved state. The Guest credential was cleared/revoked by the server route.                                                                                  |
| G — My Mystery          | User A showed 1, then 2, then 3 real completed records. The final archive contained 郭嘉, 荀彧, 郭嘉 in reverse completion order.                                                                                              |
| H — Collection          | Zero-state, one identity, two identities, and a repeated identity were observed. Final aggregation: 郭嘉 ×2 and 荀彧 ×1; no fabricated locked cards appeared.                                                                  |
| I — Retake              | A claimed user started a distinct user-owned attempt through the explicit `再测一次` action. It survived a server restart.                                                                                                     |
| J — Non-Zhuge           | Browser evidence included 郭嘉 and 荀彧; it was not limited to 诸葛亮.                                                                                                                                                         |

## Isolation and authority

- Anonymous `http://127.0.0.1:3100/my-mystery` showed the honest empty archive state.
- Anonymous `http://127.0.0.1:3100/collection` showed the honest zero-identity state.
- A separate, empty PowerShell web session registered User B through Mock Auth and received HTTP 200 with `total: 0`, `attempts: []`, `totalIdentities: 0`, and `entries: []`. User B did not receive User A's three records.
- Refreshing the first result returned the same `郭嘉 75.9%` snapshot.
- Repeating the same answer vector in a later authenticated attempt reproduced `郭嘉 75.9%`, and collection count advanced to ×2.
- The browser journey produced no unexpected API failures. Initial 401 responses were the designed unauthenticated bootstrap/empty-state boundary before Guest or Auth issuance.

## Responsive and accessibility checks

- 320×812: no horizontal overflow (`scrollWidth === clientWidth`, observed CSS viewport width 305 after browser chrome/scrollbar allocation).
- 375×812: no horizontal overflow (`scrollWidth === clientWidth`, observed CSS viewport width 360).
- 1440×900: no horizontal overflow (`scrollWidth === clientWidth`, observed CSS viewport width 1425).
- Native button and radio semantics were present in the accessibility tree.
- Arrow-key interaction selected and moved within the answer radiogroup; checked and focused state were exposed.
- Save/load errors use live or alert regions in the Gate 3C UI.
- The browser reported `prefers-reduced-motion: reduce`; computed result-page motion was limited to a 1 ms animation/transition.
- Final browser console errors: 0.
- Final React/browser warnings: 0.

## Screenshots

- `browser/question-selected-375x812.png`
- `browser/resume-question-7-375x812.png`
- `browser/result-375x812.png`
- `browser/result-claimed-375x812.png`
- `browser/result-claimed-320x812.png`
- `browser/my-mystery-anonymous-375x812.png`
- `browser/my-mystery-375x812.png`
- `browser/my-mystery-two-records-375x812.png`
- `browser/my-mystery-three-records-375x812.png`
- `browser/collection-zero-375x812.png`
- `browser/collection-320x812.png`
- `browser/collection-375x812.png`
- `browser/collection-repeated-identity-375x812.png`
- `browser/result-claimed-1440x900.png`
- `browser/my-mystery-1440x900.png`
- `browser/collection-1440x900.png`

## Browser-discovered repairs

1. Replaced stale R1 copy that claimed records were memory-only and lost on server restart.
2. Added explicit attempt claim provenance to the runtime DTO so a user-owned retake no longer falsely says that a Guest → User claim occurred.
3. Allowed the loopback `127.0.0.1` host only for Next.js development resources, enabling an isolated read-only anonymous browser context while preserving the application's exact mutation Origin policy.

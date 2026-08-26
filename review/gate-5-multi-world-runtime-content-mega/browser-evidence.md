# Gate 5 F1 browser evidence

Date: 2026-08-26
Scope: targeted Client verification against the local Gate 5 review database. This is technical/runtime evidence and self-review; it is not human visual acceptance.

## Runtime used

- Canonical repository path: D:\Projects2\answer-mystery (uppercase drive letter).
- Client origin: http://localhost:3100.
- Persistence: PostgreSQL review database answer_mystery_gate5 on loopback.
- Browser: Codex in-app browser with a fresh 375 脳 812 viewport override.
- The existing review database volume was exposed through a temporary local-only PostgreSQL helper on loopback port 56599 because the historical host port was unavailable. No external or production service was used.

## Hardened lazy guest flow

The current Next development runtime produced this exact sequence after the F1 error-boundary fix:

1. POST /api/attempt/start without a guest cookie 鈫?**HTTP 401**.
2. POST /api/guest/session with {} 鈫?**HTTP 201**.
3. Retry POST /api/attempt/start 鈫?**HTTP 200**.

This is a real lazy route load, not a direct unit invocation. The recognized guest error passed the hardened Error + exact name + known code predicate. Unknown and name-only imitations remain on the safe 500 path in permanent tests.

## True 375 evidence

The five final acceptance images were programmatically reopened with System.Drawing.Image; all are exactly 375 脳 812 pixels:

| Required state         | File                                             | Pixel dimensions | Visible state        |
| ---------------------- | ------------------------------------------------ | ---------------: | -------------------- |
| Home / Explore         | screenshots/client-375-home-six-worlds.png       |        375 脳 812 | six worlds           |
| Shanhai Result         | screenshots/client-375-result-shanhai.png        |        375 脳 812 | 闈掗妇浼犺鑰? 90.3%    |
| Multi-world Collection | screenshots/client-375-collection-multiworld.png |        375 脳 812 | 4 saved identities   |
| My Mystery             | screenshots/client-375-mymystery-multiworld.png  |        375 脳 812 | 4 worlds represented |
| Greek Myth question    | screenshots/client-375-question-greek-myth.png   |        375 脳 812 | 03 / 12              |

The original capture record for these five states reports:

- window.innerWidth = 375
- window.innerHeight = 812
- devicePixelRatio = 1
- document.scrollWidth = 375
- no page-level horizontal overflow

The fresh Codex in-app browser probe also used window.innerWidth = 375, window.innerHeight = 812, and DPR 1. Its native 15 px vertical scrollbar gutter makes document.documentElement.clientWidth and scrollWidth equal 360 on vertically scrollable pages; short pages report 375. In every probed state, scrollWidth equals clientWidth, so there is no horizontal overflow. This browser-chrome difference is recorded explicitly rather than relabelled as a 375 content width.

## Touch targets

The fresh 375 probe measured representative interactive targets:

| Control                 |             Measured CSS size |
| ----------------------- | ----------------------------: |
| Wordmark/home control   |                  95.6 脳 44 px |
| Home primary CTA        |                 208 脳 60.4 px |
| Result primary CTA      |                 328 脳 60.4 px |
| Secondary CTAs          |  56 脳 60.4 px or 48 脳 60.4 px |
| World/collection cards  |                328 脳 199.1 px |
| Bottom navigation items |               84鈥?7.8 脳 65 px |
| Back control            |                    68 脳 48 px |
| Question choices        |                 328 脳 75.5 px |
| Previous / Continue     | 104 脳 60.4 px / 212 脳 60.4 px |
| Result text action      |                   328 脳 48 px |

No sampled target is smaller than the project鈥檚 44 脳 44 px minimum. Console errors and warnings were empty during the targeted journey. No shared Client UI source change was required by this audit.

## Legacy screenshot disposition

Two historical files have client-375- names but are 1264 脳 569:

- screenshots/client-375-journey2-result-shanhai.png
- screenshots/client-375-mymystery-3worlds.png

LEGACY_MISLABELED_375_SCREENSHOTS=NOT_USED_FOR_FINAL_375_ACCEPTANCE

They remain historical artifacts and are not counted among the five final 375 screenshots.

## Data boundary

The targeted Greek Myth guest journey created one additional anonymous local review attempt/result and its immutable publication binding. It did not create an account or claim, change a publication, or touch real user/production data.

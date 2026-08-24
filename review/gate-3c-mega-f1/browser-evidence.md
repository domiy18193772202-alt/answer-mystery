# Gate 3C MEGA F1 Browser Evidence

`BROWSER_REVIEW=PASS_TECHNICALLY`

`HUMAN_VISUAL_ACCEPTANCE=PENDING`

## Runtime boundary

- Origin: `http://127.0.0.1:3100`
- Client runtime: local development only
- Persistence: dedicated local PostgreSQL Docker with synthetic test data
- Browser: in-app Browser control, real DOM interaction, real keyboard events
- External authentication, SMS, payment, cloud resources, and production deployment: not used

The anonymous screenshots were captured in the initial clean Browser session before mock
registration. The authenticated APIs returned `401` and the UI rendered the anonymous archive
and empty collection states. Browser safety rules prohibit direct cookie or storage inspection,
so no cookie, local-storage, session-storage, profile, or password data was read or cleared.
A later new tab shared the authenticated browser session and therefore was not used as an
anonymous-isolation claim.

## 320 x 812 matrix

| State                | Evidence                                   |
| -------------------- | ------------------------------------------ |
| Home                 | `browser/home-320x812.png`                 |
| World entry          | `browser/world-entry-320x812.png`          |
| Question             | `browser/question-320x812.png`             |
| Question selected    | `browser/question-selected-320x812.png`    |
| Result reveal        | `browser/result-reveal-320x812.png`        |
| Result               | `browser/result-320x812.png`               |
| My Mystery anonymous | `browser/my-mystery-anonymous-320x812.png` |
| My Mystery claimed   | `browser/my-mystery-claimed-320x812.png`   |
| Collection zero      | `browser/collection-zero-320x812.png`      |
| Collection populated | `browser/collection-populated-320x812.png` |

## 375 x 812 matrix

| State                         | Evidence                                           |
| ----------------------------- | -------------------------------------------------- |
| Home                          | `browser/home-375x812.png`                         |
| World entry                   | `browser/world-entry-375x812.png`                  |
| World transition middle frame | `browser/world-transition-375x812.png`             |
| Question                      | `browser/question-375x812.png`                     |
| Question selected             | `browser/question-selected-375x812.png`            |
| Result reveal                 | `browser/result-reveal-375x812.png`                |
| Result                        | `browser/result-375x812.png`                       |
| My Mystery anonymous          | `browser/my-mystery-anonymous-375x812.png`         |
| My Mystery claimed            | `browser/my-mystery-claimed-375x812.png`           |
| Collection zero               | `browser/collection-zero-375x812.png`              |
| Collection populated          | `browser/collection-populated-375x812.png`         |
| Resume at question 7          | `browser/resume-question-7-375x812.png`            |
| Authenticated retake          | `browser/authenticated-retake-375x812.png`         |
| Two history records           | `browser/my-mystery-2-history-375x812-full.png`    |
| Three history records         | `browser/my-mystery-3-history-375x812-full.png`    |
| Repeated identity aggregate   | `browser/collection-repeated-identity-375x812.png` |

## 1440 x 900 matrix

| State                | Evidence                                    |
| -------------------- | ------------------------------------------- |
| Home                 | `browser/home-1440x900.png`                 |
| World                | `browser/world-entry-1440x900.png`          |
| Question             | `browser/question-1440x900.png`             |
| Question selected    | `browser/question-selected-1440x900.png`    |
| Result reveal        | `browser/result-reveal-1440x900.png`        |
| Result               | `browser/result-1440x900.png`               |
| My Mystery anonymous | `browser/my-mystery-anonymous-1440x900.png` |
| My Mystery claimed   | `browser/my-mystery-claimed-1440x900.png`   |
| Collection zero      | `browser/collection-zero-1440x900.png`      |
| Collection populated | `browser/collection-populated-1440x900.png` |

## Real keyboard path

The following were exercised through real Browser key input, not inferred from DOM roles:

```text
ArrowDown -> first question radio selected and focused
Space -> question radio selected
Enter -> confirm selection
Enter -> previous question
Enter -> confirm after returning
Enter -> save result to My Mystery
Enter -> open My Mystery
Enter -> start authenticated retake
Space -> open Collection
Enter / Space -> bottom-navigation route changes
```

Three complete 12-question journeys were exercised. Reload at question 7 remained on
`/test/question/7` with progress `7/12`. The claimed attempt preserved identity and score;
authenticated retakes produced two and then three independent history records. Collection
aggregated the repeated identity as `x3`.

## Runtime observations

```text
CONSOLE_WARNINGS=[]
CONSOLE_ERRORS=[]
CLIPPED_BUTTONS=0
HORIZONTAL_OVERFLOW=0
REDUCED_MOTION_CONTENT_WAIT=0
```

For ordinary scroll pages, Chromium reserved a 15px vertical scrollbar, so measured
`scrollWidth` values were `305`, `360`, and `1425` against viewports `320`, `375`, and `1440`.
No page had `scrollWidth > innerWidth`. Full-screen reveal frames measured zero overflow.

## Visual self-review

Each key screenshot was opened and inspected, not just measured. The review covered hierarchy,
balance, wrapping, breathing room, alignment, crop, button finish, motion restraint, mobile thumb
reach, empty states, and desktop composition.

```text
ONE_CHARACTER_PER_LINE=NO
CSS_MISSING=NO
PAGE_COLLAPSED_TO_NARROW_STRIP=NO
MEANINGLESS_BLACK_SCREEN=NO
FAKE_PRODUCT_CONTENT=NO
SELF_REVIEW=PASS_TECHNICALLY
HUMAN_VISUAL_ACCEPTANCE=PENDING
```

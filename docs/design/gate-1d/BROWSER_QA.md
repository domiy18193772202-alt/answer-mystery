# Gate 1D — browser QA receipt

Date: 2026-08-22<br>
Browser surface: selected in-app browser<br>
Runtime: local production builds on Client `:3000` and Studio `:3001`<br>
Status: `PASS_TECHNICALLY`

## Client end-to-end coverage

The full-motion journey passed:

`Home → World → Intro → Q1–Q4 → Reveal → Result → Save → My Mystery → Worlds`

- Reveal was observed at `/result/reveal` before Result.
- Full-motion Reveal settled in `4476ms`, within the locked 4200–6500ms range.
- Save exposed the exact state `三国身份已保存，画像完整度更新至 69%`.

The extended reduced-motion journey passed:

`Home → World → Intro → Q1–Q4 → Reveal → Result → Record → Share → Result → Save → My Mystery → Collection`

- Selection sequence: `B / C / D / A`.
- Result Record returned the same codes in the same order and the exact matching title/description text.
- Share opened `/result/share`; the non-permission placeholder message appeared; Back returned to Result with the record panel state preserved.
- Save entered My Mystery, and bottom navigation entered Collection with the unlocked `诸葛亮` identity visible.

Two additional answer-integrity cases passed through the real browser:

- `B / D / A / C` — all four codes, titles, descriptions, and ordinals exact.
- `A / C / D / B` — all four codes, titles, descriptions, and ordinals exact.

The four bottom-navigation mappings passed with exactly one `aria-current="page"` at each destination:

- `探索 → /`
- `发现 → /worlds`
- `图鉴 → /collection`
- `我的 → /my-mystery`

## Client accessibility and motion

- Q1 ArrowDown changed selection and focus from A to B.
- Focus landed on `choice-0-1`; A exposed `aria-checked="false"`, B exposed `aria-checked="true"`, and B retained the `is-selected` class.
- The computed B focus ring was `3px solid` with a `4px` offset.
- Selected state also exposed the visible text `已选择`; it was not color-only.
- The radiogroup retained its semantic role and accessible name `答案选项`.
- A separately timed reduced-motion submission reached Result in `228ms`.
- Every one of the 12 locked Client URLs exposed exactly one `h1` and one `跳到主要内容` link.
- At 390, bottom-navigation targets measured 88 × 65px and Question choices measured 343 × 75px, above the 44px touch-target floor.
- All semantic button, radio, navigation, progress, heading, and live-region assertions used the rendered browser accessibility surface.

## Client responsive matrix

Five routes were checked at every required viewport: Home, Question, Result, My Mystery, and Collection.

| Viewport | Checks | Horizontal overflow | Bottom navigation |
| --- | ---: | ---: | --- |
| 360 × 800 | 5 | 0 on every route | Present only where contracted and fully contained |
| 390 × 844 | 5 | 0 on every route | Present only where contracted and fully contained |
| 768 × 1024 | 5 | 0 on every route | Present only where contracted and fully contained |
| 1440 × 900 | 5 | 0 on every route | Present only where contracted and fully contained |

This produced 20 route/viewport layout checks. The separate all-route heading pass covered Home, all three World paths, Intro, Question, Reveal, Result, Share, My Mystery, Worlds, and Collection.

## Studio end-to-end coverage

The required journey passed:

`Overview → Editor Q1 → Editor Q2 → Scoring → Desktop Preview → Character Model → Simulator → Warning highlight`

- Q1 was the initial node; selecting Q2 updated the current-node state and Client preview.
- Q2 `决策温度` changed from `-12` to `6`; the draft status changed to `有未保存调整`.
- Preview changed from Mobile to Desktop and exposed `preview-canvas--desktop`.
- Character `社交动能` changed from `42` to `55`; the local model dirty state appeared.
- Simulation reached `Complete` using the explicit fixed Prototype data.
- W-02 became pressed, highlighted exactly `诸葛亮` and `司马懿`, and linked to Inspection Log row `PAIR-02`.
- Slider locators resolved by the accessible names `决策温度` and `社交动能`.

Studio shell interactions also passed:

- `内容` changed to `aria-expanded="false"` and its item container gained `hidden`; reopening restored both states.
- Compact navigation changed to `aria-pressed="true"`, applied `is-sidebar-compact`, produced the locked 136px sidebar, and kept document overflow at 0.

At 1024 × 768, the Test Editor Inspector passed the complete drawer contract:

- closed state: `aria-expanded="false"`, `aria-hidden="true"`, and `inert`;
- open state: `aria-expanded="true"`, `aria-hidden="false"`, `is-open`, visible scrim;
- clicking the scrim returned the Inspector to the closed state.

## Studio responsive matrix

Overview, Test Editor, Character Model, and Simulator were checked at every required desktop viewport.

| Viewport | Checks | Horizontal overflow | Editor Inspector |
| --- | ---: | ---: | --- |
| 1024 × 768 | 4 | 0 on every route | Off-canvas/inert by default; explicit drawer trigger |
| 1280 × 800 | 4 | 0 on every route | Visible joined desktop panel |
| 1440 × 900 | 4 | 0 on every route | Visible joined desktop panel |

All 12 checks also confirmed a visible Sidebar and Workspace, exactly one current Studio navigation link, and no narrow-device blocking notice at supported widths.

## Console, hydration, and font policy

- Browser console `error`, `warn`, and `warning` entries after the combined Client and Studio flows: `[]`.
- No hydration error was observed on any tested route.
- Client page-asset inspection returned `0` requests to `fonts.googleapis.com` and `0` requests to `fonts.gstatic.com`.
- No `.ttf`, `.otf`, `.woff`, or `.woff2` asset was added.

## Final local quality gates

All commands ran from `D:\Projects2\answer-mystery` after the evidence files were complete:

- `pnpm lint` — exit `0`, zero warnings allowed;
- `pnpm typecheck` — exit `0` for the root, Client, and Studio checks;
- `pnpm test` — exit `0`, 5 files / 13 tests passed;
- `pnpm build` — exit `0`, Client and Studio production builds completed;
- `git diff --check` — exit `0`.

## Browser result

- `browser_functional_status=PASS`
- `browser_responsive_status=PASS`
- `browser_accessibility_status=PASS`
- `browser_console_status=PASS_EMPTY`
- `HUMAN_TECHNICAL_REVIEW=PENDING`

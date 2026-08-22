# Gate 1X — browser QA receipt

Date: 2026-08-22<br>
Browser surface: selected in-app browser<br>
Runtime: local production build for final screenshots; development build for the initial end-to-end interaction pass<br>
Human visual acceptance: **PENDING**

## Client end-to-end flow

Full-motion journey exercised:

`Home → World → Intro → Q1–Q4 → Reveal → Result → My Mystery → Worlds`

- Reveal route was directly observed before Result.
- Full-motion Reveal settled into Result in `4479ms`, within the existing 4200–6500ms contract.
- Save produced the exact visible state `三国身份已保存，画像完整度更新至 69%`.

Extended record / share / archive journey exercised:

`Home → World → Intro → Q1–Q4 → Reveal → Result → Record → Share → Result → My Mystery → Collection`

- Extended answer sequence: `B / C / D / A`.
- Result Record emitted the same codes in the same ordinal order: `B / C / D / A`.
- Share opened `/result/share`, Back returned to Result, Save entered My Mystery, and bottom navigation entered Collection.
- Collection showed `诸葛亮`, `1 / 3`, `未揭晓身份`, and `去发现世界`.

Second answer-integrity coverage:

- Case A selection: `B / D / A / C`; record output matched all four codes and full texts.
- Case B selection: `A / C / D / B`; record output matched all four codes and full texts.

Navigation coverage:

- `探索 → /`
- `发现 → /worlds`
- `图鉴 → /collection`
- `我的 → /my-mystery`
- Every visited destination exposed exactly one bottom-navigation item with `aria-current="page"`.

Accessibility / motion coverage:

- On Q1, ArrowDown moved focus and selection from A to B; focus landed on `choice-0-1`.
- Focus outline was computed as `3px` solid focus gold.
- Reduced-motion journey settled on Result without leaving the Reveal route stuck.
- Page-asset inspection found `0` Google Fonts requests.
- Client console entries: `[]`.

## Client responsive matrix

Routes checked at every viewport: Home, Result, My Mystery, Collection.

| Viewport   |    Document overflow | Bottom navigation containment        |
| ---------- | -------------------: | ------------------------------------ |
| 360 × 800  | 0 on all four routes | inside viewport on applicable routes |
| 390 × 844  | 0 on all four routes | inside viewport on applicable routes |
| 768 × 1024 | 0 on all four routes | inside viewport on applicable routes |
| 1440 × 900 | 0 on all four routes | inside viewport on applicable routes |

## Studio end-to-end flow

Journey exercised:

`Overview → Editor Q1 → Editor Q2 → Scoring → Desktop Preview → Character Model → Simulator → Warning highlight`

- Q2 selection changed the current-node status from Q1 to Q2.
- `决策温度` scoring slider changed from `-12` to `6`; draft status changed to `有未保存调整`.
- Preview switched from Mobile to Desktop (`preview-canvas--desktop`).
- Character `社交动能` changed from `42` to `55`; High / Low / Model Health summary remained live.
- Simulation progressed to Complete using fixed prototype data.
- Clicking W-02 highlighted two distribution rows (`诸葛亮`, `司马懿`) and Inspection Log row `PAIR-02`.
- Sidebar `内容` collapsed with `aria-expanded="false"` and its items hidden; reopening restored them.
- Narrow mode set `aria-pressed="true"` and changed the Studio grid to a `136px` sidebar without overflow.
- Studio console entries: `[]`.

## Studio responsive matrix

Routes checked at every viewport: Overview, Test Editor, Character Model, Simulator.

| Viewport   |    Document overflow | Editor behavior                        |
| ---------- | -------------------: | -------------------------------------- |
| 1440 × 900 | 0 on all four routes | joined three-pane workbench            |
| 1280 × 800 | 0 on all four routes | compact desktop columns                |
| 1024 × 768 | 0 on all four routes | Structure + Canvas remain side by side |

At 1024 × 768:

- Inspector is off-canvas by default with `aria-hidden="true"`.
- `检查属性` opens a fixed 390px right drawer with a scrim.
- Open drawer remains inside the viewport and document overflow stays `0`.
- Inspector is never stacked below Structure + Canvas.

## Technical status vocabulary

- `SELF_REVIEW`: complete against the captured Before / After inputs.
- `technical_runtime_status`: checks completed with zero command failures and zero observed console entries.
- `HUMAN_VISUAL_ACCEPTANCE`: pending.

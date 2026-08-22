# 答案秘境｜Gate 1B Client Core Prototype｜Design Source

## Status and boundary

- Gate: `ANSWER_MYSTERY_GATE_1B`
- Technical status: `PASS_TECHNICALLY`
- Human visual acceptance: `PENDING`
- Locked direction: `Echo Threshold / 回响门庭`
- Locked character system: `Luminous Relief / 边光层叠半剪影`
- Logo treatment: `答案秘境` Chinese wordmark only
- Data boundary: static mock data only; no API, database, authentication, analytics, payment, or production data
- Implementation boundary: `apps/client`, `packages/ui`, and this Gate 1B review directory

## Authoritative visual inputs

| Input | Role in Gate 1B |
| --- | --- |
| `docs/design/gate-1a-f1/answer-mystery-gate-1a-f1.fig` | Echo Threshold layout, hierarchy, surface grammar, world skins, question flow, archive page, and token source |
| `docs/design/gate-1a-f1/01-home.png` through `08-design-system.png` | Locked screen and design-system references |
| `docs/design/gate-1a-f2/answer-mystery-gate-1a-f2.fig` | Luminous Relief character-system source |
| `docs/design/gate-1a-f2/09-result-reveal-silhouette-candidate.png` | Result composition reference |
| `docs/design/gate-1a-f2/10-share-result-silhouette-candidate.png` | Share-card composition source |

OpenPencil `0.13.2` was used read-only to inspect the existing `.fig` design sources through the source package's Node polyfill. The F1 source contained 1 page and 330 nodes (47 frames, 210 text nodes, 56 rectangles, 16 components). The F2 source contained 541 nodes. No design direction, logo mark, or replacement source was invented in React/CSS.

## Design-to-code mapping

| Design intent | Implementation |
| --- | --- |
| Immersive world surface | `theme-immersive`, near-black world canvas, large Tier 0 scene art, restrained borders and veil gradients |
| Long-term archive surface | `theme-archive`, warm paper surfaces, serif identity hierarchy, structured stage cards without dashboard chrome |
| World skin | One UI core with `world--sanguo`, `world--greek`, and `world--rpg` accent/image variables |
| Wordmark | Text-only `Wordmark` component; no custom logo SVG or CSS mark |
| Luminous Relief | Real Zhuge Liang Tier 1 raster with hidden facial detail, readable silhouette, fan, headwear, layered shadow, and rim light |
| Question interaction | Native buttons with radiogroup/radio semantics, text-selected state, previous/next actions, progress, focus ring, and arrow-key operation |
| Identity archive | Result save state feeds the in-memory My Mystery view and updates the visible stage message to 69% |
| Share | In-product preview plus a reproducible 1080 × 1440 PNG download and a non-network share placeholder |

## Routes implemented

- `/` — Explore / Home
- `/world/three-kingdoms` — Three Kingdoms World Entry
- `/world/greek` — Greek world skin
- `/world/rpg` — RPG world skin
- `/test/intro` — Test Intro
- `/test/question/1` — Interactive 4-question demonstration flow
- `/result/reveal` — Luminous Relief result reveal
- `/result` — Full result
- `/result/share` — Share preview and PNG save action
- `/my-mystery` — My Mystery archive
- `/worlds` — Multi-world Explore

The review query switches `?motion=full` and `?motion=reduced` force deterministic motion modes without changing the production route model.

## Code design system

`packages/ui/src/tokens.css` implements:

- semantic immersive/archive colors
- Noto Serif SC / Noto Sans SC typography stacks
- spacing scale
- radii
- borders and shadows
- mobile and 12-column desktop grid documentation
- 360 / 768 / 1200 / 1440 breakpoint tokens
- motion durations and easing
- z-index layers
- separate dark- and light-surface world accents

`packages/ui/src/index.tsx` exports:

- `Wordmark`
- `BottomNavigation`
- `WorldCard`
- `WorldHero`
- `TestMeta`
- `QuestionCard`
- `ChoiceButton`
- `Progress`
- `IdentityHero`
- `TraitRow`
- `StageCard`
- `ArchiveSurface`
- `SharePreview`
- `PrimaryCTA`
- `SecondaryCTA`

## Asset lineage

| Client asset | Source | SHA-256 | Treatment |
| --- | --- | --- | --- |
| `world-three-kingdoms-threshold.png` | `gate-1a-f1/assets/world-three-kingdoms-threshold.png` | `141ea2f0a6c35577c477fc757612324bfabdc5a924d22e35ead7e3631ba498fe` | Exact reuse |
| `world-greek-threshold.png` | `gate-1a-f1/assets/world-greek-threshold.png` | `40b8ffa1822b9f0caa6c4dd31f88ede7d19b0e00299db024cb99e371227b26fd` | Exact reuse |
| `world-rpg-threshold.png` | `gate-1a-f1/assets/world-rpg-threshold.png` | `e78e7b4f6c151089097cb9b23b6fa9fa177e2d69ef80297b8c4eb98671213c49` | Exact reuse |
| `zhuge-liang-luminous-relief.png` | `gate-1a-f2/motion/result-reveal-silhouette/assets/zhuge-liang-luminous-relief.png` | `532d0f089c041dbe51572e13d08a84ba18ba417b3bdb787a3e99af51ff3a349a` | Exact reuse |
| `share-result-optimized.png` | Derived from `gate-1a-f2/10-share-result-silhouette-candidate.png` | `e4af56786e9bcffdb1414985f9dc2c263c65a6f12dd9879427acf293a2aac6f4` | Bottom CTA compressed into an integrated 10% signature/footer; reproducible via `generate-share-card.py` |

No new ImageGen generation was necessary in Gate 1B because the approved Tier 0 and Tier 1 assets already covered every visible production slot. CSS/div/SVG substitute artwork was not used.

## Font strategy

The client requests `Noto Serif SC` and `Noto Sans SC` from Google Fonts and retains Chinese system fallbacks (`Songti SC`, `Microsoft YaHei UI`, serif/sans-serif). No font binaries are committed. Noto is distributed under the SIL Open Font License; the project uses the fonts as web resources rather than redistributing local machine-only files.

## Motion implementation

- Enter World: 920 ms threshold veil/image transition; reduced mode 120 ms
- Result Reveal: 4400 ms staged Luminous Relief choreography; reduced mode 140 ms
- Result Reveal provides a visible semantic button that calls the same completion action as the timer
- Motion uses opacity, transform, masking/veil timing, and restrained easing; no particles, flash burst, loot-box effect, or 3D rotation

## Tools actually used

- Product Design workflow for source tracing, implementation, and bounded comparison QA
- OpenPencil `0.13.2` for read-only design-source inspection
- High-end Visual Design guidance for hierarchy, typography, spacing, surface, and motion restraint
- Codex In-app Browser and its Playwright API for real production runtime interaction and responsive QA
- Pillow for deterministic review-board composition and the optimized share derivative
- FFmpeg/FFprobe for encoding and validating real-browser walkthrough recordings
- ImageGen was not newly invoked; approved Gate 1A ImageGen-derived assets were reused

## Review evidence

- Production screenshots: `01-mobile-home.png` through `09-desktop-my-mystery.png`
- Share PNG: `10-share-result.png`
- Live-browser videos: `11-mobile-flow.mp4`, `12-desktop-flow.mp4`
- Four-viewport board: `13-responsive-review.png`
- Accessibility receipt: `14-accessibility-review.md`
- Same-input source comparison: `design-qa-comparison.png`
- Design QA receipt: `design-qa.md`

The Browser viewport was set and evaluated at 360 × 800, 390 × 844, 768 × 1024, and 1440 × 900. On scrollable pages the in-app Browser screenshot encoder omits its own chrome and overlay-scrollbar inset, so some raw screenshot pixel dimensions are slightly smaller than the evaluated DOM viewport; the responsive evidence and layout measurements use the evaluated viewport dimensions.

## Human gate

This package proves implementation readiness only. It does not claim human visual acceptance. The next action is manual Gate 1B review; Gate 1C, Gate 1D, Gate 2, logo refinement, deployment, and production integration remain out of scope.

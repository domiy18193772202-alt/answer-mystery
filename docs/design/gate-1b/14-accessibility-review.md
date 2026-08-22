# 答案秘境｜Gate 1B Accessibility Review

Technical status: `PASS_TECHNICALLY`
Human accessibility and visual acceptance: `PENDING`

Audit target: the production build served by `apps/client` on 2026-08-21. Evidence was collected in the Codex In-app Browser at 360 × 800, 390 × 844, 768 × 1024, and 1440 × 900.

## Results

| Requirement | Result | Runtime evidence |
| --- | --- | --- |
| Text contrast | Pass | Semantic dark/light pairs and all world-accent text variants meet at least 4.5:1 for normal text on their assigned surface |
| Focus visible | Pass | Keyboard focus computes to a 3 px solid `#f6c86a` outline with 4 px offset |
| Keyboard operation | Pass | Radio group supports Tab focus plus Arrow Up/Down/Left/Right movement; Arrow Down moved selection from A to B and updated `aria-checked` |
| Touch targets | Pass | Smallest visible Home control was 44 px high at 360/768; question controls were at least 48 px; no visible target measured below 44 × 44 where both axes apply |
| Semantic buttons | Pass | Actions use native `button`; choices are native buttons with `role="radio"`; no non-native `[role="button"]` controls were found |
| Heading structure | Pass | Each audited screen has one `h1`; subordinate result/archive content uses `h2`; no visual-only heading spans replace the hierarchy |
| Reduced motion | Pass | System `prefers-reduced-motion` is honored; `?motion=reduced` completes the reveal path in about 320 ms including navigation, with 120/140 ms motion tokens |
| Selected state | Pass | Selected choice exposes `aria-checked="true"`, visible `已选择` copy, paper fill, red edge marker, and layout change; it does not rely on color alone |
| Image alternatives | Pass | World and identity imagery carries descriptive Chinese alt/ARIA labels; decorative veils remain non-semantic |
| Responsive reflow | Pass | Horizontal overflow was 0 px at all four required viewports; no clipped controls or overlapping navigation were found |
| Chinese fonts | Pass | Browser `document.fonts.check` returned true for both `Noto Sans SC` and `Noto Serif SC`; legal web-font loading and system fallbacks are defined |
| Live feedback | Pass | Save and placeholder-share feedback are announced through status/`aria-live` text; no permission request or network upload occurs |

## Contrast receipts

WCAG relative-luminance ratios were calculated from the implemented semantic tokens.

### Immersive dark surface (`#10110f`)

| Foreground | Ratio |
| --- | ---: |
| Primary text `#f4eee5` | 16.42:1 |
| Muted text `#aaa397` | 7.57:1 |
| Gold `#c4a15e` | 7.76:1 |
| Three Kingdoms on-dark accent `#c65d4a` | 4.57:1 |
| Greek on-dark accent `#5b868c` | 4.72:1 |
| RPG on-dark accent `#7f86aa` | 5.31:1 |

### Archive surface (`#f1ece3` / `#f8f4ec`)

| Foreground | Lowest assigned ratio |
| --- | ---: |
| Primary text `#1b1c19` | 15.60:1 |
| Muted text `#625e56` | 5.88:1 |
| Three Kingdoms on-light accent `#b44837` | 4.55:1 |
| Greek on-light accent `#4a7177` | 4.55:1 |
| RPG on-light accent `#61688d` | 4.61:1 |
| Saved-state text `#385542` | 7.28:1 |

The single bounded correction round split world accent tokens by surface. This retained the approved base palette while removing the original Three Kingdoms dark-surface contrast failure (3.54:1).

## Keyboard and focus receipt

On `/test/question/1`:

1. Focusing the first choice produced a visible 3 px gold outline.
2. The first Arrow Down established A as the checked radio; the next Arrow Down moved focus and selection to B.
3. `aria-checked` changed to `[false, true, false, false]`.
4. The confirm CTA changed from disabled to enabled.
5. Previous/next controls remain native buttons and preserve disabled semantics.

## Responsive and target receipt

| Viewport | Horizontal overflow | Smallest visible Home control | Result |
| --- | ---: | ---: | --- |
| 360 × 800 | 0 px | 44 px | Pass |
| 390 × 844 | 0 px | 44 px; question controls 48 px+ | Pass |
| 768 × 1024 | 0 px | 44 px | Pass |
| 1440 × 900 | 0 px | 50 px | Pass |

## Motion receipt

- Full Enter World token: `0.92s`; the transition layer was visible while the URL remained `/`, then navigation completed in about 1.01 s including Browser observation overhead.
- Full Result Reveal token: `4.4s`; at roughly 2.2 s the reveal screen and skip button were still present, and automatic navigation completed afterward.
- The skip button calls the same immediate completion callback as the timer and is both pointer- and keyboard-semantic.
- Reduced Result Reveal token: `0.12s`; navigation reached `/result` in about 320 ms including page load.
- OS `prefers-reduced-motion: reduce` is observed when no explicit review override is supplied.

## Limits and human review

- This was a focused runtime/manual audit with computed-style and DOM evidence, not a certification audit and not a replacement for assistive-technology user testing.
- External automated accessibility engines were not added to the repository.
- Human review should still inspect Chinese text scaling, screen-reader narrative order, and the perceived clarity of focus/selected states.

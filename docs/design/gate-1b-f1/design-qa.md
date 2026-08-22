# Gate 1B F1 Design QA

## Comparison target

- Source visual truth:
  - `docs/design/gate-1b/04-mobile-result.png` — approved Gate 1B Result, same screen and content state.
  - `docs/design/gate-1a-f1/05-my-mystery.png` — approved Archive visual language used only as a secondary style reference for the new Collection route; the product state is intentionally different.
- Browser-rendered implementation:
  - `docs/design/gate-1b-f1/01-mobile-result-handoff.png`
  - `docs/design/gate-1b-f1/02-mobile-collection.png`
  - `docs/design/gate-1b-f1/03-desktop-collection.png`
- Same-input evidence: `docs/design/gate-1b-f1/design-qa-comparison.png`

## Normalization

- Requested CSS viewport: 390 × 844, device scale factor 1.
- Result source pixels: 375 × 812.
- Result implementation pixels: 375 × 812.
- Result comparison uses equal pixel dimensions and the same formal Result state after the 4.4 s Reveal handoff.
- Collection implementation pixels: 375 × 812 mobile and 1425 × 891 desktop. The My Mystery reference is 390 × 844 and is not treated as a same-state pixel target; it is used only to verify Archive typography, surfaces, spacing character, color tokens, and bottom-navigation treatment.

## Full-view comparison evidence

- Result keeps the approved Luminous Relief asset, subject scale, left-aligned identity hierarchy, score treatment, dark Immersive surface, red world accent, gold metric, and hairline framing.
- The intended F1 change is visible: the formal Result hero is shorter, so `IDENTITY TRACE` and all four traits enter the first mobile viewport without altering Reveal.
- Collection reuses the approved Archive background, serif/sans role separation, light bezel surfaces, fixed four-item navigation, and the same identity asset. It does not introduce a new collection system or a new visual direction.
- Mobile Collection preserves a single-column reading order; tablet and desktop move the existing identity card and static exploration summary into a controlled two-column layout.

## Focused-region comparison evidence

- Result top-to-traits region is legible at native 375 × 812 in both sides of `design-qa-comparison.png`; a separate crop was not needed.
- The Collection identity card and bottom navigation are legible in the secondary comparison row; this row is explicitly labeled as a different screen state to avoid false pixel-fidelity claims.
- Record correctness is inspected separately in `06-record-test-case-a.png` and `07-record-test-case-b.png`, where the four selected codes, titles, and descriptions are fully visible.

## Required fidelity surfaces

- Fonts and typography: Google Fonts imports are removed. Local Chinese serif and sans fallback stacks preserve role hierarchy. Mobile question, CTA, Result, Collection, and desktop Result captures show no truncation or abnormal wrapping.
- Spacing and layout rhythm: Result height changed only enough to expose the first information layer. Collection uses existing page gutters, radius tokens, bezel padding, vertical rhythm, and responsive breakpoints.
- Colors and visual tokens: no palette changes. Immersive, Archive, Sanguo red, gold metric, hairline, focus, and muted-text tokens remain aligned with the approved source.
- Image quality and asset fidelity: the existing `zhuge-liang-luminous-relief.png` is reused directly. No placeholder illustration, CSS substitute, custom SVG, or regenerated character asset was introduced.
- Copy and content: Result copy is unchanged. Collection contains only the authorized static title, obtained identity, explored-world count, and unrevealed-identity state.
- Interaction and accessibility: all four bottom-navigation entries have a real route, one active indicator, and one `aria-current="page"`. Focus rings, radio semantics, keyboard behavior, reduced motion, and touch-sized controls remain present.
- Responsiveness: 360 × 800, 390 × 844, 768 × 1024, and 1440 × 900 browser assertions pass for Collection content and Result first-layer visibility. Visual evidence is in `09-responsive-review.png`.

## Findings

- No actionable P0, P1, or P2 mismatch remains.
- No P3 follow-up is required for this narrow F1 scope.

## Comparison history

1. Earlier Gate 1B F1 finding: formal mobile Result ended the first viewport at the `IDENTITY TRACE` label, leaving traits below it. Severity: P2 because the handoff read too much like a second full-height Reveal.
2. Fix: reduced only the formal Result hero height at mobile, tablet, and desktop breakpoints. Reveal markup, image, 4.4 s timing, early completion, and reduced-motion behavior were left unchanged.
3. Post-fix evidence: `01-mobile-result-handoff.png` and row 01 of `design-qa-comparison.png` show the label and all four traits inside the first mobile viewport. Browser geometry measured the trace at 664–681 px and the trait row at 701–770 px within an 844 px viewport.
4. No additional P0/P1/P2 finding was introduced by the fix, so no second implementation loop was required.

## Browser verification

- Primary interactions tested: four bottom-navigation routes; two four-answer combinations; full Home → World → Intro → Question → Reveal → Result → Save → My Mystery → Worlds flow; Collection CTA; Result record expansion.
- Motion: full Reveal measured approximately 4.48 s before formal Result; reduced motion completes through the existing 120–140 ms path; early-completion control remains present.
- Google font resources observed: 0 from `fonts.googleapis.com`; 0 from `fonts.gstatic.com`.
- Browser console errors: 0.
- Browser console warnings: 0.

final result: passed

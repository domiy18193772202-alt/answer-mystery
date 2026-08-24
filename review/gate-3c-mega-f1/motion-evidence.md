# Gate 3C MEGA F1 Motion Evidence

`TECHNICAL_RUNTIME_STATUS=PASS`

`SELF_REVIEW=PASS_TECHNICALLY`

`HUMAN_VISUAL_ACCEPTANCE=PENDING`

This evidence was collected on 2026-08-24 against the local Client at
`http://127.0.0.1:3100`. It documents bounded product motion and interaction behavior; it
does not claim human visual acceptance.

## Evidence method

- Real in-app Browser navigation, keyboard input, computed-style inspection, viewport
  screenshots, and console inspection.
- Source-contract tests in `tests/gate-3c-mega-f1-motion-contract.test.ts`.
- The operating system reported `prefers-reduced-motion: reduce` during Browser review.
- The default path respected the OS preference. The existing explicit `?motion=full` review
  route was not broadened to defeat the OS preference for particles, kinetic type, or number
  counting.
- No production dependency, recording dependency, or external service was added.

## Motion contract results

### HOME_AMBIENT

`STATUS=PASS_TECHNICALLY`

- Pointer depth is scoped to the flagship home card and capped to a shallow image movement.
- `IntersectionObserver` pauses the effect off-screen; `document.visibilityState` pauses it
  in a hidden tab.
- `ResizeObserver`, pointer listeners, and the pending animation frame are all cleaned up.
- The line field is low-contrast, slow, non-interactive, static on mobile, and disabled in
  reduced mode.
- Evidence: `browser/home-320x812.png`, `browser/home-375x812.png`, and
  `browser/home-1440x900.png`.

### WORLD_ENTRY

`STATUS=PASS_TECHNICALLY`

- Route state commits immediately; the review-only overlay settles for `1150ms` and then
  unmounts.
- A real Enter activation produced the overlay on `/world/three-kingdoms`.
- At the captured middle frame, the overlay existed, image opacity was `0.795116`, the door
  transform was `matrix(0.0436422, 0, 0, 1, 0, 0)`, and copy opacity was `0.99766`.
- Evidence: `browser/world-transition-375x812.png`,
  `browser/world-transition-full-375x812.png`, and the three world-entry screenshots.

### QUESTION_TRANSITION

`STATUS=PASS_TECHNICALLY`

- The outgoing question uses a `90ms` native Web Animation exit.
- The incoming question card uses a `170ms` CSS entrance, for a bounded `260ms` handoff.
- The old question leaves before the new question enters; reduced mode collapses this to a
  technical `1ms` transition.
- Evidence: question screenshots at 320, 375, and 1440 plus the motion-contract test.

### CHOICE_FEEDBACK

`STATUS=PASS_TECHNICALLY`

- Space and ArrowDown were used on the real radio group; `aria-checked=true` followed the
  visible selection.
- The selected card uses an inner depth surface and a `180ms` one-shot signal marker.
- Progress width settles in `220ms`; it does not loop.
- Evidence pairs: `browser/question-320x812.png` / `question-selected-320x812.png` and
  `browser/question-375x812.png` / `question-selected-375x812.png`.

### BUTTON_DEPTH

`STATUS=PASS_TECHNICALLY`

- Primary actions use a restrained highlight, inset edge, and short press compression.
- Enter and Space activate the same click path; repeated keydown is ignored.
- Focus remains visible and native button semantics are preserved.
- Browser keyboard evidence covered confirm, previous, result save, My Mystery, Collection,
  and bottom navigation actions.

### RESULT_FORMATION

`STATUS=PASS_TECHNICALLY`

- Full formation is bounded to `2150ms`; reduced mode completes in `1ms` and immediately
  exposes the canonical result.
- Image, gate, wordmark, identity, supporting copy, score, and traits are staged without a
  persistent loop.
- Evidence: `browser/result-reveal-320x812.png`,
  `browser/result-reveal-375x812.png`, `browser/result-reveal-1440x900.png`, and the three
  final result screenshots.

### RESULT_SCORE

`STATUS=PASS_TECHNICALLY`

- The animated target is exactly `result.displaySimilarity`; the Client does not recompute
  authority or round to a different result.
- Full-mode counting is `720ms`, preserves the DTO precision, and explicitly assigns the
  canonical final value.
- Reduced Browser inspection reached `/result` within the first `150ms` inspection window and
  displayed the canonical `82.2` value immediately.

### RESULT_PARTICLES

`STATUS=PASS_TECHNICALLY`

- Exactly 12 deterministic CSS particles are declared.
- They are one-shot, sparse, and removed from the React tree at `1700ms`; timers and any
  pending animation frame are cleaned up on unmount.
- The OS-reduced Browser path contained zero particle nodes and no delayed reveal.
- The existing `.motion-full` scope was deliberately not expanded around the OS preference,
  matching the F1 restriction.

### ARCHIVE_REVEAL

`STATUS=PASS_TECHNICALLY`

- The archive uses a bone-paper surface, a one-shot soft image mask, and short history-row
  entrances.
- History rows stagger by `6px` and use only a `2px` hover lift.
- Real server-backed states were captured for anonymous, one claimed record, two records, and
  three records.
- Evidence: all `browser/my-mystery-*.png` files except no separate storage inspection was
  performed.

### COLLECTION_REVEAL

`STATUS=PASS_TECHNICALLY`

- Collection identity media uses a one-shot mask, a `1.5%` maximum hover scale, and a warm
  edge highlight.
- Empty state, one unlocked identity, and the repeated identity aggregate `x3` are all real
  server-backed states.
- Evidence: all `browser/collection-*.png` files.

### BOTTOM_NAV

`STATUS=PASS_TECHNICALLY`

- The active indicator settles in `220ms` and keeps exactly one semantic current page.
- Space activated Collection; Enter activated My Mystery and other navigation controls.
- No horizontal overflow or clipped button was found at any reviewed viewport.

### REDUCED_MOTION

`STATUS=PASS_TECHNICALLY`

Real Browser inspection with `?motion=reduced` and an OS reduce preference reported:

```text
SHELL_CLASS=motion-reduced
OS_REDUCED=true
HOME_LINE_ANIMATION=none
HOME_LINE_TRANSFORM=none
CTA_TRANSITION_DURATION=0.001s
RESULT_REVEAL_PATH_AFTER_150MS=/result
RESULT_PARTICLE_COUNT=0
RESULT_SCORE=82.2
```

No particle formation, parallax, line movement, kinetic typography, delayed content reveal,
or animated number counting remained in the reduced path. Content was immediately readable.

## Self-review conclusion

The motion system is technically ready for human review. It is bounded, product-specific,
cleanup-safe, and secondary to readability. This document does not set `PASS_LOCKED` and does
not infer `HUMAN_VISUAL_ACCEPTANCE`.

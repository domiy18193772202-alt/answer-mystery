# Answer Mystery Client — design contract

Parent: `docs/design/DESIGN.md`<br>
Expression: emotion / story / immersion<br>
Gate: 1X visual refinement

## Direction

The Client combines Echo Threshold, Editorial Fantasy, Luminous Relief, Dark Immersive Surface, and Bone Archive Surface. It is a portal into multiple worlds and a long-lived record of how those worlds gradually describe one person.

It must not read as a test-card catalogue, a vertical marketing site, or a profile dashboard.

## Page rhythm

### Home

1. One flagship world owns the first visual focus.
2. Current self-progress is visible as an editorial status, not a dashboard card.
3. One clear next action follows the flagship.
4. Additional worlds appear as independent doors with distinct image composition and pacing.
5. Avoid repeated chips, repeated borders, equal-card grids, and generic “tests.”

### World

- Same product: wordmark, navigation behavior, type roles, action semantics, focus, and information contract remain stable.
- Different world: layout, crop, visual weight, accent, detail rhythm, and entry nuance change.
- Sanguo uses a grounded threshold split; Greek reverses the spatial emphasis; RPG opens into a wider vertical horizon.

### Test intro

- Establish premise, first-response instruction, four-question/three-minute expectation, and archive impact.
- Use an editorial sequence and one metadata row. Do not stack instructional cards.

### Question

- One question is the only task.
- Progress is visible but quiet; the question owns typographic focus.
- Options have complete rest, hover, press, focus, selected, and disabled states.
- Mobile actions remain reachable above the safe area; back/exit behavior stays explicit.
- Question changes use a short transform/opacity entry; Reduced Motion removes it.

### Result reveal

- Preserve the existing route and reveal flow.
- Stage identity image, name, statement, percentage, and traits in a deliberate sequence.
- Do not add particles, light explosions, or waiting-only spectacle.
- The skip action remains available and Reduced Motion remains supported.

### Result

DOM and visual order:

```text
IDENTITY
WHY
TRAITS
THIS ATTEMPT
ARCHIVE UPDATE
WHAT NEXT
```

Each chapter must add information beyond Reveal. Chapters use dividers and composition; they do not each become a card.

### My Mystery

- Core statement: “我正在被多个世界逐渐拼出来。”
- Current-self completeness is composed from world fragments, repeated traits, forming signals, recent change, timeline evidence, and one recommended next exploration.
- Do not use a KPI/profile dashboard or a stack of archive cards.

### Collection

- Identity is a collectible object and may use a strong independent image surface.
- Progress and unknown identities use world grouping, ledger rows, and a meaningful unknown state.
- Keep future rarity support possible without inventing rarity logic now.

### Bottom navigation

- Exactly four destinations: 探索、发现、图鉴、我的.
- Exactly one `aria-current="page"` state.
- Text-led until a formal icon set exists; do not use placeholder glyphs or improvised SVG.
- Safe-area padding, active precision, and 44px-plus touch targets are required.

## Card-reduction rule

A card is justified only when the content is an independent object: a world door, a collectible identity, a share work, or an opened record. Section grouping alone is not justification. Prefer whitespace, alignment, surface change, type, and dividers.

## Responsive contract

| Width | Required behavior                                                                                        |
| ----- | -------------------------------------------------------------------------------------------------------- |
| 360   | No clipping; compact type and controls; question actions reachable; bottom safe area intact              |
| 390   | Primary mobile review; full narrative hierarchy and stable world/image crops                             |
| 768   | Intentional tablet composition, not a stretched phone; readable line length and two-column opportunities |
| 1440  | Bounded editorial canvas; no giant empty desktop field; image and text share deliberate proportions      |

## Functional invariants

- Preserve `answers[]` order and record correctness.
- Preserve all route mappings and browser history behavior.
- Preserve collection route and result handoff.
- Preserve save-to-My-Mystery local state and live messages.
- Preserve Reduced Motion and accessibility semantics.
- No new backend, database, analytics, payment, auth, or Personality Engine behavior.

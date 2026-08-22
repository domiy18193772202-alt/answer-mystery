# Answer Mystery — Root design contract

Status: Gate 1X cross-surface contract<br>
Applies to: `apps/client`, `apps/studio`, and shared UI/tokens<br>
Does not authorize: business-logic, database, auth, payment, analytics, production, Personality Engine, or Gate 2+ work

## System relationship

```text
ANSWER MYSTERY ROOT DESIGN
├─ Client: immersive expression
│  ├─ emotion
│  ├─ story
│  └─ discovery and self-archive
└─ Studio: professional workbench expression
   ├─ clarity
   ├─ density
   └─ inspection and control
```

Client and Studio share brand DNA and interaction quality. They do not share the same surface, density, component composition, or content rhythm.

## Shared brand DNA

### Typography philosophy

- Chinese display voice: authored serif for identity, worlds, and major editorial moments.
- Interface voice: highly legible Chinese sans-serif for controls, metadata, and dense information.
- Data voice: the interface family with tabular figures; data does not inherit decorative display styling.
- Display copy uses tighter line height and optical tracking. Body copy stays within a readable line length and uses generous leading.
- No remote font dependency is required for Gate 1X; the documented local fallback stack remains authoritative.

### Neutral palette family

- Deep Ink: immersive background and strongest Studio text.
- Bone: archive background and Studio work surface.
- Warm graphite: muted text, hairlines, inactive chrome.
- Surfaces remain slightly warm. Do not mix a cool gray dashboard with a warm editorial archive.

### Accent semantics

- Sanguo red: world identity and selected Client state.
- Greek teal: world identity, not a global success color.
- RPG blue-violet: world identity, not a global information color.
- Restrained teal: Studio current work, focus adjacency, and local selection.
- Old gold: inspection, rarity-ready detail, percentages, and warnings requiring attention.
- Success, warning, error, and information states retain distinct semantic roles and must include text, not color alone.

### Border quality and corner hierarchy

- Hairlines use tinted transparency, never generic medium-gray outlines around every section.
- A border communicates an object boundary, selected row, editable control, or joined-panel division.
- Outer scene/object corners may be soft; nested controls are tighter; table and section rows are usually square or minimally rounded.
- Client card use is exceptional. Studio panels join into a work surface and avoid floating card islands.

### Spacing rhythm

- 4px is the optical micro-step.
- 8px is the primary layout step.
- 16, 24, and 32px express common control, group, and section relationships.
- Client may expand the rhythm for immersion. Studio compresses it for work without breaking alignment.

### Interaction precision

- Every interactive element has visible rest, hover (where available), press, focus, disabled, and selected states.
- Press feedback is brief and physical; selected feedback remains after the press.
- Touch targets are at least 44 × 44 CSS pixels on Client.
- Studio target sizes balance density with keyboard focus and pointer precision.

### Focus system

- Focus is a high-contrast warm ring that remains visible on dark and bone surfaces.
- Focus must not be removed in favor of a color-only border.
- Drawers and contextual panels retain logical focus order; escape/close controls are explicit where a modal overlay is used.

### Motion philosophy

- Motion explains hierarchy, selection, progress, reveal, update, or relationship.
- Frequent actions use 160–240ms; content transitions use 520–920ms; the validated result reveal preserves its overall window.
- Transform and opacity are the default animated properties.
- No particles, 3D, cursor effects, decorative waves, constant animated backgrounds, or spectacle loops.
- Reduced Motion is a first-class mode. Essential state remains legible without motion.

### Icon quality

- Use one professional icon family when icons are introduced.
- Do not invent brand marks from CSS, text symbols, or ad hoc SVG decoration.
- Text-led navigation is preferable to placeholder icons. Icon absence is acceptable until the formal set exists; inconsistency is not.

### Accessibility standard

- Semantic landmarks, headings, lists, labels, progress elements, status regions, and `aria-current` remain authoritative.
- Contrast is checked for text, focus, selection, muted metadata, and warning states.
- Color is never the only state signal.
- Keyboard flow, visible focus, target size, readable line length, Reduced Motion, and responsive reflow are required checks.
- Technical checks do not establish human visual acceptance.

## Surface branches

### Client — immersive expression

- Primary materials: image, darkness, bone paper, serif typography, open editorial composition.
- Surface hierarchy: world/identity stage → statement → evidence → archive update → next invitation.
- Navigation recedes beneath content and preserves safe area.
- World identity changes through composition, crop, texture, accent, and motion nuance.

See `apps/client/DESIGN.md`.

### Studio — professional workbench expression

- Primary materials: bone workspace, deep ink text, restrained teal controls, old-gold inspection details.
- Surface hierarchy: current context → joined workbench → contextual inspector → local/prototype boundary.
- Panels share edges and alignment; rows replace repeated cards where content belongs to one model or table.
- At 1024, Structure + Canvas are protected and Inspector changes mode instead of moving below the task.

See `apps/studio/DESIGN.md`.

## Shared state vocabulary

| State                   | Meaning                                      | Visual treatment                                          |
| ----------------------- | -------------------------------------------- | --------------------------------------------------------- |
| Current / 当前          | Active location or selected work             | Strong text, one accent edge or restrained accent surface |
| Selected / 已选择       | A user choice retained in local state        | Persistent contrast shift plus text/state label           |
| Draft / 草稿            | Editable local content                       | Neutral or warning-adjacent label; never success          |
| Prototype / Local       | Fixed local demonstration data or UI state   | Quiet factual label near the affected work                |
| Running                 | A bounded local transition is in progress    | Progress/status text plus temporary motion                |
| Complete                | The bounded local transition ended           | Text state and stable output, not a celebratory effect    |
| Warning / 需要复核      | Human review or model inspection is needed   | Old-gold marker, cause, affected row, next check          |
| Unavailable / 后续 Gate | Route or capability is outside current scope | Quiet navigation item; explanation only on invocation     |

## Asset policy

- Gate 1B world and Luminous Relief identity assets are the formal visual lineage for this refinement.
- Reuse them at measured crops and roles. Do not stretch, recolor into unrelated worlds, or fill space with decorative images.
- New raster generation is allowed only when a named slot is blocked by missing art. Gate 1X research found no such blocker.

## Gate 1X acceptance evidence

- Exact target screenshots live in `docs/design/gate-1x/`.
- Before evidence remains separate from After evidence.
- Side-by-side comparisons cover Client Home, Result, My Mystery and Studio Test Editor, Character Model, Simulator.
- Browser QA proves runtime and interaction behavior only.
- Final status may be `READY_FOR_GATE_1X_CROSS_SURFACE_VISUAL_REVIEW`; only a human may decide Client visual, Studio visual, and cross-surface design-system acceptance.

# Answer Mystery Studio — design contract

Parent: `docs/design/DESIGN.md`<br>
Expression: clarity / density / control<br>
Direction: Precision Editorial Workbench

## Surface

- Warm Neutral / Bone Workspace / Deep Ink / Restrained Teal / Old Gold detail.
- Studio is a joined workspace, not a dashboard of floating card islands.
- Borders define panel joins, editable fields, selected rows, and overlays. Rows replace cards for items belonging to one model or list.
- Current work has the highest contrast; application chrome recedes.

## Sidebar

- Group by work domain and allow labeled sections to collapse.
- Inactive items are quiet. Do not repeat dominant `Later` badges.
- Current context uses one precise accent surface and `aria-current`.
- Optional narrow mode keeps readable text rather than substituting improvised icons.
- Invoking an unavailable item may show a local explanatory status; it must not create a route or capability.

## Overview

The page answers: “我今天进入 Studio 应该做什么？”

Priority order:

1. Current Work
2. Model Health
3. Recent Drafts
4. Review Queue

These regions join into two editorial ledgers. They are not KPI cards and do not imply live analytics.

## Test Editor

```text
Structure | Canvas | Inspector
```

- Structure is a compact persistent tree.
- Canvas is the strongest visual focus and preserves actual Client proportions.
- Inspector is contextual and contains edit, scoring, and settings tabs.
- Dimension controls are section rows, not a card per dimension.
- At 1440/1280 all three regions are joined in one work surface.
- At 1024, Structure + Canvas remain visible. Inspector is closed by default and opens as a right-side drawer with an explicit toggle and close action. It never stacks under the canvas at this breakpoint.

## Character Model

- Eight dimensions form one `Personality Vector Matrix` with shared grid edges and aligned values.
- The visual identity column is read-only and supports recognition only.
- Summary must expose `HIGH`, `LOW`, and `MODEL HEALTH` using fixed local data/state.
- No real scorer, health calculation, or Personality Engine is implied.

## Simulator

- Distribution language: rank, name, percentage, relative bar, reference range, warning marker.
- Warnings are an `Inspection Log` with cause and next check.
- Clicking a warning highlights the related distribution or inspection row using local React state only.
- Running state changes fixed prototype data only; it does not connect to an algorithm.

## Control language

- Primary actions are compact, direct, and factual.
- `Prototype`, `Local`, `Draft`, `未接入`, `Running`, and `Complete` are state language, not decorative badges.
- Inputs use visible labels and focus. Sliders expose current numeric output.
- Selected tree rows, tabs, warnings, and linked inspection rows use the same accent-edge logic.

## Responsive contract

| Viewport   | Required behavior                                                                             |
| ---------- | --------------------------------------------------------------------------------------------- |
| 1440 × 900 | Full joined workbench; canvas visually dominant; no clipped panels                            |
| 1280 × 800 | Full workbench with compact sidebar and aligned control rows                                  |
| 1024 × 768 | Structure + Canvas protected; Inspector uses drawer/toggle; no bottom stacking                |
| < 900      | Outside the bounded workbench; show the existing desktop guidance rather than a broken editor |

## Functional boundary

- Local React state is allowed for selection, sliders, draft messages, preview mode, simulator run state, warning relationships, sidebar sections, and Inspector drawer.
- Do not implement real CRUD, save, publish, scorer, simulation algorithm, analytics, database, auth, payment, or Personality Engine behavior.
- Every boundary statement must remain visible and truthful.

# Answer Mystery — Cross-surface research

Date: 2026-08-22<br>
Scope: Gate 1X visual refinement for Client and Studio only<br>
Status: Research synthesis, not a visual acceptance record

## Research question

How can Answer Mystery feel like one product across an immersive consumer experience and a dense professional workbench without flattening both surfaces into the same set of cards?

The research was evaluated through ten lenses: surface, hierarchy, density, spacing, control language, state language, motion, responsive behavior, navigation, and content rhythm. References were selected for a specific behavior or design principle; none is treated as a template to reproduce.

## Reference review

| REFERENCE                                                                                                                      | WHAT TO LEARN                                                                                                                                                                                                  | WHAT NOT TO COPY                                                                                                                                                | HOW IT APPLIES TO ANSWER MYSTERY                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Refero — curated product patterns](https://refero.design/how-it-works)                                                        | Search by page type, UX pattern, and individual UI element before deciding on a pattern. Compare several real products at the same state rather than borrowing a whole visual identity.                        | A collage of fashionable patterns, anonymous “dashboard” styling, or a component chosen only because it looks current.                                          | Use pattern-level comparison for Home focus, question choices, archive progress, editor panels, and warning states. Each adopted pattern must serve the current task and existing brand direction.                                         |
| [Arlan Marat — Vault](https://www.arlan.me/vault)                                                                              | A restrained index can still feel authored through sharp typography, dates, ordering, and one clear interaction idea per entry. Effects are treated as specimens, not ambient decoration.                      | The experimental effect catalogue itself, cursor spectacle, liquid effects, or visual tricks without product meaning.                                           | Client motion should be a small number of precise state transitions. Studio should borrow the specimen-like clarity of an inspection index, not its experimental effects.                                                                  |
| [Originkit](https://www.originkit.dev/)                                                                                        | Motion components are named by the behavior they create, which makes timing and feedback a deliberate system rather than scattered animation.                                                                  | Particles, cursor trails, decorative waves, animated backgrounds, or importing a component merely to signal technical sophistication.                           | Define named motion roles: world enter, question change, option selection, reveal, archive update, bottom-nav response, and Studio row highlight. Keep all motion brief, interruptible where relevant, and removable under Reduced Motion. |
| [Figma — defining a design system](https://help.figma.com/hc/en-us/articles/14552740206743-Lesson-2-Define-your-design-system) | Typography and spacing work as connected roles. An 8-point spatial rhythm, responsive grids, and role-based type definitions improve consistency across different products and sizes.                          | Treating tokens as a decorative inventory, forcing every value to the grid when optical correction is required, or making Client and Studio visually identical. | Share type philosophy, neutral family, accent semantics, spacing rhythm, focus, and motion tokens. Apply them differently: expressive editorial scale in Client and compact tabular roles in Studio.                                       |
| [Linear — calmer interface refresh](https://linear.app/now/behind-the-latest-design-refresh)                                   | Dense software improves when supporting chrome recedes and the current work earns the strongest contrast. Pruning repeated states can increase clarity without losing capability.                              | Linear’s dark palette, exact sidebar, rounded panels, or keyboard-first assumptions as a universal solution.                                                    | Reduce Studio sidebar weight and repeated `Later` labels; join Structure, Canvas, and Inspector into one workspace; make selected rows and current context precise.                                                                        |
| [Notion — design-system structure](https://notion.notion.site/Design-system-43bdb97d5de34e4a80ed89d8712b1988)                  | A small set of typography, theme, icon, and template rules can act as a single source of truth while leaving content itself flexible.                                                                          | Page-block styling everywhere, dashboard templates, emoji-led navigation, or turning every section into a database card.                                        | Root contract owns shared DNA; Client and Studio contracts own surface-specific expression. Use plain document rhythm where a separate object boundary is unnecessary.                                                                     |
| [Apple HIG — motion](https://developer.apple.com/design/human-interface-guidelines/motion)                                     | Motion should communicate status and spatial continuity, remain brief and precise, allow escape, and never be the sole carrier of meaning. Reduced Motion must replace rather than obscure essential feedback. | Platform-specific glass styling, large-area blur, or motion added to frequent actions simply for delight.                                                       | Preserve the result reveal and world transition, but avoid waiting, spectacle, and constant motion. Every selected, saved, updated, running, and warning state also has text or contrast feedback.                                         |
| [Apple — navigation design](https://developer.apple.com/videos/play/wwdc2022/10001/)                                           | Familiar navigation lets content retain personality while location and back behavior remain predictable. Tab bars need clear hierarchy, not novelty.                                                           | Copying iOS chrome literally into a web prototype or hiding important routes behind gestures.                                                                   | Keep four Client destinations, one active item, clear back paths, 44px-plus touch targets, and safe-area spacing. Visual identity sits in content, not in surprising navigation behavior.                                                  |
| [Are.na](https://www.are.na/)                                                                                                  | Collection value grows from capture, arrangement, connection, and revisiting. Grouping can feel like an authored archive rather than a dashboard.                                                              | Its intentionally neutral, utilitarian UI or open-ended information architecture.                                                                               | My Mystery should show how worlds combine into a current self; Collection should group obtained and unknown identities by world and preserve the desire to return.                                                                         |
| [Cosmos — Discovery](https://help.cosmos.so/en/articles/11717949-discovery)                                                    | Curated entry points, related items, and connected collections create forward motion without over-explaining. Discovery is a sequence of contextual invitations.                                               | Infinite visual feed behavior, algorithmic sameness, or image density that removes narrative pacing.                                                            | Home promotes one world, then offers two deliberately different next doors. Collection and My Mystery end with one contextual recommendation rather than a generic grid of options.                                                        |
| [Runway — Workflows](https://help.runwayml.com/hc/en-us/articles/45763528999699-Introduction-to-Workflows)                     | Creative tools distinguish inputs, outputs, compatible states, fixed controls, and reusable flow structure. The canvas stays central while configuration is contextual.                                        | Node-editor complexity, multicolor modality coding, or real generation controls that imply capabilities not present in Gate 1X.                                 | Studio centers the Client preview canvas, keeps Structure persistent, and moves Inspector into a contextual drawer at 1024. Local prototype boundaries remain explicit.                                                                    |
| [Raycast — interface components](https://developers.raycast.com/api-reference/user-interface)                                  | A small number of strong information forms—list, grid, detail, form—with fast loading and consistent actions can cover a dense tool without visual sprawl.                                                     | Command-palette metaphors everywhere, shortcut dependency, or dark translucent styling.                                                                         | Studio uses rows for dimensions, lists for structure and warnings, detail for identity, and forms only for editable properties. Controls share focus, press, and state language.                                                           |
| [Weights & Biases — workspaces](https://docs.wandb.ai/models/track/workspaces)                                                 | Model inspection benefits from persistent views, tables plus panels, explicit selection, comparable metrics, and saved context.                                                                                | Real experiment claims, analytics complexity, dense chart dashboards, or any suggestion that the Prototype is a real scorer.                                    | Simulator uses rank, name, percentage, relative bars, reference range, warning marker, and a linked Inspection Log. Character Model becomes a single Personality Vector Matrix with fixed local values.                                    |
| [Origami Studio — editor model](https://origami.design/documentation/)                                                         | Structure, canvas, inspector, and interaction states are spatially distinct but operate as one tool. The viewer remains visible while properties change.                                                       | Patch-editor complexity, physics experiments, or interaction types beyond the bounded prototype.                                                                | Studio Test Editor keeps Structure and Canvas continuously visible. Inspector remains contextual and becomes a toggleable drawer at 1024 instead of stacking below the task.                                                               |

## Cross-reference synthesis

### Surface

- Shared: warm neutral family, deep ink, bone, restrained red/teal/gold semantics, precise hairlines, optical corner hierarchy, no generic black/white extremes.
- Client: dark immersive scenes and bone archive pages. Image, typography, and open composition create depth; a section does not automatically receive a container.
- Studio: warm bone workspace with joined panels, quiet chrome, and data rows. Elevation is reserved for overlays such as the 1024 Inspector drawer.

### Hierarchy and density

- Client permits one dominant image or identity per viewport and uses long-form editorial pacing after it.
- Studio gives the current work surface the strongest contrast; navigation, prototype boundaries, and unavailable modules recede.
- Density is surface-specific. Shared tokens create rhythm, not equal whitespace.

### Spacing and content rhythm

- Base rhythm: 4px micro adjustments, 8px primary step, 16/24/32px common relationships.
- Client rhythm alternates image stage, editorial statement, evidence, and invitation.
- Studio rhythm uses 8/12/16px control spacing, aligned rows, and uninterrupted panel edges.

### Control and state language

- Controls must identify action, state, and boundary. `Prototype`, `Local`, `Draft`, and `未接入` are factual labels, never decorative badges.
- Selected rows use one accent edge plus a quiet surface shift.
- Warnings use old gold, a plain-language cause, a linked target, and a next check. They do not look like success.

### Motion

- Use motion only for entry, selection, progress, reveal, update, running, and relationship highlighting.
- Default feedback is 160–240ms; authored scene transitions use 520–920ms; the existing result reveal retains its validated overall window.
- Animate transform and opacity. Avoid particles, cursor effects, constant backgrounds, decorative waves, and large scrolling blur.
- Reduced Motion keeps state changes visible through text, contrast, and instant or near-instant transitions.

### Responsive behavior

- Client: 360, 390, 768, and 1440 are explicit layouts, not scaled copies. Touch actions stay reachable and bottom navigation respects safe areas.
- Studio: 1440 and 1280 show the joined three-part workbench. At 1024, Structure and Canvas stay visible while Inspector becomes a drawer/toggle. Below 900 remains outside the bounded Studio workbench.

### Navigation

- Client retains exactly four destinations: 探索、发现、图鉴、我的. One active destination, predictable back behavior, no hidden gesture requirement.
- Studio groups current Gate 1X routes by work domain. Unavailable modules remain quiet and communicate their boundary only when invoked.

## Decisions for Gate 1X

1. Existing Gate 1B world and identity raster assets are sufficient. No new ImageGen, Adobe, or Figma asset pass is justified.
2. Client refinement will remove nonessential bezel/card wrappers, strengthen the Result chapter sequence, and turn My Mystery into a multi-world composition rather than a profile dashboard.
3. World differentiation will use layout, crop, rhythm, and accent—not palette replacement alone.
4. Studio refinement will preserve the existing local interactions while joining panels, reducing sidebar noise, adding a compact/collapsible navigation mode, and protecting Structure + Canvas at 1024.
5. Character Model will become one matrix with HIGH / LOW / MODEL HEALTH summary. Simulator warnings will behave as an Inspection Log linked to fixed local rows.
6. All existing answer integrity, routes, result handoff, saved-state message, reduced-motion behavior, and accessibility semantics remain unchanged.

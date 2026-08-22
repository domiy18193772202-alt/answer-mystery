# Gate 1D — pre-refactor structure audit

Date: 2026-08-22<br>
Status: `PRE_REFACTOR_STRUCTURE_AUDIT=COMPLETE`<br>
Audit baseline: `4f5502adfa3502beba7b931fead4f38c4df1efae`

This audit was taken only after the mandatory repository gate passed: the root was `D:\Projects2\answer-mystery`, the branch was `codex/v1-gate1-design`, the commit count was `3`, the worktree was clean, and `git diff --check` was clean.

## Client findings

| Source at the frozen baseline | Measured size | Responsibility found |
| --- | ---: | --- |
| `apps/client/app/prototype.tsx` | 1,204 lines / 39,409 UTF-8 bytes | Route interpretation, browser-history navigation, world constants, test state, answer state, reveal timing, archive state, and 13 presentation components in one client module. It also contained three route/screen helper functions. |
| `apps/client/app/globals.css` | 3,414 lines / 73,698 UTF-8 bytes | Reset, Gate 1X overrides, base rules, components, page composition, and all responsive rules in one file. |
| `packages/ui/src/index.tsx` | 452 lines / 17 exported components | The exports were Client-domain primitives and compositions. Studio imported none of them, so the package name overstated the real cross-surface boundary. |

The 13 presentation components embedded in `prototype.tsx` were `Topbar`, `BackButton`, `HomeScreen`, `WorldEntryScreen`, `TestIntroScreen`, `QuestionScreen`, `ResultRevealScreen`, `ResultScreen`, `ShareScreen`, `MysteryScreen`, `CollectionScreen`, `WorldsScreen`, and `WorldTransition`.

The orchestration module was therefore responsible for three different concerns at once:

- translating the catch-all pathname into a screen and world;
- owning all local journey state and navigation side effects;
- rendering every full Client screen and most of its composition.

The real Next.js route boundary was already small and correct: `/` and `app/[...slug]/page.tsx` both delegate to the same Prototype with an initial pathname. The debt was inside the Prototype, not in the route files. No URL migration was warranted.

## Client style sections

The baseline CSS already used cascade layers, but all implementations were physically joined:

| Layer | Baseline line range | Concern |
| --- | ---: | --- |
| `reset` | 3–49 | Element reset and box sizing |
| `gate1x` | 50–720 | Frozen Gate 1X cross-surface refinements |
| `base` | 721–876 | Global body, shell, focus, and base theme behavior |
| `components` | 877–1635 | Buttons, cards, controls, heroes, progress, and navigation |
| `pages` | 1636–2672 | Home, worlds, test, result, archive, share, and collection composition |
| `responsive` | 2673–3414 | Mobile, tablet, desktop, and wide review behavior |

The order and existing selector specificity were valid. The safe cleanup was a physical split that retained the same layer blocks and import order, not a selector rewrite.

## Token and shared-boundary findings

The baseline shared token file contained 80 unique custom-property names and 105 declarations after world/theme/reduced-motion overrides were counted. Only four names were directly consumed by both surfaces at that point: `--font-brand`, `--font-ui`, `--color-focus`, and `--world-sanguo-accent`.

Two additional values were duplicated by literal value in Studio despite already having stable brand meanings:

- `--studio-gold: #c4a15e` duplicated `--color-accent-gold`;
- `--studio-ease: cubic-bezier(0.32, 0.72, 0, 1)` duplicated `--ease-standard`.

Most of the old shared file was actually Client surface policy: immersive/archive surfaces, Client type scale, spacing, radii, shadows, breakpoints, route-theme aliases, reveal timing, and Client z-index. Keeping those declarations in a package consumed by both surfaces made the ownership unclear.

The separate `packages/ui/src/index.tsx` had the inverse issue: its 17 components were all Client-facing and no Studio source imported the module. This was not genuine cross-surface reuse.

## Repeated interaction patterns

Within Client, the useful repeated primitives were already coherent (`PrimaryCTA`, `SecondaryCTA`, `Wordmark`, `BottomNavigation`, `ChoiceButton`, `TraitRow`, and related pieces), but they were housed in the wrong package. The correct action was relocation to a Client-local shared module, not further abstraction.

Studio already had a real local primitive layer:

| Studio source | Lines | Existing responsibility |
| --- | ---: | --- |
| `app/page.tsx` | 167 | Overview content only |
| `app/_components/studio-shell.tsx` | 172 | Shell, navigation, collapsible sections, compact state |
| `app/_components/studio-ui.tsx` | 137 | `StatusChip`, `PageHeader`, `DimensionSlider`, segmented control, tabs |
| `app/_components/test-editor.tsx` | 409 | Test editor and compact inspector state |
| `app/_components/character-model-editor.tsx` | 219 | Character-vector local state |
| `app/_components/model-simulator.tsx` | 340 | Simulation and warning-link state |
| `app/globals.css` | 2,267 | Studio-only presentation and responsive workbench rules |

No Studio component combined unrelated routes or crossed the established local UI boundary. A structural Studio rewrite would have added movement without resolving a measured responsibility problem.

## Audit decision

- Extract Client screens and pure route/navigation contracts from `prototype.tsx`.
- Keep navigation/test/result/archive responsibilities explicit and domain-oriented.
- Relocate Client-only UI from `packages/ui` into Client.
- Reduce `packages/ui` to stable brand/world/focus tokens shared by the two surfaces.
- Move Client surface tokens next to Client without changing values or override order.
- Split the existing CSS layer blocks without changing declarations or selectors.
- Limit Studio changes to resolving the two literal token duplicates.
- Add the smallest regression tests needed to protect route mapping, navigation visibility, answer records, and result/collection handoff structure.

## Known frozen risk

The Gate 1X CSS contains one pre-existing reference to `var(--space-7)` in `gate-1x.css` without a corresponding declaration. The frozen browser rendering already treats that declaration as invalid, and the Gate 1X screenshots include that behavior. Defining a new value in Gate 1D would change computed layout, so this audit records it without repairing it.

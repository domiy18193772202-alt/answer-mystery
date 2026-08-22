# Gate 1D — refactor map

Date: 2026-08-22<br>
Visual baseline: `LOCKED`<br>
Product behavior: `LOCKED`<br>
Routes: `LOCKED`

## Client orchestration

`apps/client/app/prototype.tsx` is now a 250-line state and route orchestrator. It still owns the same browser-history behavior, answer array, current question, saved state, record panel state, live-region messages, motion preference, and world-transition timer. It delegates rendering and pure mapping responsibilities as follows.

| Baseline responsibility | Gate 1D location |
| --- | --- |
| `ScreenId`, `WorldId`, `World`, `MotionMode`, world records, asset constants | `apps/client/app/_components/client-contract.ts` |
| pathname → screen/world; nav path, active item, and visibility contracts | `apps/client/app/_components/client-contract.ts` |
| `Topbar`, `BackButton` | `apps/client/app/_components/navigation/client-chrome.tsx` |
| Home | `apps/client/app/_components/home/home-screen.tsx` |
| World entry, world index, transition | `apps/client/app/_components/world/world-screens.tsx` |
| Test Intro, Question UI, arrow-key selection | `apps/client/app/_components/test/test-screens.tsx` |
| Reveal, Result chapters/record, Share preview | `apps/client/app/_components/result/result-screens.tsx` |
| My Mystery | `apps/client/app/_components/archive/mystery-screen.tsx` |
| Collection | `apps/client/app/_components/collection/collection-screen.tsx` |
| Client-only CTA, navigation, world, question, identity, archive, and share primitives | `apps/client/app/_components/shared/client-ui.tsx` |

No one-line screen wrappers were added. Each extracted module owns a stable product responsibility or a natural group of closely related screens.

## Frozen route contract

The following mappings are unchanged and are now directly unit-tested:

| URL | Screen contract | World contract |
| --- | --- | --- |
| `/` | `home` | `sanguo` default |
| `/world/three-kingdoms` | `world` | `sanguo` |
| `/world/greek` | `world` | `greek` |
| `/world/rpg` | `world` | `rpg` |
| `/test/intro` | `intro` | `sanguo` default |
| `/test/question/1` | `question` | `sanguo` default |
| `/result/reveal` | `reveal` | `sanguo` default |
| `/result` | `result` | `sanguo` default |
| `/result/share` | `share` | `sanguo` default |
| `/my-mystery` | `mystery` | `sanguo` default |
| `/worlds` | `worlds` | `sanguo` default |
| `/collection` | `collection` | `sanguo` default |

Bottom navigation still maps `探索 → /`, `发现 → /worlds`, `图鉴 → /collection`, and `我的 → /my-mystery`. Visibility remains limited to Home, Worlds, My Mystery, and Collection. `aria-current="page"` behavior is unchanged.

## Style organization

`apps/client/app/globals.css` is now a seven-line ordered import manifest:

1. `styles/tokens.css`
2. `styles/reset.css`
3. `styles/gate-1x.css`
4. `styles/base.css`
5. `styles/components.css`
6. `styles/pages.css`
7. `styles/responsive.css`

The original layer blocks were copied mechanically into those files in the same order. No selector, declaration, media query, value, layer name, or specificity was intentionally changed.

Current physical sizes are:

| File | Lines |
| --- | ---: |
| `styles/tokens.css` | 139 |
| `styles/reset.css` | 48 |
| `styles/gate-1x.css` | 670 |
| `styles/base.css` | 155 |
| `styles/components.css` | 758 |
| `styles/pages.css` | 1,036 |
| `styles/responsive.css` | 742 |

The two larger files remain deliberate: `pages.css` contains frozen page composition, and `responsive.css` preserves the existing ordered cross-page media-query cascade. Splitting them further in this Gate would increase ordering risk without a behavior benefit.

## Token boundary

`packages/ui/src/tokens.css` now exposes eight stable cross-surface semantics:

- brand and UI font stacks;
- gold accent and focus color;
- the three locked world identity accents;
- the standard interaction easing curve.

The 72 unique Client surface tokens now live in `apps/client/app/styles/tokens.css`, including immersive/archive surfaces, typography sizes, spacing, radii, borders, shadows, breakpoints, motion durations, z-index, and route-theme aliases.

Studio retains its own 26 unique surface tokens. Only two literal duplicates were replaced with aliases:

- `--studio-gold: var(--color-accent-gold)`;
- `--studio-ease: var(--ease-standard)`.

This establishes `shared brand semantics + surface-specific semantic tokens`; it does not make Client and Studio share a visual surface system.

## Shared UI package boundary

`packages/ui/src/index.tsx` was removed and the root export was removed from `packages/ui/package.json`. The components moved unchanged to Client-local `client-ui.tsx` because Studio had no consumer and the components encode Client concepts such as World Hero, Question Choice, Identity Hero, Stage Card, Archive Surface, and Share Preview.

The package now exports only `./tokens.css`, which is the actual stable boundary used by both surfaces.

## Studio decision

`STUDIO_REFACTOR_NOT_NEEDED_FOR_COMPONENT_STRUCTURE=YES`.

Studio was already separated into Shell, UI controls, Test Editor, Character Model Editor, and Model Simulator. `DimensionSlider`, `StatusChip`, `PageHeader`, segmented controls, and tabs already have one owner. The simulator warning/distribution coupling is local state within one route and is browser-tested. Only the two shared token aliases were necessary.

## Regression protection

`tests/gate-1d-client-refactor.test.ts` adds four focused contracts:

- all 12 locked URLs map to the same screen/world;
- bottom-navigation destinations, active state, and visibility stay exact;
- the Gate 1X `B / C / D / A` answer record retains exact code/title/description order;
- the orchestrator remains bounded while Result Why/Archive/What Next and Collection stay explicitly present.

The existing Gate 1B answer-record tests continue to protect `B / D / A / C` and `A / C / D / B`. Existing Gate 1C tests continue to protect Studio route and local-interaction source contracts.

No backend, real CRUD, publish, scorer, engine, database, auth, payment, analytics, deployment, or Gate 2 work was introduced.

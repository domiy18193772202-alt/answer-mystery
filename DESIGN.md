# 答案秘境 / Answer Mystery

## Client Design & Motion Contract

> **Status:** long-term Client contract. Read this file before changing Client UI, motion, responsive behavior, or visual assets.
>
> **Authority:** an explicit current work order overrides this document. Otherwise, this contract overrides ad-hoc visual invention. Preserve product truth, route semantics, accessibility, and server authority before adding visual treatment.

## 1. Product expression

The locked mother direction is:

```text
Echo Threshold / 回响门庭
Luminous Relief / 边光层叠半剪影
Editorial Fantasy
Modern Game UI
Premium Digital Product
Long-term Identity Archive
```

The complete working definition is:

```text
Editorial Fantasy
× Tactile Depth
× Atmospheric Reveal
× Controlled Playfulness
```

The experience should feel like crossing into a world, discovering an identity, and bringing that identity back into a lasting personal archive. It must not read as a tarot product, gacha/loot-box result, generic game lobby, SaaS dashboard, AI report, theme-park guide, or children’s cartoon site.

Playfulness is limited to interaction feedback, motion rhythm, discoverability, small surprises, and tactile response. It never licenses candy colors, mascot-first composition, arcade effects, pixel styling, full-screen bounce, or gelatinous UI.

## 2. Source hierarchy

Use these sources in order before inventing new visual language:

1. The current authorized work order and locked Gate decisions.
2. This `DESIGN.md` contract.
3. `docs/design/gate-1a-f1/DESIGN_SOURCE.md` and its approved Echo Threshold assets.
4. `docs/design/gate-1a-f2/DESIGN_SOURCE.md` and the Luminous Relief character system.
5. Existing production components, routes, data contracts, and accessibility semantics.

Do not promote an unselected logo direction. Keep the Chinese wordmark treatment unless a later human-approved Gate explicitly replaces it. Reuse approved world and identity assets before generating or drawing new ones.

## 3. One product, two surfaces

### 3.1 Immersive Core

Used for world entry, test intro, questions, result reveal, and result content.

```text
near-black ink
deep charcoal
warm muted gold
controlled cinnabar
atmospheric photography
hairline rules
large editorial typography
```

The emotional register is quiet, immersive, slightly dangerous, and ceremonial. Dark does not mean neon, high-glow, or visually noisy.

### 3.2 Archive / Luminous Relief

Used for My Mystery, Collection, and long-term records.

```text
bone paper
warm ivory
soft graphite
muted cinnabar
old gold
paper depth
quiet shadows
```

The emotional register is collectible, archival, museum-like, and editorial. It is not a backend/admin surface.

Both surfaces share the same type roles, spacing rhythm, interaction weights, motion easing, navigation model, and world-accent logic. They are two states of one product, not separate themes.

## 4. Color system

### 4.1 Core tokens

| Role                 | Value     | Use                                                     |
| -------------------- | --------- | ------------------------------------------------------- |
| Immersive background | `#10110F` | Main dark field; prefer warm near-black over pure black |
| Immersive raised     | `#242520` | Dark elevated surfaces and selected depth               |
| Bone / archive       | `#F1ECE3` | Archive page field                                      |
| Archive surface      | `#F8F4EC` | Paper cards and quiet relief                            |
| Old gold             | `#B9985C` | Hairlines, focus, selected states, rare highlights      |
| Three Kingdoms       | `#A94736` | Controlled cinnabar world accent                        |
| Greek                | `#507A80` | Future world accent only                                |
| RPG                  | `#727896` | Future world accent only                                |

Use dark field, bone field, warm gold, and one current world accent as the main color voices. A screen should normally contain only one true attention-drawing accent action. Do not introduce blue, purple, cyan, neon, or rainbow color as general UI chrome. World accents may change by world; Gate 3C Three Kingdoms stays in its locked palette.

### 4.2 Depth rules

- Build hierarchy first with tonal steps, hairlines, spacing, image contrast, and typography.
- Use shadows only to communicate material or interaction; never add generic floating-card shadows everywhere.
- Use warm off-whites and warm darks instead of default `#fff` / `#000` where the established token already exists.
- Keep accent rarity. Do not color normal paragraphs.

## 5. Typography

| Role                                                             | Family                                 |
| ---------------------------------------------------------------- | -------------------------------------- |
| Brand, world display, identity name, major metric                | `Noto Serif SC`, local serif fallbacks |
| Page heading, section heading, body, caption, button, navigation | `Noto Sans SC`, local sans fallbacks   |

Typography carries the editorial voice:

- Display text is large, measured, and allowed generous negative space.
- Body copy remains calm, readable, and materially quieter than headings or score.
- Use eyebrow labels sparingly; never let metadata dominate product language.
- Avoid ultra-small decorative copy. Maintain readable line length and line-height at every viewport.
- Do not animate every word or paragraph. Motion belongs to identity, hierarchy, and state change.

## 6. Spacing, density, and shape

- Base rhythm: `4px`, composed primarily as `8 / 12 / 16 / 24 / 32 / 48 / 64 / 80`.
- Default density: comfortable editorial, not sparse to the point of empty black screens and not card-dense dashboard UI.
- Preserve breathing room around hero copy, identity name, score, and primary action.
- Hairline borders are normally `1px` and should become clearer on interaction rather than thicker.
- Use the existing radius vocabulary. Cards stay modestly rounded; pills are reserved for controls, badges, and the bottom-nav indicator.
- Do not “solve” hierarchy by wrapping every section in a card.

Known historical debt remains recorded and untouched unless it directly blocks authorized work:

```text
SPACE_7_KNOWN_DEBT=RECORDED_NOT_FIXED
```

## 7. Component material

### 7.1 Primary CTA

Primary controls should feel like refined physical objects, not flat rectangles, glass buttons, or neon signs. The material may combine:

```text
base gradient
subtle inset shadow
one very thin top light
bounded hover highlight layer
compressed press shadow
```

- Desktop hover: highlight plus at most `1px` lift.
- Press: `translateY(1px)` and shadow compression.
- Keyboard focus: clearer than hover, always visible, never color-only.
- Keep component APIs and semantic element types intact.

### 7.2 Choice cards

- Selection uses warm gold/cinnabar border clarity and quiet inner depth.
- Marker pulse plays once for `120–220ms`.
- Card motion is at most `translateY(-1px)` or `scale(1.005)`.
- Never bounce, repeatedly pulse, or use the animation as the only selected-state signal.

### 7.3 Editorial cards

- Immersive cards may reveal image movement and a traveling highlight, but lift is capped at `2–4px`.
- Archive cards use paper lift, border clarity, and a slightly deeper quiet shadow capped at `2–3px`.
- Mobile cannot depend on hover; provide a restrained press state.

## 8. Motion system

Motion is hierarchical. A higher level is rarer and may not run simultaneously with every lower-level flourish.

```text
Motion Level 0 — Accessibility
Motion Level 1 — Brand / World
Motion Level 2 — Page / Content
Motion Level 3 — Component / Feedback
Motion Level 4 — Ambient
```

| Level | Name                 | Purpose                                         | Typical duration                    |
| ----- | -------------------- | ----------------------------------------------- | ----------------------------------- |
| 0     | Accessibility        | Immediate readable state, focus, reduced motion | `0–1ms` technical transition        |
| 1     | Brand / World        | World entrance, result reveal, identity unlock  | `700–1600ms`                        |
| 2     | Page / Content       | Section, image, archive, collection reveal      | `300–700ms`                         |
| 3     | Component / Feedback | Choice, button, nav, card, progress             | `120–320ms`                         |
| 4     | Ambient              | Slow line field, sparse dust, highlight drift   | low-frequency continuous or bounded |

### Motion principles

- Animate hierarchy and state, not decoration for its own sake.
- Prefer opacity, transform, mask position, and clip-path; avoid layout thrashing.
- Navigation and data mutation must remain safe if animation is interrupted, skipped, or never starts.
- One screen normally has one dominant motion event.
- Ambient motion is low contrast, non-blocking, paused when hidden/off-screen, and reduced on mobile.
- Content must settle sharp and stable. Do not leave text or images perpetually drifting.

## 9. Route-specific motion contract

### 9.1 Home / Explore

- Keep the current layout.
- A sparse atmospheric line field may sit behind the hero using CSS/SVG or one lightweight native Canvas.
- Lines are low contrast and slow; pointer proximity may shift them slightly on desktop.
- Mobile uses fewer/static lines and no cursor-specific behavior.
- Hero imagery forms through a soft feathered CSS mask rather than a plain opacity fade.
- World cards move their image `1–2%`, clarify edge/light, and lift no more than `4px` on desktop.

### 9.2 World Entry — Echo Threshold Reveal

Preserve the `world-transition`, `world-transition__door`, `world-transition__image`, and `world-transition__copy` structure.

- Keep the dark threshold but soften the central door edge with a paper-ink/fog mask.
- Reveal the world image behind it at roughly `scale(1.03 → 1)`.
- Reveal the world title with a masked line or very subtle word stagger, not random character motion.
- Total duration: `900–1300ms`.
- Navigation is not coupled to the animation-end event.
- Reduced motion enters immediately.

### 9.3 Question

This is the most restrained page.

```text
old: opacity 1 → 0; translateY 0 → -6px
new: opacity 0 → 1; translateY 8px → 0
duration: 180–260ms
```

Progress width interpolates smoothly while remaining derived from the real server attempt/question state. Do not slide the whole screen.

### 9.4 Result Reveal — Identity Formation Sequence

This is the highest-priority Level 1 sequence. Preserve semantics and Skip.

1. **Atmosphere:** dark background forms through a soft/fog mask, not a plain fade.
2. **Character:** image settles `scale(1.035 → 1)` with slight contrast/brightness stabilization and a moving soft mask edge; avoid strong blur.
3. **Name:** a clipped line rise plus `1–2px` character drift settles into a sharp stable identity name. No scramble.
4. **Score:** may count visually from `0` to the exact canonical server DTO value. Never recalculate or round to a different result.
5. **Sparse stardust:** one brief, low-count gold formation near name/score. The effect ends and cleans itself up.
6. **Traits:** short stagger without delaying readability.

Target total: `1.4–2.2s`. Reduced motion displays the complete canonical result immediately, without particles, kinetic typography, or number counting.

### 9.5 Result content

- Reveal only section headings, eyebrows, and important statistics using a masked line/block treatment.
- Ordinary paragraphs remain static.
- Desktop result image parallax is capped at `6–12px`; mobile and reduced motion disable it.

### 9.6 My Mystery

- Preserve bone/paper/editorial language.
- Identity hero gets one soft paper-mask reveal.
- History records may enter as a group with small opacity + `6px` stagger.
- Record hover uses paper lift capped at `3px`.
- Empty state must remain a truthful zero state. Faint line/constellation formation is allowed; fabricated identities, Stage/Profile, completeness, or future silhouettes are forbidden.

### 9.7 Collection

- Identity images get a first-load mask reveal.
- Desktop hover may slightly scale the image and clarify a warm edge light; aggregation badges remain stable.
- Counts such as `×2` come only from real server aggregation. Never duplicate data/DOM to simulate richness.
- Zero state contains no fake locked cards, future silhouettes, or invented totals.

### 9.8 Bottom navigation

- Preserve native navigation semantics and keyboard access.
- A soft sliding pill/rail connects active items; it is not a gooey blob.
- Indicator, icon, and text settle in `180–260ms`.
- Exactly one route remains the active semantic page.

## 10. Accessibility and reduced motion

Default behavior respects `prefers-reduced-motion: reduce`. Do not widen `.motion-full` or any override so it silently defeats the operating-system preference.

Reduced mode has:

```text
no particle formation
no parallax
no line-field movement
no kinetic typography
no delayed content reveal
no animated number counting
```

All content is immediately readable. A `1ms` technical transition is acceptable; user-visible waiting is not. Focus order, focus visibility, Enter/Space activation, Shift+Tab, and arrow-key radio navigation are product requirements, not review-only conveniences.

## 11. Performance and lifecycle

Prefer, in order:

```text
CSS
SVG
native Web Animations API
small native Canvas
existing dependencies
```

Do not add Framer Motion, GSAP, WebGL, or a general animation framework for these effects. Do not use external CDN runtime imports.

Any Canvas/SVG ambient implementation must:

- scope pointer listeners to its own container;
- pause when off-screen or `document.hidden`;
- clean up animation frames, observers, listeners, and Canvas resources on unmount;
- adapt safely to resize and device-pixel ratio;
- reduce density and disable pointer/parallax behavior on mobile;
- terminate result particles after the reveal rather than maintaining an idle loop.

Avoid heavy perpetual WebGL, multiple simultaneous Canvas loops, word-by-word DOM cloning, unbounded `requestAnimationFrame`, global pointer listeners without cleanup, and synchronous layout reads/writes in animation loops.

## 12. Prohibited effects

Do not use:

```text
glitch text or random scrambling
RGB tearing / chromatic separation
thunder or lightning
global click explosions
cursor fireworks or large trails
arcade / pixel effects
constant floating particles
full-screen liquid distortion
aggressive scroll hijacking
continuous hero WebGL
gooey bottom-navigation blobs
3D tilt playgrounds
```

答案秘境 is a product, not an effects demo.

## 13. Product truth and copy

Consumer UI uses product language. Never expose internal phrases such as:

```text
当前开发账号
canonical ResultSnapshot
本 Gate 尚未实现 Stage/Profile
数据库记录
Mock Auth
```

Do not imply fake completeness, a generated Stage/Profile, real WeChat/phone identity, cross-device production sync, production cloud service, or a capability from a future Gate. Empty and loading states must stay truthful.

## 14. Design research synthesis

The research rule is **copy the system, not the website**.

### Refero Styles

- [DESIGN.md for AI Agents](https://styles.refero.design/design-md/design-md-for-ai-agents): use exact semantic roles, tokens, component rules, and review criteria instead of vague “premium” direction.
- [Duolingo / playful reference](https://styles.refero.design/style/7088d695-362b-4e09-b325-fa8136d4f350): retain only single-accent hierarchy, immediate feedback, comfortable rhythm, and discoverability; reject its children’s-storybook palette, mascot language, and chunky sticker UI.
- [ORYZO AI / darkroom editorial](https://styles.refero.design/style/1f204e95-454a-437e-845b-c1b169d35607): use warm darkness, rare accent, generous void, isolated hero object, hairlines, and controlled pills.
- [General Intelligence Company / literary editorial](https://styles.refero.design/style/34baa524-5d5b-4165-bbab-d01f05e6d6b9): use atmospheric imagery as emotional content while the interface remains typographic, quiet, and paper-aware.
- [ElevenLabs / warm premium editorial](https://styles.refero.design/style/031056ff-7af1-46db-8daa-115f731c5d26): use warm tonal steps, quiet type, rare visual accents, hairline separation, and calm component density.

### Arlan’s Vault

- [Fade motion](https://www.arlan.me/vault/fade-motion): preserve the visual idea of accumulated trail/formation, not its expensive repeated-copy implementation.
- [Liquid UI](https://www.arlan.me/vault/liquid-ui): borrow connectedness and continuous state, not draggable goo or blob geometry.
- [Kinetic typography](https://www.arlan.me/vault/kinetic-typography): borrow a tiny resolving drift for the identity name, not a tiled/watery headline effect.
- [The art of color depth](https://www.arlan.me/vault/color-depth): layer gradient body, inset bevel/glow, hover layer, and top light to create tactile buttons.
- [Ghosty reveal](https://www.arlan.me/vault/ghosty-reveal): use a tall feathered gradient and animated `mask-position` for soft image formation.
- [Amo hover button](https://www.arlan.me/vault/amo): borrow bounded hover surprise and deterministic reset, not video-backed puffy lettering.

### Originkit

- [Scroll Text Reveal](https://www.originkit.dev/components/scroll-text-reveal): masked, play-once line/block reveal for selected hierarchy only.
- [Line Ripple Background](https://www.originkit.dev/components/line-ripple-background): sparse responsive line field with scoped pointer influence and lightweight rendering.
- [Hover Image Reveal](https://www.originkit.dev/components/hover-image-reveal): borrow eased image response and active/dimmed hierarchy, not cursor-following media on this product.
- [Stardust](https://www.originkit.dev/components/stardust): borrow varied low-density particles for one result event; reject a permanent background field and external dependency.
- [Shiny Pill](https://www.originkit.dev/components/shiny-pill): borrow a bounded highlight layer for important pills only.
- [Fluid Image Reveal](https://www.originkit.dev/components/fluid-image-reveal): borrow organic soft-edge image formation; implement with CSS masks rather than its WebGL/blob runtime.
- [Spotlight Text](https://www.originkit.dev/components/spotlight-text): borrow restrained local emphasis; never make normal reading pointer-dependent.

Originkit is a Beta reference library. Its Framer-specific code, external dependencies, CDN imports, and WebGL implementations are not production dependencies for Answer Mystery.

## 15. Compliance review before handoff

Verify the real page at mobile and desktop sizes, not just the DOM:

- hierarchy, balance, wrapping, breathing room, alignment, and image crop;
- CTA material, press/focus states, keyboard route, and thumb usability;
- true empty states and real server-derived counts/scores;
- no one-character-per-line collapse, clipped controls, overlaps, horizontal overflow, broken CSS, fake content, or meaningless black screens;
- full-motion and OS-reduced-motion behavior;
- console errors/warnings, cleanup, hidden-tab/off-screen pause, and animation completion;
- no accidental change to routes, server authority, authentication, persistence, or future-Gate scope.

Technical self-review establishes readiness only. It never implies human visual acceptance or `PASS_LOCKED`.

## 16. Studio design contract — Precision Editorial Workbench

The Gate 4 Studio implementation preserves the approved Gate 1C information architecture and treats it as a production content tool rather than a themed game surface.

- Desktop-first working viewports are 1440×900, 1280×800, and 1024×768. Below the desktop threshold the layout may recommend a larger device, but it must not overflow or collapse into one-character columns.
- Navigation, hierarchy, tables, Structure Tree, Preview Canvas, Property Inspector, validation findings, publication tuple, history, and audit evidence take priority over decoration.
- Surfaces use neutral paper/ink tones, hairline borders, restrained green and gold accents, exact alignment, compact radii, and very limited shadow.
- The Test editor remains a real three-column workbench: left structure, center authorized Draft preview, right properties. Question, option, weight, result, and commercial fields are interactive and database-backed.
- Draft preview reuses the locked Client visual assets and content hierarchy. It is an authorized editorial preview, never a public draft URL.
- Saving, conflict, validation, simulation, confirmation, and offline states use readable text, visible focus, `aria-live`, semantic tables, and formal dialogs. Browser `confirm()` and icon-like text glyphs are not used.
- Motion is limited to selection, panel, button, dialog, save, and simulation-result transitions. Client particles, parallax, cinematic reveals, game-lobby styling, glassmorphism, neon SaaS blue, and decorative ink-wash administration are prohibited.
- Technical browser proof and `SELF_REVIEW` establish readiness only. Human Studio visual acceptance remains a separate review gate.

## 17. Gate 5 multi-world design contract

- Home, Explore/Worlds, Intro, Question journey, Result, Collection, and My Mystery all render from the published catalog and the generic runtime. The runtime and scoring are world-agnostic; the Client presentation layer keeps a known theme/order mapping (`client-contract.ts` WORLDS theme keys, className, accents, index labels) that is presentation-only and never resolves tests, questions, or identities. The only hardcoded _content_ fallback is the canonical Three Kingdoms development adapter, which runs only when no PostgreSQL published resolver is configured.
- Collection and My Mystery represent six worlds (未探索 / 已探索 / 已保存身份), never assuming `all attempts = three-kingdoms`. Completed identities show World, Identity/Character, Match, and completed date.
- The immutable ResultSnapshot drives the Result page; refreshing or a later V2 publication never changes it.
- The same locked Gate 1 visual language, tokens, and typography apply to every new world. No per-world re-theming that breaks the shared system.
- No new horizontal overflow at 320 / 375 / 768 / 1440. The pre-existing `MOBILE_320_TOPBAR_POLISH_DEBT` stays recorded, not reworked.
- Browser proof and `SELF_REVIEW` establish readiness only. Human visual acceptance remains a separate review gate.

## 18. Gate 8 Stage Profile V2 truth contract

Stage Profile V2 is an append-only interpretation of immutable completed results. It does not replace, mutate, or reinterpret stored `ResultSnapshot` records, and historical V1 profile rows retain their original semantics.

### 18.1 Source selection and normalization

- A logical test family is the published test identity (`TestAttempt.testId`), not a result character, route slug, publication version, or completion count.
- The canonical observation for each family is its latest completed immutable result. Earlier completions remain visible as retake history but do not multiply that family's static profile weight.
- Dimension values are first averaged within each explored world and then averaged equally across explored worlds. A world with more tests therefore cannot dominate merely through volume.
- Coverage is evidence, not confidence theater. It reports measured dimensions, contributing test families, contributing worlds, and catalog totals separately.
- Maturity grows from independent family/world coverage and longitudinal evidence. Repeating one family can add comparison history but cannot manufacture broad static maturity.

### 18.2 Change, stability, and retakes

- Profile change is deterministic and thresholded: less than `3` is `none`, `3` to less than `8` is `small`, and `8` or more is `notable`.
- Cross-world consistency compares independent world aggregates; longitudinal stability compares immutable checkpoints across time. Missing evidence remains missing and is never filled with invented certainty.
- A retake comparison names the previous and new immutable results and their dimension deltas. Its immediate comparison and its long-term profile impact are distinct fields and distinct UI statements.
- Historical result pages remain pinned to their original result. They may link to a real checkpoint created by that completion; they must never display today's profile as if it were the historical impact.

### 18.3 Checkpoint lifecycle and legacy truth

- A newly completed result creates or reuses exactly one V2 checkpoint under an owner-scoped transaction lock.
- Read reconciliation repairs a missing current checkpoint from real completed evidence. Existing users receive one truthful `LEGACY_BASELINE` at reconciliation time; checkpoints are never backdated into a fictional past timeline.
- Guest-to-user claim creates a user-owned checkpoint from the claimed results exactly once. The guest's old profile snapshot stays immutable, and claim retries are idempotent.
- Every stored V2 checkpoint records its engine version, source model, source fingerprint, canonical result ids, coverage, maturity, reason, and optional triggering result id.
- Pre-Gate-8 repository adapters may compute a current V2 projection for migration compatibility, but cannot claim to persist checkpoint history they do not support.

### 18.4 Recommendation, privacy, and isolation

- Next Mystery selection is deterministic: prefer unexplored worlds, then weak coverage, then useful retake evidence, then a stable catalog fallback. The visible explanation must be derived from the same decision.
- A `PROFILE` share pins an immutable V2 checkpoint and exposes only the public profile-summary allowlist. Owner ids, result ids, source fingerprints, raw answers, identity links, commerce state, rewards, referrals, and internal diagnostics are private.
- Payment, energy, referral, reward, entitlement, and share activity never enter profile aggregation. Personality changes only when the immutable completed-result evidence changes.
- Stage engine mathematics and thresholds are versioned in code. Studio reports versions, coverage, maturity, retakes, timeline health, and diagnostics, but cannot tune profile math or inspect raw answers.

The visual expression remains the archive side of the locked product system: one current profile, evidence before certainty, changes before claims, and a chronological record that distinguishes what was known then from what is known now. Technical browser proof establishes `READY_FOR_HUMAN_REVIEW` only; it never establishes `PASS_LOCKED`.

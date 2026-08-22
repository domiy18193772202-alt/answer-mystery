# Motion Design — 回响门庭 / Silhouette Result Reveal

## Intent

This is the six-second Gate 1A-F2 adaptation of the existing Result Reveal. It preserves the F1 information order and archive transition while replacing the photoreal portrait entrance with the selected Tier 1 identity system: B, the rim-lit layered semi-silhouette.

The character should feel discovered behind a boundary: first the outer contour, then restrained material layers, then the identity copy. It is not a card pull, game reward, rarity reveal, trailer, or spectacle.

## Visual identity

- Product direction: Editorial Fantasy × Modern Game UI × Premium Digital Product.
- Background: warm charcoal `#10110F`; raised surface `#242520`.
- Reading surface: bone `#F1ECE3`; muted bone `#C9C1B4`.
- Core accent: old gold `#B9985C`; Three Kingdoms accent `#A94736`.
- Character asset: Gate 1A-F2 ImageGen output `zhuge-liang-style-b-luminous-relief.png`.
- Character treatment: face unreadable, edge light selective, 2–4 internal dark layers, fan and crown always legible.
- Display voice remains the F1 Chinese editorial serif stack. Noto Serif SC / Noto Sans SC are retained as a deliberate continuity override because exact Chinese legibility matters more than changing the product typography for this proof.

## Motion grammar

- `0.00–0.42s`: the screen starts almost closed; a one-pixel threshold and a dim world seam establish the boundary.
- `0.18–1.84s`: the portrait mask opens laterally from a narrow slit. The image begins partially transparent and slightly larger; contour light resolves before cloth detail.
- `0.36–1.62s`: brand, world label, identity, and interpretation assemble in reading order.
- `1.24–2.42s`: `87%`, its gold rule, and the four traits resolve. The metric remains the dominant data signal.
- `2.52–3.76s`: insight and save surfaces bridge the immersive result into the archive surface.
- `4.14–5.08s`: the save state fills once and confirms; the completed identity holds without a late zoom through `6.00s`.
- No particles, bloom, flash, explosion, rotating score, card flip, or rarity treatment.

## Layout

- Canvas: `390 × 844`, 30 fps, 6 seconds.
- End-state structure and visible copy match Gate 1A-F1.
- The character occupies the right visual layer. Left copy and `87%` remain clear at every frame.
- The rim treatment is a bounded light seam and mask reveal, not a hand-drawn or CSS character substitute. The character itself is always the ImageGen raster asset.

## Reduced motion

Appending `?motion=reduced` resolves directly to the end state. The mask, contour seam, score, save transition, and ambient settle do not animate. `prefers-reduced-motion: reduce` also disables authored CSS transitions and animations.

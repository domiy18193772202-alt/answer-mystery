# Motion Design — 回响门庭 / Result Reveal

## Intent

This is a six-second, single-scene proof for the Zhuge Liang result reveal. It should feel like a threshold opening into an editorial identity artifact, then return the identity to the long-term archive. It is not a game reward, tarot card, rarity pull, AI result card, or promo trailer.

## Visual identity

- Product direction: Editorial Fantasy × Modern Game UI × Premium Digital Product.
- Background: warm charcoal `#10110F`; raised surface `#242520`.
- Reading surface: bone `#F1ECE3`; muted bone `#C9C1B4`.
- Core accent: old gold `#B9985C`; Three Kingdoms accent `#A94736`.
- Display voice: Chinese editorial serif (`Noto Serif SC`, with Song/Sun fallbacks).
- Interface voice: `Noto Sans SC`, with Microsoft YaHei fallback.
- Asset: the generated, historically plausible Zhuge Liang portrait from the Gate 1A-F1 asset set. No synthetic CSS illustration is used.

## Motion grammar

- 0.18s: a narrow threshold opens around the portrait; first movement establishes the world-entry metaphor.
- 0.34–1.58s: brand, world label, identity and editorial interpretation assemble with distinct directions and timings.
- 1.24–2.39s: `87%` and the gold rule resolve as one identity metric; traits follow in reading order.
- 2.52–3.74s: the bone insight and save surface arrive, bridging immersive result to archive UI.
- 4.14–5.90s: save state fills once; copy changes to a confirmed archive state and holds.
- Entrances use different durations/eases; only the portrait receives a restrained late ambient settle.
- Reduced motion: appending `?motion=reduced` resolves all states immediately, with no clip, scale, count, or sliding motion. The CSS media query also suppresses authored CSS animation/transition behavior.

## Layout and anti-patterns

- Canvas is the product viewport: `390 × 844`.
- End-state is built first with a full-height flex content container and 20px safe padding.
- Image, content and hairline structure form three visual layers.
- No particles, glow bloom, rarity labels, badge showers, score wheels, astrology symbols, fake logo, generic gradient hero, or stacked game cards.
- One scene is used intentionally; there are no jump cuts or scene transitions to conceal layout changes.

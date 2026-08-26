# Checkpoint 04 — Generic published runtime

- Gate 5 baseline remains `4adeb2b109241ef1d0375ec8edcd8dc60155e9d4`.
- Client orchestration now resolves a test slug into a current or explicit immutable publication.
- One generic hook owns start/resume, answer, complete, retake, result, and claim for every published test.
- Legacy Three Kingdoms URLs and the non-PostgreSQL canonical compatibility adapter remain available.
- Client code does not import Content Packs or Studio Draft state.
- Root plus Client and Studio TypeScript checks passed after the runtime conversion.
- Live PostgreSQL smoke: Shanhai publication V1 completed 12 answers and returned the immutable result `青鸾传讯者` at display similarity `90.3`.

Status: `SELF_REVIEW_COMPLETE`; human visual acceptance remains pending.

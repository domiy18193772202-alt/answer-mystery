# Gate 3B-F1 Truthfulness and Readability Review

Review state: `READY_FOR_GATE_3B_F1_REVIEW`

## Review target

- Formal world: `三国秘境`
- Formal test: `你在三国会是谁？`
- Real result path: `/test/intro` → `/test/question/1..12` → `/result/reveal` → `/result`
- Runtime boundary: Client-only, browser-local guest flow
- F1 boundary: selected-answer readability and truthful capability copy only
- Human visual and functional acceptance: pending

The real Three Kingdoms route now uses all 12 formal questions and 48 formal options. A guest can enter without authentication, answer one question at a time, return to an earlier question, replace the saved choice, finish the attempt, and receive a result computed by the locked Personality Engine. The real route no longer imports the four-question prototype answer record and does not choose a character with fixed copy, option indexes, or randomness.

## F1 correction boundary

- The fresh Home now identifies the experience as a local guest session, states that the current run produces a local result, and states that no long-term stage profile exists yet. The fabricated `69%`, profile-completeness claim, and historical personality assertion were removed.
- The Three Kingdoms World Entry now describes storage as `当前会话暂存`; unavailable worlds describe the record capability as unopened.
- The real result keeps its existing section structure but labels the temporary state `LOCAL RECORD / 本地记录` instead of implying an archive update.
- Greek and RPG cards retain their locked visual treatment while replacing exact formal-question claims with `内容筹备中`, `开放时间待定`, and `暂未开放`.
- The dark selected ChoiceButton rule now explicitly applies the existing `--color-text-on-dark` token. Geometry, borders, focus ring, spacing, and motion are unchanged.

### F1 computed browser evidence

- Browser-computed selected-copy foreground: `rgb(244, 238, 229)`
- Browser-computed selected surface: `color(srgb 0.186274 0.132 0.108078)`
- WCAG relative-luminance contrast: `13.34:1`, above the required `4.5:1`
- The same selected contrast was measured at 320 × 812, 375 × 812, and 1440 × 900 for mouse and keyboard selection.
- Keyboard selection retained `role="radio"`, `aria-checked="true"`, DOM focus on the selected answer, and the existing solid 3px focus outline.
- An adjacent unselected answer's computed text, surface, border, outline, and shadow styles were unchanged before and after selection.
- Final fresh-Home and completed-result browser tabs reported no warning or error console entries.

## Formal content and Engine path

```text
packages/domain/src/three-kingdoms/v1.ts
  -> apps/client/app/_lib/three-kingdoms-integration.ts
  -> EngineModel
  -> scoreAttempt(...)
  -> rankCharacters(...)
  -> TOP1 characterId
  -> formal displayName / fourKeywords / oneLineResult / threeReasons
```

The production adapter is intentionally inside `apps/client`; `packages/domain` does not import `personality-engine`. The adapter reads the formal Gate 3A export, converts it to the locked Gate 2 contract, validates a complete answer set, calls both Engine operations, and maps TOP1 back to the formal character record. The displayed match value is the Engine TOP1 similarity rounded to one decimal place.

## Local temporary state

- Storage: `sessionStorage`
- Key: `answer-mystery:guest-attempt:three-kingdoms:v1`
- Stored fields: `testId`, `testVersion`, `currentQuestionIndex`, and `answers`
- Stored truth: answers only; Engine output is recomputed deterministically
- Version behavior: an incompatible `testVersion` is discarded
- Integrity behavior: corrupt JSON, invalid indexes, duplicate question entries, unknown questions, unknown options, and question-option mismatches fail safely
- Replacement behavior: selecting an answer again replaces the prior answer for that question
- Availability fallback: if browser storage is unavailable, the current in-memory attempt remains usable
- Cloud semantics: none; no account, anonymous cloud identity, or remote persistence exists

The Intro action stays disabled until session restoration has completed. This prevents a fast click during hydration from briefly reusing a stale completed attempt. The restore microtask also has an unmount guard.

## Real free result

The connected result surface displays only:

- formal character identity
- Engine TOP1 similarity
- four formal keywords
- one formal one-line result
- three formal reasons
- a 12-item record built from formal question and option copy

It does not expose question weights, dimension effects, character vectors, paid reports, purchase controls, cloud-save claims, or fabricated unlocked state. Directly opening `/result` without a complete valid local attempt shows the restart fail-safe instead of a character or match score.

## Browser paths exercised

- Complete guest flow: home → Three Kingdoms world → intro → 12 questions → reveal → result → 12-item answer record
- Back/edit: answer early questions → previous question → confirm original selection is retained → replace it → finish → different expected TOP1
- Refresh/resume: answer through question 5 → reload on question 6 → return to question 5 → confirm saved selection → finish
- Deterministic replay: repeat the same 12-answer Zhuge Liang profile twice and compare identity and similarity
- Distinct profiles: Zhuge Liang (`85.5`) and Lu Bu (`78.1`) both reached their expected formal result
- Fail-safe route: fresh browser-local session → `/result` → restart guidance with no match score
- Reduced motion: completed attempt → `/result/reveal?motion=reduced` → immediate complete result without the reveal skip control
- Keyboard: arrow-key selection updates `aria-checked`, moves DOM focus, and retains the existing visible 3px focus treatment
- Console: no warning or error entries were observed during the final browser review

## Responsive self-review evidence

- 320 × 812 question: document and body `scrollWidth` equal `clientWidth` after the bounded reset fix
- 375 × 812 entry, middle question, keyboard-selected question, and real result: no measured horizontal overflow or clipped primary action
- 375 × 812 fresh Home: the `本地` state ends at x = 344 within the 360px document client width; document and body `scrollWidth` equal `clientWidth`
- 1440 × 900 entry, middle question, and real result: no measured horizontal overflow or clipped primary action

The 320px correction is one line in `apps/client/app/styles/reset.css`: `min-width: min(320px, 100%)`. It preserves the 320px design floor where available while preventing a classic vertical scrollbar gutter from creating a 15px horizontal document overflow. No spacing token, layout system, or component structure changed. The known `--space-7` debt remains recorded and untouched.

### Screenshots

- [Mobile real result, 375 × 812](evidence/01-mobile-result-375x812.png)
- [Mobile entry, 375 × 812](evidence/02-mobile-entry-375x812.png)
- [Mobile middle question, 375 × 812](evidence/03-mobile-question-05-375x812.png)
- [Mobile keyboard focus, 375 × 812](evidence/04-mobile-keyboard-focus-375x812.png)
- [Desktop middle question, 1440 × 900](evidence/05-desktop-question-05-1440x900.png)
- [Desktop real result, 1440 × 900](evidence/06-desktop-result-1440x900.png)
- [Desktop entry, 1440 × 900](evidence/07-desktop-entry-1440x900.png)
- [Minimum-width question, 320 × 812](evidence/08-mobile-question-01-320x812.png)

### F1 screenshots

- [Fresh local-guest Home, 375 × 812](evidence/f1-01-mobile-home-375x812.png)
- [Mouse-selected answer, 375 × 812](evidence/f1-02-mobile-selected-mouse-375x812.png)
- [Keyboard-selected and focused answer, 375 × 812](evidence/f1-03-mobile-selected-keyboard-focus-375x812.png)
- [Local-record result, 375 × 812](evidence/f1-04-mobile-result-local-record-375x812.png)
- [Selected answer without overflow, 320 × 812](evidence/f1-05-mobile-question-selected-320x812.png)
- [Fresh local-guest Home, 1440 × 900](evidence/f1-06-desktop-home-1440x900.png)
- [Selected answer, 1440 × 900](evidence/f1-07-desktop-selected-1440x900.png)
- [Non-Zhuge neutral result, 1440 × 900](evidence/f1-08-desktop-non-zhuge-result-1440x900.png)

These images are browser-review evidence, not source assets and not a substitute for human acceptance.

## Prototype-only areas remaining

- `/result/share`: Gate 1 share/download visual prototype; it still contains the prior Zhuge Liang fixture and is not linked from the real Gate 3B result
- `/collection`: Gate 1 prototype route, still reachable through the local prototype bottom navigation; it contains historical visual fixture data, is not connected to Gate 3B real user state, and is not accepted as real archive or profile behavior
- `/my-mystery`: Gate 1 prototype route, still reachable through the local prototype bottom navigation; it contains historical visual fixture data, is not connected to Gate 3B real user state, and is not accepted as real archive or profile behavior
- `apps/client/app/answer-record.ts`: retained prototype fixture with no import in the real Three Kingdoms route

## Known risks and review points

- Only Zhuge Liang has an approved character-specific Luminous Relief asset. Other real TOP1 characters intentionally use the existing neutral Three Kingdoms threshold image so the UI never labels Zhuge Liang artwork as another character. Character-specific assets for the remaining formal cast require a later authorized visual phase.
- F1 changes only the selected answer's inherited text token. Browser-computed contrast is `13.34:1`, while mouse, keyboard, focus, and adjacent unselected states are technically unchanged; perceived readability remains subject to human review.
- `sessionStorage` is tab-session storage, not durable storage across every browser lifecycle and not cloud synchronization.
- The local result is deterministic for the current locked content/model versions, but human review must still judge question readability, interaction clarity, result correctness, and the real mobile/desktop experience.
- Browser evidence and automated checks establish technical readiness only; they do not establish human visual or functional acceptance.

## Scope boundaries retained

- Gate 2 Engine runtime files are untouched.
- The formal Three Kingdoms `v1.ts` model and default `contracts.ts` are untouched.
- Studio source is untouched.
- No database, API persistence, authentication, anonymous cloud identity, payment, referral, points, analytics, Stage Engine, or external service was introduced.
- No third-party runtime dependency was added. Client adds only the required workspace dependencies on `@answer-mystery/domain` and `@answer-mystery/personality-engine`.
- No file has been staged, committed, or pushed for this work order.

Human Gate 3B-F1 source and browser review is required before a Gate 3B baseline commit or any later Gate work.

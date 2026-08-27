# Gate 5.5 F1 — Browser Evidence

Date: 2026-08-27
Gate: GATE_5_5_F1_CLIENT_CLOSEOUT
Target: http://localhost:3100/

## Tested viewport matrix

- 1440x900
- 1280x720
- 375x812
- 320x568

## Tested states

Seven final states were captured across all four viewports:

- Home
- Worlds
- Collection empty state
- My Mystery empty state
- Three Kingdoms question
- Shanhai world
- Saved Shanhai result

Total final screenshots:

28

## Browser measurements

The F1 browser pass recorded 28 measured page states.

Reported results:

- Horizontal overflow detected: 0
- Broken world images detected: 0
- Runtime references to original Gate 5.5 PNG assets detected: 0
- Mobile bottom navigation obstruction at page bottom: not observed
- Browser console warnings/errors during the final checked flow: 0

## Image runtime verification

The final four Gate 5.5 world assets are WebP.

Final asset total:

730926 bytes

The local server returned the optimized world assets as:

Content-Type: image/webp

The final Client runtime no longer references the original Gate 5.5 PNG files.

## Visual review

The final F1 screenshots were visually checked before the Computer Use safety stop.

No additional layout, clipping, image-quality, copy, or responsive issue requiring a source change was reported in that pass.

## Native keyboard verification

Automated Computer Use did NOT establish native keyboard traversal and was stopped by its Windows browser safety gate.

Native keyboard behavior was subsequently verified manually by the human reviewer using the real local browser and physical/system keyboard.

See:

keyboard-tab-evidence.md

## Result

VIEWPORT_MATRIX=PASS
FINAL_SCREENSHOT_COUNT=28
MEASURED_STATE_COUNT=28
HORIZONTAL_OVERFLOW=0
BROKEN_WORLD_IMAGES=0
LEGACY_GATE55_PNG_RUNTIME_REFERENCES=0
MOBILE_BOTTOM_NAV_OBSTRUCTION=NO
FINAL_BROWSER_CONSOLE_ERRORS_OR_WARNINGS=0
REAL_NATIVE_TAB_VERIFIED=YES_MANUAL_HUMAN_REVIEW

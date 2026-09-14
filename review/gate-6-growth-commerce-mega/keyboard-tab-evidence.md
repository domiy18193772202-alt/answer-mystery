# Native keyboard verification — FINAL

## Automated-browser attempt — historical only

The earlier automated/in-app browser attempt did not establish native operating-system keyboard traversal.

AUTOMATED_NATIVE_KEYBOARD_ACCEPTANCE=NO
COMPUTER_USE_RUNTIME_USED=YES
NATIVE_OS_INPUT_SENT_BY_AUTOMATION=NO
SCRIPTED_DOM_KEYBOARD_USED=NO

This historical attempt is retained only to prove that scripted keyboard input was not falsely represented as native keyboard evidence.

## Final human native-keyboard review — 2026-08-28

The human reviewer manually opened the real local Client in Chrome and used the physical/system keyboard.

REAL_NATIVE_TAB_VERIFIED=YES
VISIBLE_FOCUS=PASS
TAB_FORWARD=PASS
SHIFT_TAB_REVERSE=PASS
FOCUS_MOVEMENT=PASS
FOCUS_TRAP_OBSERVED=NO
HOME_FOCUS_STUCK=NO
ENTER_NAVIGATION_ACTIVATION=PASS
ESCAPE_APPLICABLE=NO
ESCAPE_CLOSE=NOT_APPLICABLE

Escape is not claimed as PASS because no applicable dialog or drawer was part of the tested path.

ACCESSIBILITY=PASS_MANUAL_NATIVE_KEYBOARD
NATIVE_KEYBOARD_REVIEW=PASS
HUMAN_NATIVE_KEYBOARD_ACCEPTANCE=PASS
FINAL_NATIVE_KEYBOARD_BLOCKER=CLOSED

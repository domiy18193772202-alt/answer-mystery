# Gate 1C Studio Interaction QA

## Environment

- Browser: Codex in-app Browser, production Next.js preview at `http://localhost:3001`.
- Primary viewport: 1440×900.
- Additional viewports: 1280×800, 1024×768.
- Console: no error / warning entries after the final route and interaction sweep.
- Browser reports `prefers-reduced-motion: reduce`; Simulator therefore uses the explicit 80ms reduced-motion branch during this QA session.

## Flow A — Overview to Test Editor

Status: PASS

1. Opened Studio Overview and followed `继续编辑三国秘境` to `/tests/three-kingdoms`.
2. Verified Q1 is selected by default.
3. Selected Q2 and verified:
   - center prompt changed from Q1 to `主公已经做出明显错误的决定，而所有人都在等你先开口。`;
   - right heading changed to `Q2 属性`;
   - Q2 exposes a visible `当前` label and `aria-pressed="true"`.
4. Switched from 编辑 to 计分.
5. Adjusted 决策温度 from `-12` to `-10`, then to `+15`; both slider value and visible output updated in real time.
6. Switched Preview from Mobile to Desktop and verified `aria-pressed="true"` on Desktop.
7. Screenshot: `02-test-editor-1440x900.png`.

## Flow B — Character Model

Status: PASS

1. Used sidebar route `/characters/zhuge-liang`.
2. Adjusted 社交动能 from `42` to `61`.
3. Adjusted 风险姿态 from `31` to `44`.
4. Verified both visible outputs and slider accessibility values changed, and status changed to `本地模型 · 有未保存调整`.
5. Verified all eight labeled sliders remain present.
6. Reloaded after the interaction probe to capture the baseline review state in `03-character-model-1440x900.png`.

## Flow C — Model Simulator

Status: PASS

1. Used sidebar route `/simulator`.
2. Verified initial Idle state.
3. Clicked Run Simulation; Running intermediate state was observed during the browser probe.
4. Verified Complete state, updated timestamp, changed fixed distribution, and three visible warning items.
5. Verified the page labels data as `Prototype Simulation Data` and `FIXED PROTOTYPE DATA · NO PERSONALITY ENGINE`.
6. In the final reduced-motion browser pass, Running intentionally completes in 80ms; the saved screenshot records the Complete state.
7. Screenshot: `04-simulator-1440x900.png`.

## Navigation and secondary states

- Overview, Tests, Character Model and Model Validation links route successfully.
- Current route uses `aria-current="page"` plus visible `当前` text.
- Clicking `世界 Later` keeps the user in context and displays `世界将在后续 Gate 开放`.
- Prototype save / preview controls only update local status text and do not publish.

## Keyboard, focus, selected and hover

- Tab-key probe produced a 3px solid high-contrast focus ring with 2px offset on a navigation link.
- Selected navigation and question states include `当前` text and ARIA state, not only color.
- Hover probe on `继续编辑三国秘境` changed the primary surface from the deep teal accent to a darker teal, while the label remained visible.
- Tabs, buttons, links and sliders are native focusable controls.

## Viewport verification

### 1440×900

- PASS: full sidebar, three-column Test Editor, Character Model and Simulator fit without horizontal overflow.
- PASS: all persistent primary actions visible.

### 1280×800

- PASS: editor computed columns were `216px 411px 322px`.
- PASS: document `scrollWidth` equaled `clientWidth` (`1265px` after scrollbar allocation).
- PASS: Q2, Desktop toggle and 计分 tab remained visible and usable.

### 1024×768

- PASS: editor computed columns were `204px 569px`; Property Panel continues below in document order.
- PASS: document `scrollWidth` equaled `clientWidth` (`1009px` after scrollbar allocation).
- PASS: panels did not overlap; text did not break; core structure and Preview remained usable.
- Screenshot: `05-test-editor-1024x768.png`.

## Browser result

```text
ROUTES=PASS
FLOW_A=PASS
FLOW_B=PASS
FLOW_C=PASS
CONSOLE_ERRORS=NONE
HYDRATION_ERRORS=NONE_OBSERVED
RESPONSIVE=PASS
BROWSER_QA=PASS
```

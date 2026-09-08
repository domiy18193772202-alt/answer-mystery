# Gate 9 F1 — WeChat Native Screenshots

## Evidence class

All 20 PNG files in `f1-screenshots/` were captured from the WeChat Developer Tools mini-program simulator through its open service port and `miniprogram-automator@0.12.1`. They are not H5/browser screenshots.

```text
WECHAT_DEVTOOLS_VERSION=2.02.2607171
WECHAT_BASE_LIBRARY_SDK=3.17.2
WECHAT_DEVTOOLS_AUTOMATION=PASS
WECHAT_SIMULATOR_SCREENSHOTS=20
REAL_DEVICE_REVIEW=PENDING
HUMAN_ACCEPT=PENDING
```

The automation is reproducible with `scripts/gate-9/capture-wechat-native-f1.mjs`. Its temporary external dependency runtime was installed outside the repository and removed after capture; neither that runtime nor a dependency cache is included in this review package.

## Device matrix

| Review  | DevTools model     | Logical screen | Logical window | DPR | Safe area                       | Result |
| ------- | ------------------ | -------------- | -------------- | --: | ------------------------------- | ------ |
| primary | iPhone 12/13 (Pro) | `390 × 844`    | `390 × 671`    |   3 | top 47, bottom 810, `390 × 763` | PASS   |
| narrow  | iPhone 5           | `320 × 568`    | `320 × 456`    |   2 | top 20, bottom 568, `320 × 548` | PASS   |

DevTools may export PNGs at an auto-fit display scale, so the bitmap files do not necessarily have the same pixel dimensions as `screenWidth × screenHeight`. The logical viewport and safe-area values above come directly from `wx.getSystemInfoSync()` in the signed automation receipt and are the authoritative sizing evidence.

After the narrow run, the original DevTools device configuration was restored byte-for-byte and the project was reopened. A follow-up system check again reported `iPhone 12/13 (Pro)`, width `390`.

## Required screen matrix and SHA-256

| Required screen     | 390-class file            | SHA-256                                                            | 320-class file                      | SHA-256                                                            |
| ------------------- | ------------------------- | ------------------------------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------ |
| HOME                | `HOME.png`                | `8c5e9d963ba49f6fc3e12b5a1d91d7430932aba60f63ca709af01db223b2cdc9` | `SMALL_320_HOME.png`                | `1f88e761e03fc2da75a28c0e2d12d010321c647853dcfb7af1550223b5d38cb3` |
| WORLD               | `WORLD.png`               | `af6078196caf70b0180ba1b72e5e30383711d70d4d10ac27cbf60f03f3864fda` | `SMALL_320_WORLD.png`               | `f1eaf48340426b4349b20f7816eaa8bbdce18fc9de7bdf4c7c7b3f46df1ec61a` |
| QUESTION_NORMAL     | `QUESTION_NORMAL.png`     | `b11e596b535a3db4e245f26eaff76e0678c80b4ab0f5dcae0149ff6a0568c7af` | `SMALL_320_QUESTION_NORMAL.png`     | `4e73a6260c22803d910d9e618c29fa53c2e8ffd5637021a869ed1e90af00da4b` |
| QUESTION_RANKING    | `QUESTION_RANKING.png`    | `74d91d12b0ba7839e2923773f5500457b22e85557362ecff1beb49c417e96910` | `SMALL_320_QUESTION_RANKING.png`    | `f864c922f70be0a548172218de285b2693a87049bdc36d505e0f4ba31136c58c` |
| QUESTION_ALLOCATION | `QUESTION_ALLOCATION.png` | `08d9de6024a0445dda528810bb4808cae31ef6235276c71bef45439341c3cb4b` | `SMALL_320_QUESTION_ALLOCATION.png` | `2fcb6630a5823c5464a94fbc5583c9ad5db84d97cff2c55989e4d81e8b638d4a` |
| RESULT_TOP          | `RESULT_TOP.png`          | `ed7c3f6792687e336d1d16cd711dcecb2ba88fee3797e5ae82f9c3e25d172ff5` | `SMALL_320_RESULT_TOP.png`          | `3c83829c3cf763b016f0b331cb293eef36a00d420b95c880aea021a8db74b35e` |
| RESULT_WHY          | `RESULT_WHY.png`          | `25bc588b3357e39d4c32662740a9028e4a21019a40ffd25e599322c5782b940e` | `SMALL_320_RESULT_WHY.png`          | `1cbb93b0f083c46cfb1b173e8641804d9f7293030a72eddabdb29856cce41f09` |
| RESULT_DIFFERENCE   | `RESULT_DIFFERENCE.png`   | `fa005f766133736ad18d2b7d2e3d91f0e6869ec88852c821669ecb279a36e436` | `SMALL_320_RESULT_DIFFERENCE.png`   | `d23ba9e6aad0939e43513f94913cc1f3ad38c330fc7b4e616c5903a01a8a15d3` |
| RESULT_CHARACTER    | `RESULT_CHARACTER.png`    | `e18beabb9ec96427775edc0d7e2709e6968b97cafee6572ac8bb64358c52eaff` | `SMALL_320_RESULT_CHARACTER.png`    | `ab28f1991baf76300fcb31254699d2bb3534ac6b01ff51b8e40351159bfafcc1` |
| MINE                | `MINE.png`                | `a4f0e488383cf4474f059776929a5692895123216f2cc749467c8abe27ddb297` | `SMALL_320_MINE.png`                | `f0a75f53af1721ca2ad48c99ebf30810add8c846726d49eb63800746aa4cc83c` |

## Automation receipts

| Receipt                                            | Bytes | SHA-256                                                            | Result |
| -------------------------------------------------- | ----: | ------------------------------------------------------------------ | ------ |
| `f1-screenshots/automation-receipt.json`           |  4920 | `b82e8c8b84f23f075868a2cb8886180e7e970715f42526e17522bfeb44279f24` | PASS   |
| `f1-screenshots/automation-receipt-small_320.json` |  4886 | `59bc0aaa5b1a6a8c0b743b64d50d084f6706a168595f6b5c5e3f94895cddebcd` | PASS   |

Both receipts report:

- `enableDebug=false`;
- vConsole selectors absent on HOME, WORLD, RESULT, and MINE;
- zero JavaScript exceptions;
- all ten required screen names and native page paths;
- completed 18-question flow;
- exit and re-entry resumed at `2 / 18` after “先离开”.

The primary receipt contains one WeChat deprecation warning for `wx.getSystemInfoSync`; it is a tooling/API migration warning, not an exception or failed flow. The narrow receipt contains no console messages.

## Visual review observations

- The result first screen is character-led: the registered Zhuge Liang portrait is visible, with layered dark/light relief and the one-line personality result beneath it.
- “为什么是这位人物”, “你们之间的三处差别”, and the later “人物档案” section were captured at deliberate semantic scroll positions.
- The character archive remains later than the personality result and does not turn the first screen into an encyclopedia card.
- Normal, ranking, and allocation questions keep the accepted control structure, fixed bottom action area, long-Chinese wrapping, and safe-area padding.
- On the 320-class simulator, no required screen shows horizontal overflow, clipped fixed actions, or an orphaned final character in the Mine title.
- The ranking idle marker reads `待`, not the ambiguous `·`.

## Evidence boundary

These captures prove the LOCAL_REVIEW build in WeChat Developer Tools. They do not prove a physical iPhone/Android device, formal WeChat review, production HTTPS/domain configuration, real WeChat login, commercial asset approval, push, or deployment.

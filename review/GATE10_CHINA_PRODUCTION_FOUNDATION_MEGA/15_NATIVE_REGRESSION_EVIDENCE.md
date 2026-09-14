# WeChat Native Regression Evidence

证据类别：`WECHAT_DEVTOOLS_NATIVE_SIMULATOR`，不是实体手机人工验收。
微信开发者工具：`2.02.2607171`
自动化客户端：`miniprogram-automator@0.12.1`
运行方式：连接已由官方 CLI 打开的 `apps/wechat-miniapp/dist`。

## 两个尺寸

| 目录                           | 模型               | screen  | window  | 结果 |
| ------------------------------ | ------------------ | ------- | ------- | ---- |
| `native-screenshots/width-390` | iPhone 12/13 (Pro) | 390×844 | 390×671 | PASS |
| `native-screenshots/width-320` | iPhone 5           | 320×568 | 320×456 | PASS |

每个尺寸均真实走过 HOME → WORLD → QUESTION → 完成 18 题 → RESULT → MINE：

- 5 张页面截图；
- `answeredQuestions=18`；
- `portraitState=ready`；
- console messages 0；
- JS exceptions 0；
- HOME/WORLD/RESULT/MINE vConsole selector 均 false；
- 手工逐张查看 10 张 PNG：没有横向溢出；固定 footer/action 在 320px 下仍可用；标题未异常断裂；结果人物 fallback/portrait 正常；长内容只发生预期纵向滚动。

## DevTools 环境保护

为自动化临时切换的微信开发者工具设备配置先做字节备份，结束后恢复。恢复前后 SHA-256 均为：

`e3997e3b291a5ae689440431babbf041c5d7995cfba8e7d6d3fc7be84fe53d66`

临时备份已删除；Gate 10 DevTools 进程最终为 0。用户自己的微信桌面进程未触碰。最后只读 reopen 核对为 iPhone 12/13 Pro、390 宽 HOME。

## Evidence hashes

| 文件                                |   bytes | SHA-256                                                            |
| ----------------------------------- | ------: | ------------------------------------------------------------------ |
| `width-320/automation-receipt.json` |   3,604 | `04df12fdf6f36fe7d7fd267f854211a742ac0a192593ce53f86ffd2b772b074e` |
| `width-320/HOME.png`                | 127,107 | `91896ae5572e82f3c189dd35e9218cc93d6445a0796a71710b53fb3f678d767f` |
| `width-320/MINE.png`                | 113,871 | `be7b1fb25ee0aa9aaaa7480432ad5993e3057e72b269c43bb86cb4041c5c7e67` |
| `width-320/QUESTION.png`            | 101,664 | `0f86f4a3241f4c409596e45f37ccb0394d5b50c11510ba7308d9f2682d474f13` |
| `width-320/RESULT.png`              | 238,498 | `541bad3a918dd2938b67b44b711e750c49c0b7a001f8d864c3c1b012ce8b87f2` |
| `width-320/WORLD.png`               | 136,159 | `8328f6e3035dd7ba38a5dcbfac04997052bfb3c21d2b65d16349793492fb5407` |
| `width-390/automation-receipt.json` |   3,614 | `84acb925b8e06de45bb24eb9cd3d929be7b13738b4e08ca58d940f3401c86d58` |
| `width-390/HOME.png`                | 111,053 | `186cffd217d255a5e9d21c38ca76be6b581063fcabbf194531322616f7dda012` |
| `width-390/MINE.png`                |  94,926 | `06650aa85f6054a019da0f5075dc6feeab7ce1f8ddc14760f81e8ce8608d042e` |
| `width-390/QUESTION.png`            |  79,984 | `a36212c21748a8127d0b57263398191fdb61d47157649e22032cfb18f2288006` |
| `width-390/RESULT.png`              | 190,216 | `24377684884dc01eaabe3865eba50794142fda23692d8a5f15491afeb7be2a89` |
| `width-390/WORLD.png`               | 108,363 | `18239f7711daf37e58b41d50ea92252d022223b96d4754bb220c263904c93659` |

## 限制

该自动化证明 Taro 构建在微信开发者工具原生运行时的布局与基本交互回归，不证明：真实 AppSecret/code exchange、真实 HTTPS/domain、实体手机网络/字体/性能、微信审核、商业素材授权。

```text
WECHAT_NATIVE_REGRESSION=PASS_WECHAT_DEVTOOLS_390_AND_320
REAL_DEVICE_REVIEW=PENDING
```

# Test and Build Summary

## Gate 9 目标检查

| 检查                     | 状态 | 证据                                                                     |
| ------------------------ | ---- | ------------------------------------------------------------------------ |
| pnpm frozen install      | PASS | lockfile 已同步，`Already up to date`                                    |
| workspace peer check     | PASS | `pnpm peers check`                                                       |
| foundation check         | PASS | `pnpm check:foundation`                                                  |
| TypeScript               | PASS | root `tsc` + apps typecheck；miniapp strict typecheck                    |
| Gate 9 scoped ESLint     | PASS | miniapp source/config、presentation、miniapp routes、Gate 9 scripts/test |
| Target tests             | PASS | 3 files，36/36 tests                                                     |
| Fixture determinism      | PASS | 连续生成 hash 完全一致                                                   |
| Result projection        | PASS | Gate 8 accepted result experience tests included                         |
| Profile projection       | PASS | Gate 8 Stage Profile V2 tests included                                   |
| API contracts            | PASS | dedicated header/token + full start/save/complete/result route chain     |
| weapp build              | PASS | Taro 4.2.1 webpack build                                                 |
| project/output integrity | PASS | 7 pages、2 tabs、0 missing outputs、0 WebView                            |
| package-size audit       | PASS | 主包 757016 bytes / 739.27 KiB                                           |
| H5 auxiliary build       | PASS | 仅用于 320/375 本地视觉走查，不算微信证明                                |
| `git diff --check`       | PASS | 最终复审前重跑并记录在 receipt                                           |

## 36 个目标测试覆盖重点

- 六世界和精确题量：18/15/16/16/20/15，100 个唯一问题 ID。
- 本地 fixture 没有 weights、vectors、匹配算法和图片。
- 仅首页/我的两个 tab；没有 WebView。
- 六种题型、完整游客本地流程、历史、时间线、本地阶段画像真实空态。
- 返回已答题目的 draft 恢复回归。
- 本地结果不会因不同答案伪装成真实计算结果。
- 分享 payload 最小化；retake 变化只突出最大三项。
- 环境 URL 安全约束与明确 endpoint 表面。
- miniapp client header、opaque token、无 cookie、WeChat exchange 未配置/拒绝 AppSecret 注入。
- 真实 Next route handler 的 guest start/save/complete/result 生命周期。
- Gate 8 结果展示与 Stage Profile V2 既有测试继续通过。

## Root aggregate 的继承阻塞（不归因于 Gate 9）

完整 root `pnpm test` 曾运行到 `30` 个 test files、`422` tests passed、`3` skipped，但有 3 个既有失败：

1. Gate 8 F3 content test 依赖 Gate 8 正式工作树中未提交的 review JSON；独立 Gate 9 工作树按要求没有复制旧 review 临时文件。
2. unit cross-bundle 测试在 root 缺少 `@answer-mystery/application` package link；对应测试/业务源未被 Gate 9 改动。
3. Gate 1C 仍期待英文 `Preview Canvas`，而基线已提交源为中文“页面预览”；对应源未被 Gate 9 改动。

完整 root `pnpm lint` 的 27 个 error 全部位于未触及的 `scripts/gate-7/final-browser-capture*.mjs`。因此本回执只声明 `LINT=PASS_GATE9_SCOPE`，不把继承的 root aggregate 描述成绿色。

## 构建警告

weapp build 通过，但 Taro 报告 `common.js` 约 304 KiB 且无 async chunks。这是体积治理提示，不是构建失败；实际包体分类见 `06_PACKAGE_SIZE.md`。

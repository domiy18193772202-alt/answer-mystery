# Answer Mystery Gate 9 — Start Here

## F1 当前审查结论

Gate 9 F1 已完成原生微信开发者工具自动复验、安全收口、当前 18 题服务端生命周期和人物主视觉修复。它不是 WebView 套壳，没有第二套人格算法，也没有加入支付、提现、生产数据写入或正式生产发布能力。

当前交付状态是“可提交 Gate 9 F1 最终人工复审”，不是 HUMAN ACCEPT、真机验收、体验版发布或生产就绪。`01`–`12` 保留 Gate 9 foundation 首轮证据；发生状态冲突时，以 `13`–`17` 的 F1 证据为准。

```text
ANSWER_MYSTERY_RESULT=READY_FOR_GATE9_F1_FINAL_HUMAN_REVIEW
HUMAN_ACCEPT=PENDING
PRODUCTION_DEPLOYED=NO
```

## 最快审查顺序

1. 看 `17_F1_FINAL_RECEIPT.md`，先确认 F1 技术结论和仍然保留的人工边界。
2. 看 `14_F1_WECHAT_NATIVE_SCREENSHOTS.md` 与 `f1-screenshots/`，审查两档真实微信模拟器证据。
3. 看 `15_F1_CROSS_GUEST_SECURITY.md`，确认 Guest A/B 双向隔离与 client-subject 无 authority。
4. 看 `16_F1_CURRENT_CONTENT_LIFECYCLE.md`，确认当前正式内容的 18 题 server-bound 链路。
5. 看 `13_F1_NATIVE_SECURITY_VISUAL_REVIEW.md`，确认 vConsole、canonical result、人物资产、重复逻辑与冻结区。
6. 如需回看 foundation 架构，再看 `01`–`12`。

## 核心交付

- 独立工作树：`D:\Projects2\answer-mystery-worktrees\gate9-wechat-miniapp`
- 分支：`codex/v1-gate9-wechat-miniapp`
- 基线：`50d78cd5b3091fc3ca31584e6618a65730f2e2ef`
- 小程序源：`apps/wechat-miniapp`
- weapp 产物：`apps/wechat-miniapp/dist`
- 微信项目配置：`apps/wechat-miniapp/project.config.json`
- 共享展示层：`packages/presentation`
- 小程序后端适配路由：`apps/client/app/api/miniapp`
- 自动测试：`tests/gate-9-wechat-miniapp.test.ts`

## 已证实

- 六个已接受世界，题量严格为 `18 / 15 / 16 / 16 / 20 / 15`，合计 100 题。
- 目录和页面动态读取 catalog；没有“最多六世界”的实现上限。
- 两个 tab：`首页`、`我的`；七个原生页面产物；阶段画像/时间线在 subpackage。
- 游客无需授权即可完成测试、查看完整基础结果、回看历史并再测。
- 结果展示复用 Gate 8 pure projection；匹配、ResultSnapshot 与 Stage Profile 仍以既有服务端为唯一真相。
- 原生分享 payload 不含答案、完整画像、账号信息和内部 ID。
- 当前 18 题三国内容已通过真实 route/application/server lifecycle；六世界题量为 `18 / 15 / 16 / 16 / 20 / 15`。
- Guest A/B 双向越权矩阵通过；伪造 `X-Answer-Mystery-Client-Subject` 不会获得 authority。
- WECHAT_DEV/PRODUCTION_FUTURE bundle 中 vConsole/debug wiring 和本地人物审查资源均为 0。
- canonical result 缺少 accepted experience 时 fail closed，不会 fallback 到 LOCAL_REVIEW 开发占位。
- 人物结果首屏恢复注册人物主视觉；loading、failure、no-image fallback 均存在。
- weapp 构建和项目完整性检查通过；主包 `1863660 bytes / 1819.98 KiB`；LOCAL_REVIEW 六张人物图 `1103084 bytes`；7 页面、2 tabs、0 WebView。
- 微信开发者工具已在 iPhone 12/13 (Pro) 390px 与 iPhone 5 320px 两档完成 18 题和 10 个必需页面复验，共 20 张原生截图；vConsole 均不可见。

## 仍待外部或人工确认

- 已有微信模拟器证据，但未进行物理真机、预览二维码或微信正式审核验收。
- 微信项目已使用用户提供的 AppID 打开；服务端 AppSecret、真实微信登录、正式 HTTPS 服务与合法域名仍未配置。
- 个人主体服务类目仍是外部注册阻塞项。
- 注册人物资产仍为 `pending-human-review` 且 `commercialUseApproved=false`，只作为本地审查证据。
- 未 commit、push 或 deploy。

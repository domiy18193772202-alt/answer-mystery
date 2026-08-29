# Gate 0–6 保护区回归

> 内部检查点，非最终验收。浏览器 URL policy 阻塞剩余实测；没有生成最终 Review ZIP，也未标记 READY。

## 当前执行结果

| 检查                              | 实际结果                              | 证据                                    |
| --------------------------------- | ------------------------------------- | --------------------------------------- |
| Foundation                        | PASS                                  | logs/foundation-final-01.log            |
| ESLint                            | PASS                                  | logs/lint-final-01.log                  |
| Root + Client + Studio TypeScript | PASS                                  | logs/typecheck-final-01.log             |
| 全量 Unit + 60k Simulator         | 27 files，414 passed，1 专项导出 skip | logs/unit-and-simulator-final-01.log    |
| PostgreSQL 全量                   | 7 files，138 passed                   | logs/integration-final-01.log           |
| Gate 7 payload 增补后             | 1 file，12 passed                     | logs/gate7-payload-regression-final.log |
| Client optimized build            | PASS                                  | logs/client-build-checkpoint.log        |
| Studio optimized build            | PASS                                  | logs/studio-build-checkpoint.log        |

Gate 6 Profile、Growth、Commerce 与 HTTP security 在全量 PostgreSQL 集成中执行；旧江湖、旧版本 pinning、Guest Claim、ResultSnapshot immutability、阶段画像跨世界过滤均有专项覆盖。没有启用真实支付或生产账号。

本轮新增 payload 检查不改变业务代码。最后文档/测试编辑后的 lint/typecheck/format/diff 以 verification 更新日志为准。格式债务必须区分既有冻结 Gate 6 文件与 Gate 7 新变更；不得为全仓格式绿灯去改已冻结历史。

## 保护方法

旧 Engine 单选评分逐值等价；底层 `engine.ts` diff 为零。新版完整 ranking 和偏好只保存在新结果路径；既有 old top5 数据不回填。旧 DB schema 到新 schema 的迁移重复运行两次，验证原列与历史结果不变。退役目录只使旧主线不再用于当前新用户入口，不删除历史。

自动测试 PASS 不代表最后浏览器、原生键盘或人工视觉通过。

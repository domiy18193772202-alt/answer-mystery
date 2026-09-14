# Duplicate and Dead Code Audit

## 工具能力

用户所称“马尾辫插件”未安装，当前 Skills/Plugins/MCP 中也没有同名或可调用的专用工具：

```text
PONYTAIL_PLUGIN_AVAILABLE=NO
```

没有安装未知全局工具。等价审计使用 repository `rg`、TypeScript typecheck、scoped ESLint、test import graph、production build 与 readiness zero-hit scan。

## 唯一定义检查

| 关注点                    | 结果 | 说明                                                                                                |
| ------------------------- | ---- | --------------------------------------------------------------------------------------------------- |
| WeChat provider           | PASS | Real/Disabled/Test 三个实现都在同一 `wechat-identity.ts` contract 内，没有平行 service。            |
| Server env parser         | PASS | 生产 server 配置仍由 `loadServerRuntimeConfig` 单点解析。                                           |
| Miniapp build guard       | PASS | Taro config 单点验证 public origins/mode；readiness script只做独立审计，不做另一套 runtime parser。 |
| Asset resolver            | PASS | `resolveMiniappAssetUrl` 是小程序人物资源的唯一环境解析入口。                                       |
| Authority resolver        | PASS | `resolveMiniappAuthority` 同时解析 Guest/WeChat，不复制每条 route。                                 |
| Identity claim path       | PASS | Web 与微信都调用既有 `claimGuestHistory`，没有第二套 history move。                                 |
| Result/Profile algorithms | PASS | miniapp 只读 projection；没有 personality/result/profile 计算复制。                                 |
| Temporary native tooling  | PASS | capture/switch scripts只产生 review evidence；临时 automator runtime 已移出并删除，不在仓库。       |
| Dependencies              | PASS | 没有新增 dependency 或 lockfile diff；只增加 root readiness script。                                |

## Frozen-zone path audit

最终 diff 对下列冻结路径为 0 hit：

- `content-calibrations/gate-8-f3/`
- `packages/personality-engine/`
- `packages/application/src/stage-profile*`
- `packages/application/src/profile*`
- `packages/domain/src/result*`
- `packages/domain/src/published*`

相关既有测试继续验证 6 worlds、100 questions、325 options、136 characters 与固定人格/结果/画像语义。

```text
DUPLICATED_PERSONALITY_LOGIC=0
DUPLICATED_RESULT_CALCULATION=0
DUPLICATED_PROFILE_AGGREGATION=0
F3_CONTENT_CHANGED=NO
ENGINE_CHANGED=NO
CHARACTER_VECTORS_CHANGED=NO
STAGE_PROFILE_SEMANTICS_CHANGED=NO
PUBLISHED_HISTORY_SEMANTICS_CHANGED=NO
```

## 保留而非删除的历史结构

三个 Gate 7 capture 脚本有 inherited lint errors，但不属于 Gate 10 dead-code 删除授权；删除它们会破坏历史证据链。`db:migrate` 的 local-only guard 也不是 dead code，而是防误写边界。没有为减少行数重构这些区域。

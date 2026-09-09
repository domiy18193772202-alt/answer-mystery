# Duplicate and Dead-code Audit

`PONYTAIL_PLUGIN_AVAILABLE=NO`。当前 Skills、Plugins、MCP 和仓库依赖中没有名为“马尾辫”或 Ponytail 的可调用重复代码工具；没有安装未知全局工具。仓库中 `pony tail` 的产品内容命中只是 Gate 7 人物剪影/美术提示词，不是工具或依赖。

## 单一生产定义

定向符号扫描结果：

- `AccountLifecycleService` interface 1 个、`createAccountLifecycleService` factory 1 个；HTTP 路由不复制删除规则。
- `AccountLifecyclePersistence` port 1 个；in-memory 与 PostgreSQL 是同一 port 的两个环境 adapter。
- 精确 `RateLimitStore` interface 1 个；`RateLimitStoreReadiness` 是状态 DTO，不是第二套 store。
- `migrationPlan()` 1 个；status、dry-run、local runner、production runner 共用 `migration-support.mjs`。
- `inspectCommercialAssetWorkflow()` 1 个；check、build、readiness 和 tests 复用同一检查器。
- 精确 `closeServerRuntime()` 生产关闭边界 1 个；`closeServerRuntimeForTests()` 只是带 production guard 的测试 wrapper。

## 冻结算法与历史语义

- Gate 11 对 personality/answer engine、result calculation、profile aggregation、character vectors、F3 content 的 source diff path count 均为 0。
- `DUPLICATED_PERSONALITY_LOGIC=0`
- `DUPLICATED_RESULT_CALCULATION=0`
- `DUPLICATED_PROFILE_AGGREGATION=0`
- `F3_CONTENT_CHANGED=NO`
- `ENGINE_CHANGED=NO`
- `CHARACTER_VECTORS_CHANGED=NO`
- `STAGE_PROFILE_SEMANTICS_CHANGED=NO`
- `PUBLISHED_HISTORY_SEMANTICS_CHANGED=NO`

## Dead-code 与生成物处理

没有删除推测性“可能无用”的旧代码。只处理了来源明确且可安全证明的本 Gate 临时物：

- 全量旧集成测试曾重写 Gate 7 review fixture 的时间/换行状态，并写出一个 Gate 8 publication-history JSON；已逐字节比对 committed index 后恢复，最终 `GATE7_REVIEW_DIFF_COUNT=0`，Gate 8 临时 JSON 不存在，staged 始终为 0。
- 微信开发者工具 automator 临时 runtime 与失败 capture receipt 未进入审查包；最终 DevTools 自动化进程/listener 为 0。
- restore drill dump 未保留；精确 Gate 11 容器已移除，端口 55441 listener 为 0；其他容器未触碰。
- `node_modules`、Mini Program `dist`/cache、数据库 dump、secret/private config 与无关 raw traces 均不进入 review ZIP。

证据组合为 TypeScript、67-file scoped ESLint、105-file format check、目标/冻结/真实 PostgreSQL tests、production readiness、资产 hash/revoke tests、`rg` 定向符号扫描和 Git 路径审计。

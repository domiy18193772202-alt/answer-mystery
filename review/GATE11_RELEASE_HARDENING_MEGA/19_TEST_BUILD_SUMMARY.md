# Test and Build Summary

收口日期：2026-09-09。以下结果来自 Gate 11 独立工作树；没有连接生产数据库、真实微信凭据或真实发行域名。

## Gate 11 与目标回归

- `pnpm typecheck`：PASS。根 TypeScript 检查及 Client、Studio、WeChat Mini Program 三个 app typecheck 全部通过。
- 变更范围 ESLint：PASS，67 个 `.ts` / `.tsx` / `.mts` / `.mjs` 文件，0 error、0 warning。
- 变更范围 Prettier：PASS，105 个代码、配置、文档和自动化收据文件。
- 目标 Vitest：7 files PASS；71 tests PASS、1 test SKIPPED。范围为 Gate 11、Gate 10 production foundation、Gate 9 miniapp、Gate 8 F1/F2/Profile V2/F3 simulation。唯一跳过项是只有设置 `GATE8_F3_REVIEW_OUTPUT=1` 才会写审查产物的可选测试，不是行为缺失。
- Gate 11 单元/安全/契约测试：10/10 PASS，已包含在上述目标集合。
- Gate 11 真实 PostgreSQL 集成：1 file、2/2 PASS。覆盖 core/growth/schema 独立探测、事务删除、全账号 session revoke、User B 隔离、ledger/order/entitlement 策略。
- Gate 4/5 最新 schema 回归：2 files、27/27 PASS。fresh/repeat migration 为 50 个 public base tables、39 个 distinct protection triggers。
- 冻结人格引擎/仿真：7 files PASS；54 tests PASS、1 个相同的可选审查输出测试 SKIPPED。
- `pnpm check:foundation`：PASS。
- `git diff --check`：PASS。Windows `core.autocrlf=true` 只输出“下次 Git 触碰时 LF 将转为 CRLF”的提示，不是尾随空白失败。

## Migration、数据库与 restore

- `pnpm db:migrate:status`：PASS，required/current timestamp 均为 `1788912000000`，13 applied、0 pending。
- `pnpm db:check`：PASS，确认 50 个要求表和 38 个要求的具名触发器均存在；完整 fresh-migration 计数为 39 个 distinct triggers。
- `pnpm db:migrate:dry-run`：PASS，`databaseConnectionPerformed=false`；0012 SQL SHA-256 为 `62b5b9b3b24bf5ecf2719f2b72a741b50014c8ed9b91e87f8ca7c563d9040423`。
- migration rerun：PASS_NO_OP；advisory-lock contention：PASS。两项均由隔离 restore drill 实测。
- `pg_dump` / destroy / `pg_restore`：`PASS_ISOLATED_LOCAL_POSTGRESQL`。PostgreSQL 工具链 16.15；恢复前后 fingerprint 同为 `sha256:d4aefc9d7eec85f953447df550f81de563c3136d1c783eb5cc3f8b97394b7064`，row counts、schema version、0 orphan、foreign keys 全部一致。
- 隔离对象清理：一次性容器 `answer-mystery-gate11-restore-drill-20260909` 已停止并移除，回环端口 55441 listener 为 0；dump 未保留，生产数据访问为 false。

## Build、readiness 与原生模拟器

- `PRODUCTION_FUTURE` WeChat build：PASS。只使用 `https://api.review.invalid` 和 `https://assets.review.invalid` 占位 origin，没有真实网络调用。
- 包体检查：42 files / 785,695 bytes；main package 766,944 bytes（748.97 KiB）；profile subpackage 18,751 bytes；8 pages、2 tabs、0 images、0 WebView、0 missing page outputs。
- 构建警告：`common.js` 316,779 bytes，超过 webpack 建议的 244 KiB；另有 no-async-chunks 建议。两项均为非阻断性能建议，包体完整性检查通过。
- production readiness：`CODE_READINESS=PASS`、`OPERATIONS_READINESS=PASS`、`EXTERNAL_CONFIGURATION_READINESS=BLOCKED_EXTERNAL_CONFIGURATION`。
- commercial asset workflow：PASS；6 registered、0 approved、6 pending/unapproved、0 revoked、manifest current、issues 0。
- 微信开发者工具原生回归：LOCAL_REVIEW 在 320/390 宽度各完成 HOME → WORLD → QUESTION → RESULT → MINE → LOCAL_REVIEW_CLEAR_DATA；formal account entry 在 320/390 各通过。四份收据均为 exceptions `[]`、consoleErrors `[]`、vConsole false；真实设备复审仍为 PENDING。

## 全仓聚合的继承问题

这些结果与 Gate 11 新增失败分开记录，未借机修改冻结/无关旧文件：

- `pnpm lint`：FAIL，恰好 27 errors、0 warnings，全部位于未改动的 `scripts/gate-7/final-browser-capture.mjs`、`final-browser-capture-f2.mjs`、`final-browser-capture-f3.mjs`。Gate 11 变更范围为 PASS。
- root unit aggregate：3 failed files、32 passed files；1 failed test、449 passed、3 skipped。三类继承问题分别是 Gate 8 F3 审查 JSON 缺失、Gate 5 cross-bundle 测试无法解析 workspace package、Gate 1C 仍断言旧英文 `Preview Canvas`。其中 Gate 8 F3 缺失文件在未改动 Gate 10 基线可复现。
- `pnpm test:integration` 初次聚合：5 failed、150 passed。新增 0012 后的 2 个表/触发器计数断言已经更新，并以 27/27 定向回归通过；剩余 3 个均为 Gate 6/7/8 baseline adapter 对 `@answer-mystery/schemas` 的既有解析失败，Gate 6 的同一失败已在未改动 Gate 10 基线复现。为防止这些旧聚合测试再次写入冻结 review fixture，归因后没有重复运行整条聚合，而采用上面的定向验证。
- `pnpm check` 因全仓 lint 的 27 个继承错误不能标记为全绿；`GATE11_NEW_LINT_OR_TEST_FAILURES=0`。

因此本 Gate 的技术结论是可以进入 Human Review，而不是“整个历史仓库无已知问题”。

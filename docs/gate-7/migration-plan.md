# Gate 7：数据库迁移计划

## 目标与限制

迁移文件：`packages/database/drizzle/0009_large_network.sql`，配套 Drizzle journal 与 snapshot。只在 loopback 合成测试库执行，不触碰生产数据库。正式 baseline 的旧 migration 不修改。

## 增量结构

| 表                | 新列                        | 用途                       |
| ----------------- | --------------------------- | -------------------------- |
| answers           | response JSONB              | 完整 typed response        |
| answers           | presentation_snapshot JSONB | 实际呈现及分支前后状态     |
| studio_assets     | source_metadata JSONB       | 来源、用途、版本、审阅范围 |
| studio_characters | profile JSONB               | 完整人物档案与视觉方向     |
| studio_questions  | presentation JSONB          | 题型和条件化呈现           |
| studio_tests      | experience JSONB            | 世界体验规格               |
| test_attempts     | gender_preference TEXT      | 显式且固定的结果人物偏好   |

新增表数为 0；新增 nullable 列数为 7。旧行不回填、不重算。既有 48 张表保留。题型 check constraint 扩展到新题型，同时保留旧 `multi-select` 存储兼容。

新增一个 preference guard trigger，检查枚举并拒绝更新已固定偏好。已有保护触发器不删除；合计从 37 增至 38。原 publication、ResultSnapshot、Claim、Stage、Growth、Commerce 的约束仍存在。

## 顺序

1. 核对正式 Git baseline、分支、staged 状态与 preexisting CSS 原始证据。
2. 在一次性测试数据库验证从零迁移和 Gate 6 原结构升级。
3. 使用旧 baseline adapter 在升级前建立旧单选/江湖记录，升级后核对字节与关系不变。
4. 内容包导入新 test/character IDs；既有世界仅按明确 revision 复用，王者新建世界。
5. 在应用服务内 validate、simulate、publish 新主线；将旧主线 offline，保留全部历史。
6. 验证 typed answer、偏好约束、实际分支重放、历史 pinning、Guest Claim 和商业回归。

## 回退原则

本地迁移事务失败应整体回滚，不能部分改写旧数据。运行期若需停止新内容，使用应用服务 offline 新 publication 并保留新列；不以删除列、删除结果或恢复旧数据库覆盖现有记录。本轮没有生产 rollout，也没有执行生产回退。

测试 fixture 只创建有随机后缀、经过命名与 loopback 检查的一次性数据库。持久 review 数据库单独保留，不能当作一次性测试库清空。

# 数据库迁移与历史保留

> 内部检查点，非最终验收。浏览器 URL policy 阻塞剩余实测；没有生成最终 Review ZIP，也未标记 READY。

迁移：`packages/database/drizzle/0009_large_network.sql`。新增表 0；新增 nullable 列 7；总表数 48；非内部触发器从 37 增到 38。新列分别为 answers.response、answers.presentation_snapshot、studio_assets.source_metadata、studio_characters.profile、studio_questions.presentation、studio_tests.experience、test_attempts.gender_preference。

旧 migration 不改，旧行不回填、不重算；旧 ResultSnapshot 与 publication 保护仍在。题型约束扩展但保留旧 multi-select 存储兼容；新增偏好枚举及固定值 trigger。

`database/gate6-to-gate7-upgrade.json` 记录 baseline adapter 建立旧数据后迁移两次、旧列逐值不变、新列 nullable、新 adapter 可读历史。`database/normalized-import.json` 记录导入回滚、幂等与无自动发布。`database/review-read-only-checkpoint.json` 是持久本地库的只读计数。

江湖与王者世界各 1 行。`database/review-legacy-history-read-only.json` 核实持久 review 库中的旧江湖 completed attempt 仍绑定原 test/model/result v1，原结果、人物与 answer digest 存在。integration 另外验证未完成旧江湖 attempt 在新主线退休旧目录后仍可完成与重放。

测试只在 loopback 合成数据库运行。fixture 创建独立随机名称 DB 并在命名检查后删除；没有 drop 或清空持久 review 库，没有碰 Gate 6 容器或生产服务。

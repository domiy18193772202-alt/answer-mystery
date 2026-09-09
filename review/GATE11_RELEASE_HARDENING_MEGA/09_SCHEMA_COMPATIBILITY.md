# Schema Compatibility Readiness

应用要求 `0012_gate_11_release_hardening`，时间戳 `1788912000000`。PostgreSQL repository 只读查询 `drizzle.__drizzle_migrations`，报告 current timestamp、applied count、pending tags 与 compatible。

规则：当前 schema 时间戳必须不低于 app required timestamp。表不存在、查询失败、版本较旧或 release 环境使用无 schema capability 的 persistence 时均视为不兼容。readiness 返回失败，PRODUCTION_FUTURE startup assertion 抛出 `PRODUCTION_STARTUP_READINESS_FAILED`，避免服务半启动后才随机出现 SQL error。

隔离恢复演练的 before/after 都报告 13 个迁移、无 pending、required/current timestamp 相等。该证据不代表任何正式数据库已升级。

# Production Migration Runner

## 命令边界

- `pnpm db:migrate:status`：只读检查当前 schema 和待应用迁移。
- `pnpm db:migrate:dry-run`：离线验证 journal 顺序、文件存在、SHA-256 与 required version，不连接数据库。
- `pnpm db:migrate`：仅用于明确提供的本地/隔离 PostgreSQL。
- `pnpm db:migrate:production`：必须同时设置 `ANSWER_MYSTERY_ENV=PRODUCTION_FUTURE`、确认短语 `ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM=APPLY_ORDERED_MIGRATIONS` 和非 loopback PostgreSQL URL。

应用 startup 不自动跑迁移；migration 与 app start 分离。正式命令本 Gate 没有执行。

## 顺序与版本

journal 必须从 index 0 连续递增，tag 必须对应 SQL 文件，时间戳严格递增。当前最新为 index 12 / `0012_gate_11_release_hardening` / timestamp `1788912000000`，与 `schema-version.json` 一致。

## 并发与事务

runner 先获取 named PostgreSQL advisory lock；获取失败明确报 `MIGRATION_CONCURRENCY_GUARD_LOCKED`，不会让两个实例盲跑。Drizzle migration 按既有执行策略记录已应用时间戳；Gate 11 账户删除迁移采用有序 DDL，失败时禁止 app 通过 schema readiness。

## 失败恢复

失败后保持应用不接流量，先保存 migration/status 输出，查明失败语句与数据库状态，再按数据库运维审批决定重试、前向修复或从受控备份恢复。不得在 startup 内自动循环重试或对正式库执行本地 reset 脚本。

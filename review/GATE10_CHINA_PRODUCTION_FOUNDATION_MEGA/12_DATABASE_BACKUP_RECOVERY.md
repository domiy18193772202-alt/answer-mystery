# Database, Backup and Recovery

## Production boundary audit

### Connections

| Persistence      | Runtime max connections | idle timeout | connect timeout |
| ---------------- | ----------------------: | -----------: | --------------: |
| Cloud identity   |                      10 |         20 s |             5 s |
| Published/studio |                       4 |         20 s |             5 s |
| Growth           |                       6 |         20 s |             5 s |

单进程总理论上限约 20。正式上线必须按实例数计算连接预算，并与托管 Postgres 的 reserved/admin connections、migration connection、监控和突发扩容一起验证。需要时使用兼容 transaction/session 语义的外部 pooler。

### Transactions and failure behavior

- Cloud identity 建 user/identity/session、Guest claim 与相关 repository 操作使用 unit-of-work transaction。
- Studio/published 与 growth 有各自 persistence boundary；growth 对 serialization/deadlock 做最多 2 次受控 retry，并把连接问题映射成稳定 persistence error。
- WeChat identity claim 失败会撤销新 AuthSession。
- connection timeout 已有限制；客户端不会得到 SQL 或 connection string。

### Immutability and indexes

现有 migrations 为 auth provider subject、auth token hash、claim idempotency、attempt/history、result canonical access 等关键查询建立索引/唯一约束。SQL trigger/constraint 保护 ResultSnapshot 与 identity claim/request 的历史不可变性；completed attempt answers 不可改写；pinned attempt versions 受保护。

Gate 10 没有改人格/结果 schema，没有生成 migration，也没有连接生产数据库。

### Readiness gap

`/api/health/ready` 当前能 ping cloud identity 与 published persistence；growth persistence contract 没有独立 `ping`，因此不能把 ready=200 解读为所有未来 commerce/growth 表都已验证。由于本 Gate 不上线真钱，该缺口记录为 `NEEDS_HARDENING`，未来部署前应补统一依赖健康模型。

## Migration strategy

仓库现有 `db:migrate` 会硬拒绝非 loopback URL，能防止本地命令误写生产；它也意味着尚无正式 migration runner。未来应建立独立受控作业：

1. 固定 migration artifact 与 checksum；
2. 在与生产同版本的 staging 恢复副本 dry-run；
3. 记录向前兼容/锁时间/扩展容量和 rollback 或 forward-fix；
4. migration 前建立可恢复点；
5. 使用最小权限临时角色，人工审批后一次执行；
6. 验证 schema version、constraints、readiness 与关键 read-only queries；
7. 应用部署与 destructive migration 分阶段。

## Backup and recovery foundation

建议未来配置 provider-managed PITR + 加密定期全量/增量备份，跨故障域保存，并监控备份年龄与失败。不要只验证“备份作业成功”；应按固定周期恢复到隔离环境，核对：

- ResultSnapshot/history 数量、checksum 与版本 pin；
- claim history/idempotency 与 canonical identity ownership；
- profile checkpoints/时间线；
- published content versions；
- production configuration metadata（不把 secrets 放进普通文档备份）；
- commercial asset manifest、授权证据索引与 CDN source references。

建议由业务决定并演练 RPO/RTO；Gate 10 不凭空承诺数值。恢复后不得用当前人格引擎“重算历史”补数据，因为历史 ResultSnapshot、claim history 和 profile checkpoints 不可由新算法等价替代。

```text
DATABASE_PRODUCTION_BOUNDARY=PASS_AUDIT_NO_PRODUCTION_ACCESS
PRODUCTION_MIGRATION_PATH=REQUIRED_BEFORE_RELEASE
BACKUP_RESTORE_DRILL=PENDING_EXTERNAL_INFRASTRUCTURE
PRODUCTION_DATA_WRITE_PERFORMED=NO
```

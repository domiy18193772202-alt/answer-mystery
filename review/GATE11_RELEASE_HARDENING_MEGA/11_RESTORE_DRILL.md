# Isolated PostgreSQL Restore Drill

状态：`RESTORE_DRILL=PASS_ISOLATED_LOCAL_POSTGRESQL`。范围仅为命名明确、loopback 绑定的 disposable PostgreSQL 16 容器和隔离数据库；未接触正式库或用户真实数据。

## 实际步骤

1. 从空数据库按 journal 迁移到 latest，再跑一次迁移验证 no-op。
2. 让第二连接争抢同一 advisory migration lock，确认被拒绝。
3. 写入合成 identity mapping、ResultSnapshot、Stage Profile V2 checkpoint 和 claim history。
4. 使用真实 `pg_dump 16.15` 备份；记录计数、历史版本、外键 orphan 数和内容 fingerprint。
5. 销毁 source database，创建新的 restore database，使用真实 `pg_restore 16.15` 恢复。
6. 比较 before/after，随后删除 dump 和临时数据库；演练容器最终也只按其精确名称关闭/删除。

## 完整性结果

- ResultSnapshot 1 → 1
- identity mapping 1 → 1
- profile checkpoint 1 → 1
- claim history 1 → 1
- fingerprint before/after 均为 `sha256:d4aefc9d7eec85f953447df550f81de563c3136d1c783eb5cc3f8b97394b7064`
- `test-version-7`、`model-version-3`、`template-version-5`、`STAGE_PROFILE_V2` 均一致
- before/after orphan count 均为 0
- schema applied count 13，pending 0，required/current timestamp 均为 `1788912000000`
- dump retained=false；productionDataAccessed=false

机器可读原始证据见 `evidence/restore-drill.json`。这证明本地工具链与当前 schema 可完成恢复，不证明云备份、正式 RPO/RTO 或生产演练已完成。

# Backup Policy

状态：`ENGINEERING_POLICY` + `LEGAL_CONFIRMATION_REQUIRED`。以下是正式上线前的建议目标，不是“已存在真实备份”的声明。

## 数据分类与建议

| 范围                                                          | 备份方式建议                                                     | RPO 建议      | RTO 建议      | 保留建议                                      |
| ------------------------------------------------------------- | ---------------------------------------------------------------- | ------------- | ------------- | --------------------------------------------- |
| PostgreSQL 全库及 migration metadata                          | 加密 managed snapshot/physical backup + 可恢复日志；跨故障域副本 | 不高于 1 小时 | 不高于 4 小时 | 分层日/周/月策略；具体窗口待业务与法务批准    |
| identity mapping 与 session/deletion receipt                  | 随 PostgreSQL 一致性备份；严格访问控制                           | 同数据库      | 同数据库      | 必须受注销、密钥与审计政策约束；期限待确认    |
| answers/attempts/ResultSnapshots/profile checkpoints          | 随同一数据库时间点恢复，避免跨表版本错位                         | 同数据库      | 同数据库      | 不得以“immutable”为理由无限保留已注销用户数据 |
| claim/reconciliation、share attribution、growth/reward ledger | 与核心事务一致备份；恢复后跑 FK/ownership 检查                   | 同数据库      | 同数据库      | 账本/审计需求与去标识规则由法务和财务确认     |
| asset approval metadata 与 content hash                       | Git/受控配置库 + 对象版本；审批记录与 bytes 一起固定             | 每次批准变更  | 不高于 4 小时 | 撤销记录不得被旧备份静默重新上线              |
| configuration metadata                                        | 版本化非密配置；secrets 使用 secret manager 自身备份/轮换        | 每次变更      | 不高于 2 小时 | 禁止把真实 secrets 放入仓库或本复审包         |

## 操作要求

- 备份必须加密、访问最小化、留有成功/失败监控，定期做独立恢复演练。
- 备份成功不能只看文件存在；必须验证 restore 后关键计数、fingerprint、schema version、外键和 ownership。
- 账户注销后，在线库立即执行删除/去标识；备份中的残留只能在受控短期保留窗口内存在并随轮换失效。窗口天数尚未批准，不能在工程文档中擅自承诺。
- 恢复旧备份后必须重放删除/撤销清单或采用等价控制，防止已注销账号、已撤销资产或已轮换 secret 被重新激活。
- 生产前必须由责任人确认备份供应商、地区、加密密钥、告警、演练频率、实际 RPO/RTO 和法定保留要求。

`BACKUP_POLICY=DOCUMENTED_ENGINEERING_PROPOSAL`；`REAL_PRODUCTION_BACKUP=PENDING_EXTERNAL_INFRASTRUCTURE`。

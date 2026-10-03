# 0018 恢复与回退分析

没有生产 rollback 授权，也没有在生产进行本轮迁移、写入或连接。恢复目标是完整数据与匹配的应用/schema，不是删除新表或降低 journal 数字。

| 故障点                       | 恢复步骤                                                                                                                            | 已有证据                                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| runner 在 0018 中途报错      | 保持维护状态，检查事务已回滚、journal 仍为 18 项、无半套新增表；排除故障后重跑同一且 hash 不变的 runner。                           | scratch 故障注入 division by zero；新表和 journal 一同回滚，随后真实 runner 成功。                               |
| migration 连接中断           | 让 PostgreSQL 回滚失去连接的事务；重新连接检查 journal 和表，避免把进程退出误当成成功；通过后再重跑。                               | scratch 在中途 pg_sleep 时终止该 migration backend；journal 18、新增表不存在，重新运行恢复。                     |
| migration 成功、应用启动失败 | 继续维护，不执行破坏性 down SQL；保留 0018 数据，修复或重新安装兼容 0018 的应用，校验 hash/readiness 后重新连接。                   | runner 重跑 journal/旧行不变，fresh application 连接通过。旧 Gate14A 应用会拒绝 19 项 schema，不能直接替换运行。 |
| 必须恢复到 0017              | 在隔离目标先演练完整数据库备份恢复，并配套锁定 Gate14A 应用；明确接受备份后新增业务丢失与外部动作不能撤销，核对再另行取得生产授权。 | 本轮没有执行生产 restore，也不宣称对未验证生产备份的恢复成功。                                                   |

restore 所需：升级前一致的 PostgreSQL custom-format 全量 dump（或经过演练的物理备份/PITR）、角色/权限清单、匹配应用和迁移 hash、恢复目标与时间点、所有升级后写入的核对清单、恢复后业务/审计/会话/发布指针校验。备份必须保存于受控位置，不能把数据库 URL、凭据或备份内容写进 Git/review。

维护窗口必要：0018 更新既有管理员 CHECK 和 entitlement trigger，且新旧应用 readiness 不兼容。停止写入可避免 schema 切换时产生部分业务失败，并为完整备份和核对提供清晰边界。具体窗口时长须根据实际数据量和正式演练确定，不能用小型隔离测试估计生产耗时。

append-only / immutable：`business_user_numbers`、`membership_events`、`support_messages`、`support_internal_notes`、`support_events`、`refund_events`、`refund_provider_results`、`studio_operation_receipts`、`studio_content_review_submissions` 的 UPDATE/DELETE 被触发器拒绝。旧 `studio_audit_logs` 保持已有 append-only 契约。当前会员、分配、渠道状态、退款状态和阅读回执是可更新投影；变更通过授权业务操作并追加历史。

不可逻辑 rollback：公开业务用户号不能重发或回收；已发送消息不能装作未发送；审计/业务历史不能删除；用户已看到的通知和权益使用不能消失；已有订单快照和渠道事实不能被事后改写。未来真实渠道退款或支付属于外部动作，恢复 DB 不能逆转。应使用补偿业务事件并明确审批，不使用删除历史作为撤销。

本地评审实例说明：首次专项测试时，runner 优先采用继承的 TEST_DATABASE_URL，误把已声明的 disposable 评审数据库升级到 0018；没有连接生产。此问题已修复为同时设置 DATABASE_URL 和 TEST_DATABASE_URL；后续专项测试只迁移自动创建的 scratch 数据库。现有本地评审 DB 无可证明的迁移前 0017 备份，不将它冒充 restore 证据。`LOCAL_DATABASE_SCHEMA_STATUS.json` 记录该限制；完整旧数据保留与中断恢复证据来自独立 scratch 测试。

启动器对仍为 0017 的本地评审 DB 会先保存旧行 hash，并在工作树外生成 pg_dump custom-format 备份，再执行迁移和比较旧行；对已经 0018 的实例仅验证 hash/readiness，不重复迁移。备份生成失败时不继续迁移。没有自动删除现有容器、数据卷或业务数据的命令。

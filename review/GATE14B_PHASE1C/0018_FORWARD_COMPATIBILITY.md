# 0018 前向兼容边界

本轮唯一新迁移为 `0018_gate14b_studio_operations_v2.sql`。journal 从 18 项增为 19 项；0000—0017 的 SQL 和 journal entries 不变。所有验证限于 disposable PostgreSQL 16，无生产连接或生产迁移。

| 应用 / schema             | 结论                         | 依据与边界                                                                                                                                                           |
| ------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gate14B Phase1C / 0018    | 支持                         | 实际 runner、journal/hash、旧数据保留、应用重新连接、正式业务事务及保留的 Gate14A 服务回归通过。                                                                     |
| Gate14B Phase1C / 纯 0017 | 不支持，fail closed          | readiness 要求精确的 19 项 journal；新用户分配、运营和客服模型需要 0018。专项测试先验证纯 0017 health 拒绝，再执行实际迁移。                                         |
| 锁定 Gate14A 应用 / 0018  | 不能作为可直接回退的完整应用 | `connection.ts` 和 `studio-connection.ts` 按旧 schema-version 要求精确的 18 项 journal。新 schema 的 19 项会被其兼容性检查拒绝。不能仅因保留旧表就宣称旧应用可启动。 |
| 旧表读取与既有服务语义    | 旧数据保留；有条件读取       | 0018 不删除或重命名旧列、订单、会话、审计、发布指针或快照；专项测试比较迁移前后的旧行。保留的 Gate14A 服务在新 schema 上通过回归，但这不是旧应用二进制完整兼容证明。 |

0018 扩展管理员角色为 `support_lead`，扩展既有 entitlement source 为 `MANUAL`，保留旧 entitlement 不变性和 ORDER/ENERGY 校验。旧应用不认识这些新业务事实；不能把角色改回普通 Support、删除新历史或伪造旧 journal 来制造兼容。

正式模型复用规范用户、身份、管理员、会话、Product、Offer、Order、PaymentAttempt、Entitlement 和审计。22 张新增表承担此前缺失的运营事实。不同周期的会员方案关联各自的正式 Product/Offer，避免把 90 天方案权益错误地套用为 30 天。人工调整在同一事务内写权益、当前会员、append-only 历史、系统通知、已有审计和幂等 receipt。会员时间判断采用数据库事务时钟。

客服所有写操作锁定会话并重新核验持久化管理员角色；唯一活跃 assignment 有数据库 partial unique constraint。接受转交后旧负责人失去写权限。用户端从既有规范会话认证取得 user_id，payload 不接受消息收件用户 ID；内部备注为单独表，用户 API 不返回。

退款申请、Owner 审批、Finance 执行申请与受信渠道结果是不同状态。应用组合不提供渠道回执 verifier，HTTP 命令不能指定成功结果。专项测试中的 injected verifier 仅在自动创建并删除的 scratch 数据库使用。渠道运营元数据的 ENABLED 不开启真实适配器；对账仍为 `NOT_AVAILABLE_UNTIL_PAYMENT_CHANNEL_ENABLED`。

正式升级需要先停止不兼容旧应用写入，在维护窗口内备份、校验 journal、执行唯一迁移、分批补号、部署匹配的新应用并完成 readiness、RBAC、隐私和业务核对。本轮只产出该流程与隔离验证，不执行生产升级。

# 数字业务用户号分配与补号

字段是独立于内部 user_id 和身份绑定的 10 位字符串，首位非零。生成器使用 Node crypto.randomInt 在 1,000,000,000—9,999,999,999 均匀抽样；唯一约束负责最终排重。每个用户先锁规范 users 行，先查已分配号，然后最多 16 次 INSERT ON CONFLICT DO NOTHING；耗尽抛 ALLOCATION_EXHAUSTED 并回滚事务，不返回临时号。

新用户通过既有 CloudIdentity UnitOfWork 创建和分配。旧用户补号独立于 migration，按 user_id 排序，以 FOR UPDATE SKIP LOCKED 分批（最多 1000），仅处理缺号行。重复运行先查稳定映射，没有重新随机更新；绑定变化不改映射。每批 request_id 与 source 留存在号码行，Owner 手动触发另外写已有审计和业务 receipt。

未来生产执行流程（本轮未执行）：

1. 取得正式生产授权和一致备份，确认 journal 完整且唯一 0018 已应用。
2. 在维护窗口确认规范用户集合和待补数量，记录开始时间与操作人。
3. 经受控 Owner 认证调用 backfillNumbers，使用新的 UUID request_id、2—500 字原因、明确 confirm；分批执行，不把数据库凭据传到浏览器。
4. 任一批失败则核对事务/审计/receipt 后重放相同 request_id；碰撞耗尽须报告并调查，不放宽号码格式、唯一约束或重试边界。
5. 验证缺号数量为 0、每人至多一个号、号码唯一、格式一致；抽查 User 360、订单和客服关联搜索，再恢复业务写入。

隔离验证覆盖新用户并发创建、旧用户 backfill 重跑、真实唯一冲突并发重试、16 次耗尽整体回滚、换绑定不变和号码 UPDATE/DELETE 拒绝。号码不是登录凭据；查询结果仍执行服务器 RBAC 和白名单，Support 不返回 identity subject、凭据、画像或财务汇总。

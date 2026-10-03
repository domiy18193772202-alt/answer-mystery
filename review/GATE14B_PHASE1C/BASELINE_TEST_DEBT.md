# Gate13 陈旧断言修复

OLD_ASSERTION：`tests/gate-13-production-packaging.test.ts` 要求 `0016_gate_13_f3_web_funnel.sql` 必須属于 untrackedProductionSourceManifest。

WHY_STALE：Gate13 当时的未跟踪 migration 已随 Gate14A 锁定 HEAD 纳入 Git。当前 provenance 合约把所有生产源文件放入 sourceFiles，只有 Git 未跟踪文件才放入 untrackedProductionSourceManifest。旧断言把当时的临时工作树分类当成永久契约；Phase1B 已在 Gate14A baseline 重现失败。

NEW_ASSERTION：验证 0016 的 sourceFiles 完整记录，包括准确路径、当前文件字节数和 SHA-256；再从只读 Git ls-files 取得真实 tracked 分类，严格断言该文件的 untracked manifest 归属与其分类一致。保留 source snapshot 总哈希、重验及篡改拒绝测试。

WHY_CORRECT：验证当前 provenance 内容完整性和 Git 分类合约，不再依赖发布历史中的临时状态。没有 skip、删测试或取消完整性检查；没有改动 0016、历史迁移或 Gate14A locked history。

本阶段另有两处因授权实现变化而必须更新的回归断言：F2 migration manifest 总数严格增为 19，保留索引 17 的 0017 tag/timestamp 校验并检查最后一个唯一 0018；Support 的精确权限集合增加 SUPPORT READ/CREATE/UPDATE SUPPORT，继续验证 USER ALL、财务、会员、审计和普通客服重新分配拒绝。Support Lead 的 ASSIGN 只在 SUPPORT scope 成立。没有把这些授权契约变化误算为旧 baseline test debt，也没有放宽隐私断言。

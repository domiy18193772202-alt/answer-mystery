# Security Tests

## Gate 11 targeted coverage

- LOCAL_REVIEW clear-data 只清本地 storage；正式 delete API 在本地 client 明确拒绝。
- A 删除自己的 account/history/sessions，B 的 ResultSnapshot bytes 与 session 保持不变。
- 同一幂等键超时重试返回原 request ID；旧 token + 新 key 被拒绝。
- 删除后相同微信 provider subject 创建新 user，历史为空。
- 客户端夹带 B 的 userId 被 exact-body parser 拒绝；B 不受影响。
- 独立 unlink 固定 fail closed；被拒绝时 B session 不被误撤销。
- 512-byte oversized deletion body 返回 413，且 authority/account 未被使用或删除。
- account delete 与 identity unlink 各自限流；store unavailable fail closed。
- 多实例使用内存 store readiness 失败；共享 test contract 可通过。
- PRODUCTION_FUTURE 缺依赖时 startup 拒绝。
- migration 顺序/production confirmation/loopback guard；资产 hash invalidation/revocation。

## Real PostgreSQL coverage

- core ping、growth ping、schema required version。
- 正常直接删除 User B ResultSnapshot 被 immutable trigger 拒绝。
- A 删除事务撤销 entitlement、取消未支付 order，移除 attempt/answers/results/profile/share/analytics/claims/claimed guest/sessions，禁用并去标识 WeChat identity。
- A 的两条 session 均失效；B 的 result/session 保留。
- order/reward ledger 留 opaque tombstone audit，明确标为工程策略/法务待确认；已授予访问权不可继续使用。

## 既有回归要求

收口验证还包括 Gate 10 production guards、Gate 9 miniapp、Gate 8 result/profile 以及 root aggregate。最终命令与结果记录在 `19_TEST_BUILD_SUMMARY.md`；若 root aggregate 仍有 Gate 10 已知 legacy blockers，将与 Gate 11 新增失败分开列出。

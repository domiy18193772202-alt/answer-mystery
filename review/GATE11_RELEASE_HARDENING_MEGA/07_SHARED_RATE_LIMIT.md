# Shared Rate Limit

## 单一契约

`RateLimitStore` 只要求原子 consume、read-only ping、reset 和 close，并声明 `kind/shared`。实现包括：

- `InMemoryRateLimitStore`：单实例/local/dev；绝不伪装共享。
- `TestRateLimitStore`：可控制共享/不可用状态，用于契约和 readiness 测试。
- `UnavailableSharedRateLimitStore`：未来生产要求共享但尚未配置时，consume/ping 均 fail closed。

没有为本 Gate 私接 Redis 或云服务。真实 adapter 和 secrets 状态为 `PENDING_EXTERNAL_INFRASTRUCTURE`。

## 独立桶

60 秒默认窗口内，guest issue 20、attempt start 30、answer mutation 120、complete 30、claim 20、wechat exchange 10、share 20、account delete 3、identity unlink 5、local register 5、local login 10。operation 与 subject 共同构成 key，避免用一个极小全局桶锁死正常答题。

## 多实例 guard

当 `ANSWER_MYSTERY_INSTANCE_COUNT > 1` 或 distributed mode 为真，readiness 必须同时看到 store `ready=true` 且 `shared=true`；否则 `multiInstanceRateLimit.ready=false`。PRODUCTION_FUTURE 启动 assertion 会因此拒绝启动。

`MULTI_INSTANCE_RATE_LIMIT_GUARD=PASS`；`REAL_SHARED_RATE_STORE=PENDING_EXTERNAL_INFRASTRUCTURE`。

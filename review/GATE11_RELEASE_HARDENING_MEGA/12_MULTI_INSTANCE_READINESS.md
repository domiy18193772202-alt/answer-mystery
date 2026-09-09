# Multi-instance Readiness

Readiness 分别报告 core persistence、schema compatibility、published persistence、growth persistence、identity provider、rate-limit store、multi-instance rate-limit、asset configuration 和 required environment。

## 规则

- 单实例 local/dev 可以使用明确标记为 `shared=false` 的内存 store。
- `ANSWER_MYSTERY_INSTANCE_COUNT > 1` 或 `ANSWER_MYSTERY_DISTRIBUTED_MODE=true` 时，共享 store 成为硬要求。
- store ping 失败、未配置，或仍为 process-local 时，readiness 返回 false；PRODUCTION_FUTURE startup 不接受流量。
- 当前没有真实 Redis/数据库 rate-store adapter，因此 `REAL_SHARED_RATE_STORE=PENDING_EXTERNAL_INFRASTRUCTURE`，不能把 abstraction 的 PASS 写成生产配置完成。

## 本地契约证据

测试证明 2 实例 + InMemory → guard false；2 实例 + `TestRateLimitStore(shared=true)` → guard true；store unavailable → consume 与 readiness 均 fail closed。该测试验证契约，不代表 test adapter 可用于生产。

## 上线前仍需

选择真实共享后端、实现原子窗口 consume、配置加密连接、容量/故障策略、超时、监控、关闭连接，并在至少两个真实应用实例间执行并发 bucket 测试。

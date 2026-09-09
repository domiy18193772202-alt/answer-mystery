# Health, Startup Gate, Timeout and Shutdown

## Liveness 与 readiness

`/api/health/live` 不依赖外部服务，避免暂时性依赖故障造成无限重启。`/api/health/ready` 执行流量接入前检查：

- core persistence：只读 repository ping / `SELECT 1`
- growth persistence：独立只读 `SELECT 1`，不因主库通就假设 growth 正常
- schema compatibility：required migration 是否达到
- published persistence、WeChat provider configuration、rate store、multi-instance guard、asset manifest、环境契约

identity provider readiness 在本 Gate 不执行真实 `wx.login` 探针，以免消耗一次性 code 或接触真实 AppSecret；它只验证配置/实现种类，live check 仍是外部验收。

## Production startup

`apps/client/instrumentation.ts` 在 `PRODUCTION_FUTURE` 初始化时调用 `assertProductionStartupReady()`。任何 required check 失败都会记录安全类别、flush 日志并抛出 `PRODUCTION_STARTUP_READINESS_FAILED`；不是 warning 后继续。

## Timeout / retry

- WeChat provider：已有 bounded timeout、response-size 上限；一次性 wx code 不自动重试。
- PostgreSQL：连接、statement、lock 和 idle-in-transaction timeout 有界。
- remote asset：客户端保持 text-first fallback；图片失败不影响结果算法或正文。
- future shared rate store：契约将 store 异常映射为 unavailable，不允许无限等待/绕过；真实 adapter 仍需定义 bounded network timeout。
- account deletion：写操作由幂等键保护；客户端超时后用同 key 重试。

## Graceful shutdown

`closeServerRuntime()` 是唯一应用资源关闭边界：并行关闭 core/published/growth PostgreSQL pools 和 rate-store connection，然后 flush logger；失败聚合上抛。

`GRACEFUL_SHUTDOWN=PASS_APPLICATION_RESOURCES_WITH_HOSTING_BOUNDARY`。Next/托管进程拥有 HTTP listener，本仓库没有证明 SIGTERM/SIGINT 已停止接收新请求并等待在途请求；未来 hosting adapter 必须先 stop-accept/drain，再调用该函数。此项不能写成端到端 hosting PASS。

# Production Architecture

## 身份与结果主链

```text
Mini Program
  wx.login temporary code
       |
       v
Answer Mystery HTTPS API
  exact body + payload limit + rate limit
       |
       v
RealWeChatIdentityProvider (server only)
  api.weixin.qq.com/sns/jscode2session
       |
       v
verified provider subject (openid; optional unionid retained only at boundary)
       |
       v
canonical User + AuthIdentity + opaque AuthSession
       |
       v
existing claimGuestHistory transaction
       |
       +--> immutable historical ResultSnapshots (not recalculated)
       +--> original test/model/result versions retained
       +--> existing Stage Profile reconciliation semantics
```

`session_key` 不进入 provider 返回类型，不写入客户端响应，也不记录日志。`openid` 只作为 provider-scoped subject；UI 使用内部 canonical user/session，不显示或把它当成用户 ID。

## 四种环境

| 模式              | 用途                      | Origin                 | Persistence          | Identity                         | Assets                         |
| ----------------- | ------------------------- | ---------------------- | -------------------- | -------------------------------- | ------------------------------ |
| LOCAL_REVIEW      | 本地评审与固定 fixture    | loopback HTTP 可用     | memory/Postgres 可选 | disabled/test/mock only          | registered local review assets |
| WECHAT_DEV        | 开发者工具连接自有 server | loopback HTTP 或 HTTPS | 显式配置             | real contract 可启用             | 远程或显式 dev origin          |
| STAGING_FUTURE    | 未来预发布                | 非 loopback HTTPS      | Postgres only        | 启用时需 server secret/auth HMAC | approved remote manifest only  |
| PRODUCTION_FUTURE | 未来正式环境              | 非 loopback HTTPS      | Postgres only        | 启用时完整 fail-closed           | approved remote manifest only  |

`NODE_ENV=production` 只能对应 `STAGING_FUTURE` 或 `PRODUCTION_FUTURE`。Future release 缺少 HMAC、rate-limit privacy key、trusted proxy、Postgres、origin 或启用身份所需 AppID/AppSecret 时直接拒绝启动；不会静默落回本地 fixture。

## 服务边界

- `apps/client` 是未来 server/API 入口，持有数据库连接与 server-only secrets。
- `apps/wechat-miniapp` 只持有公开 AppID、API/asset origin 和 opaque session token；不持有 AppSecret、数据库连接或 signing material。
- `packages/application` 继续提供 attempt、claim、rate limit 等用例。
- `packages/database` 继续提供 transaction/persistence；Gate 10 未平行实现第二套仓储。
- `packages/personality-engine`、ResultSnapshot、Stage Profile 继续是唯一算法/历史真相；小程序只消费 projection。

## Health 与流量

`GET /api/health/live` 只证明进程路由可响应。`GET /api/health/ready` 只读检查 runtime、主要 persistence 与 published content，并用 200/503 表示 ready/not_ready。它不执行写入，不返回 URL、密码、stack 或 upstream payload。

外部拓扑尚未实施，建议未来为：TLS ingress/reverse proxy → stateless Next instances → shared rate-limit/WAF boundary → managed Postgres；静态批准资源由 HTTPS asset origin/CDN 提供。DNS、证书、云厂商和实例规模均未在 Gate 10 锁定。

## 发布状态机

```text
LOCAL CODE READY
  -> HUMAN REVIEW
  -> subject/category decision
  -> domain + filing + HTTPS + WeChat legal-domain configuration
  -> real secrets + managed database + backup/restore drill
  -> staging live login + physical-device review
  -> separate release authorization
```

Gate 10 当前停在 `HUMAN REVIEW` 之前的可审状态；后续箭头都不是本工作单授权。

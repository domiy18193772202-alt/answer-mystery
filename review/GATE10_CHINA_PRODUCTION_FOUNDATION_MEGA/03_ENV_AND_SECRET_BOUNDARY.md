# Environment and Secret Boundary

## Server runtime variables

| 变量                                               | 可见性                     | 约束                                                               |
| -------------------------------------------------- | -------------------------- | ------------------------------------------------------------------ |
| `NODE_ENV`                                         | server/build               | production 时必须选择 future release mode。                        |
| `ANSWER_MYSTERY_ENV`                               | server                     | 四态枚举；release 不允许静默回退。                                 |
| `ANSWER_MYSTERY_APP_ORIGIN`                        | server                     | release 为非 loopback HTTPS origin；无 path/query/hash/userinfo。  |
| `ANSWER_MYSTERY_API_ORIGIN`                        | server                     | 同上。                                                             |
| `ANSWER_MYSTERY_ASSET_BASE_URL` / `ASSET_BASE_URL` | server/build public origin | 同上；仅 origin，不得携带凭据。                                    |
| `ANSWER_MYSTERY_PERSISTENCE_PROVIDER`              | server                     | production/future release 必须 `postgres`。                        |
| `DATABASE_URL`                                     | secret manager/server only | 选择 Postgres 时必需；不得进入小程序或 public env。                |
| `GUEST_SESSION_HMAC_KEYS`                          | secret manager/server only | `version:secret`，每个 secret 至少 32 UTF-8 bytes；支持 rotation。 |
| `GUEST_SESSION_HMAC_CURRENT_VERSION`               | server                     | 必须指向已配置版本。                                               |
| `AUTH_SESSION_HMAC_KEYS`                           | secret manager/server only | 微信 canonical session signer，与 Guest key 分离。                 |
| `AUTH_SESSION_HMAC_CURRENT_VERSION`                | server                     | 必须指向已配置版本。                                               |
| `ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY`               | secret manager/server only | release 必需且至少 32 bytes，用于隐私化 rate subject。             |
| `ANSWER_MYSTERY_TRUST_PROXY`                       | server                     | release 必须 `1`；仅信任覆盖后的单值 `x-real-ip`。                 |
| `WECHAT_LOGIN_ENABLED`                             | server                     | 默认 false；true 时 AppID/AppSecret 必须合法。                     |
| `WECHAT_APP_ID`                                    | server config              | 非 secret，但不能用 `touristappid`；格式 `wx` + 16 hex。           |
| `WECHAT_APP_SECRET`                                | secret manager/server only | 16–256 bytes；绝不进入客户端、响应或日志。                         |
| `LOG_LEVEL`                                        | server                     | release 禁止 debug。                                               |
| `MOCK_AUTH_SESSION_SECRET` / `AUTH_PROVIDER=mock`  | local only                 | future release 禁止 mock auth。                                    |

兼容变量 `ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY` 与版本只保留给既有 server 部署迁移；新配置优先使用可轮换的 key list。

## Mini Program build variables

| 变量                                    | 公开程度      | 约束                                                       |
| --------------------------------------- | ------------- | ---------------------------------------------------------- |
| `ANSWER_MYSTERY_MINIAPP_ENV`            | 编译进 bundle | 四态枚举。                                                 |
| `ANSWER_MYSTERY_API_BASE_URL`           | 公开 origin   | 非 LOCAL_REVIEW 必填；release 仅非 loopback HTTPS origin。 |
| `ANSWER_MYSTERY_ASSET_BASE_URL`         | 公开 origin   | future release 必填；同样严格校验。                        |
| `ANSWER_MYSTERY_MINIAPP_EXPLICIT_DEBUG` | local only    | 仅 LOCAL_REVIEW 且值为 `YES` 才可能生效。                  |

任何 `WECHAT_APP_SECRET`、`DATABASE_URL`、Auth/Guest HMAC、private key 都不是小程序 build contract 的组成部分。

## 泄漏负向证据

最终 production dist 的以下模式均为 0 hit：

- `WECHAT_APP_SECRET`
- `DATABASE_URL`
- `AUTH_SESSION_HMAC` / `GUEST_SESSION_HMAC`
- `touristappid`
- `vConsole` / `eruda`
- `<web-view`

客户端 exchange body 仅允许 `code` 与 `idempotencyKey`，额外字段（包括 `appSecret`）会返回稳定的 400 边界错误。provider 不向 service 暴露 `session_key`，API response 也没有 provider identifiers。

## `.env.example`

根目录模板只含 placeholder 与解释。它不是部署凭据；其中 `example.invalid`/`replace-*`/本地数据库值必须由未来 secret manager 和部署配置替换。真实 secret 不应被提交到 Git、Next `NEXT_PUBLIC_*`、Taro constants、`project.config.json` 或审查 ZIP。

## Future secret inventory

微信支付证书/APIv3 key、merchant private key、真实支付回调 secret、admin credentials 当前均未实施，也不应预先添加到客户端。若以后单独授权，必须在独立 Gate 建 server-only secret inventory、rotation 与审计。

```text
SECRET_BOUNDARY_AUDIT=PASS
WECHAT_APPSECRET_SERVER_ONLY=PASS
SESSION_KEY_CLIENT_EXPOSURE=NO
TOKEN_LOGGING=NO
WX_CODE_LOGGING=NO
APPSECRET_LOGGING=NO
```

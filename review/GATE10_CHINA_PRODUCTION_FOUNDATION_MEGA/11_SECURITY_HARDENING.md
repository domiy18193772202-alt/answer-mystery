# Security Hardening

## 已落地

### Origin、transport 与 cookies

- Future release origins 只允许显式 non-loopback HTTPS origin，无 path/query/hash/userinfo。
- Web JSON mutation 保持 exact same-origin 与 `application/json` 检查。
- production cookies 为 `httpOnly`、`secure`、`sameSite=lax`；小程序使用独立 opaque token。
- production 缺 trusted proxy/IP 边界时拒绝提供 rate-limit subject。

### 请求体与 schema

- `parseExactJsonObject` 先验证 content-length，再按 UTF-8 实际 bytes 限制；默认 4096 bytes。
- 微信 exchange 上限 1024 bytes；只允许 `code` 与 `idempotencyKey`。
- Guest issue 接受空 object；attempt start/answer/complete/share 只接受明确 allowlist 字段并继续使用现有 schema。
- WeChat upstream response 上限 8192 bytes。
- 多余字段、数组/标量 body、malformed JSON、异常 content-length 与超限 body 均有限错误。

### Rate limit

默认每 60 秒、每 subject：Guest session 20、attempt start 30、answer mutation 120、attempt complete 30、claim 20、WeChat exchange 10、share 20、local register 5、local login 10。Guest issue 使用 HMAC 派生网络 subject；其余已认证/Guest 入口使用内部 credential/user subject。

该 limiter 是单进程 Map，只是 abuse foundation。正式多实例必须在 API gateway/WAF 或共享原子存储实现全实例限流，并建立 429 指标、误杀与绕过测试。因此：

```text
RATE_LIMIT_READINESS=PASS_FOUNDATION_SHARED_STORE_REQUIRED_FOR_MULTI_INSTANCE
```

### 错误与日志

- 已知 application/provider error 被映射为普通稳定 code 与合理 4xx/5xx。
- 未知错误仅返回 `server_error`；不回传 stack、SQL、filesystem path、env、repository detail 或 raw upstream。
- JSON logger 支持 correlation ID、level、safe event/category；递归脱敏 authorization、secret、session、guest token、database URL、password、private key、answers、profile 和名为 `code` 的字段。
- 字符串、array、object、depth 都有截断上限，避免日志放大。

### Headers

全站配置：CSP、`Cross-Origin-Opener-Policy: same-origin`、禁用 camera/microphone/geolocation 的 Permissions-Policy、严格 referrer policy、`nosniff`、`DENY` frame；production 增加一年 HSTS（含子域）。Next `poweredByHeader` 关闭。

## 受测攻击/错误面

- malformed/empty WeChat code；timeout；invalid/oversize body；missing openid；upstream reject；
- AppSecret、session_key、token、数据库配置不进入客户端或日志；
- duplicate claim/idempotency；Guest A/B ownership isolation；
- production HTTP/localhost/path/userinfo/malformed origins；
- production debug/mock/memory/local fixture；
- unapproved commercial asset；
- payload over limit；redacted logs；unknown error fail-safe。

## 仍需上线前强化

- shared distributed limiter/WAF、bot strategy 和告警；
- Content Security Policy 按真实 CDN/API 精确调整并做浏览器报告；当前 `img-src https:` 是宽资源读取策略，应用级 resolver 仍控制小程序人物资产；
- secret manager/KMS、rotation drill、least-privilege database roles；
- dependency/SBOM/CI vulnerability policy 与镜像扫描；
- production incident log retention、access control 和 PII review；
- physical-device、real network、reverse proxy header-spoof 与 penetration testing。

```text
SAFE_LOGGING=PASS
TOKEN_LOGGING=NO
WX_CODE_LOGGING=NO
APPSECRET_LOGGING=NO
PAYLOAD_LIMIT=PASS
SECRET_BOUNDARY_AUDIT=PASS
```

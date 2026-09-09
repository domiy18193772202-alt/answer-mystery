# Deletion Security

## 威胁与防线

| 威胁                     | 防线                                                             | 已有证据                              |
| ------------------------ | ---------------------------------------------------------------- | ------------------------------------- |
| A 在正文提交 B 的 userId | exact-body parser 只允许 idempotencyKey；服务端从 session 解出 A | HTTP test 返回 400，B 保持可用        |
| 伪造 client subject      | 该标头只参与限流/日志分桶，不授予账号权威                        | account service 只接收 resolver 结果  |
| 猜测 user/identity ID    | API 不接受这些字段                                               | unexpected field test                 |
| 使用 foreign token       | token 只能解析其自身 user + identity，数据库再做三者一致性锁定   | A/B application 与 PostgreSQL test    |
| 删除后继续使用旧 token   | 所有 session 被撤销并删除                                        | timeline authority 401；多会话均 null |
| 超时后重复删除           | authority hash + idempotency key 唯一，完成收据不可变            | 同 request ID 返回 already_deleted    |
| stale token 换新 key     | completed-receipt lookup 不命中，session resolver 失败           | AUTH_REQUIRED test                    |
| 大正文消耗解析/注入字段  | 512 bytes 上限，exact JSON keys                                  | 413 且账号仍 active                   |
| 限流 store 故障绕过      | store 异常映射为 fail-closed unavailable                         | TestRateLimitStore unavailable test   |

## 日志

允许事件：requested/completed/failed category、correlation ID、删除/撤销计数。禁止记录完整 answers、openid、session token、wx code、secret 或完整 profile；既有 recursive redaction 继续生效。HTTP response 只回状态、结果和完成时间，不回内部 user/identity/计数。

## 审计记录最小化

deletion request 保存不可变 request ID、opaque user tombstone 关联、幂等键、authority token hash、fingerprint、时间和计数，不复制 answers/profile/openid。它是可重试收据和安全审计，不是用户资料副本；其保留期限仍为 `LEGAL_CONFIRMATION_REQUIRED`。

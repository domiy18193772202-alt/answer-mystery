# Account Deletion

## 权威与 API

`POST /api/miniapp/account/delete` 只接受 `{ "idempotencyKey": "..." }`，正文上限 512 bytes，拒绝额外字段。删除对象由当前已验证的 `WeChat <opaque-session-token>` 在服务端解析；`userId`、客户端 subject、猜测 ID 都没有删除权威。路由要求小程序客户端标头、独立 account-delete 限流桶、安全错误和 correlation ID。

客户端只负责风险说明、两次确认、发送幂等请求，并且仅在服务端明确返回 `ACCOUNT_DELETED` 后清除本地授权。超时重试沿用同一个 token 和幂等键；不会因为客户端超时就假装删除成功。

## PostgreSQL 原子事务

1. 锁定 session、user、auth identity，并再次验证 token 未撤销、未过期、用户 active、微信身份未禁用。
2. 插入不可变的 deletion request，写入最小 authority token hash、request fingerprint、状态和计数。
3. 用户状态经过 `deletion_requested`、`deletion_pending`。
4. 撤销该用户全部 entitlement，并取消尚未支付的 CREATED/PENDING_PAYMENT order；已完成的 order/payment 与 reward ledger 仅以 opaque deleted-user tombstone 关联保留审计。
5. 删除该用户/其已 claim guest 的 analytics、referral、share、profile source、profile snapshot、ResultSnapshot、answers、attempt、publication binding、claim request、claim、guest credential 和 claimed anonymous identity。
6. 撤销并删除该账号的所有 auth sessions；删除 mock credential；微信 provider subject 改为由 identity ID 派生的删除标记并禁用身份。
7. 用户保留为 `deleted` tombstone；完成请求并返回计数。任何异常回滚整个事务。

## 幂等语义

同一 authority token hash + 同一幂等键唯一。第一次返回 `outcome=deleted`；如果服务端已完成但客户端没有收到，原旧 token 仅能用同一幂等键读取同一 request ID 的最小收据，返回 `outcome=already_deleted`。旧 token + 新幂等键、其他 stale token、foreign token 都不能继续操作。

## 数据保留例外

order/payment/reward ledger 目前保留对 opaque deleted-user tombstone 的审计关联，以维护交易和账本可追溯性；未支付 order 被取消、entitlement 被撤销，provider subject、会话和体验历史均移除。该选择是 `ENGINEERING_POLICY`，哪些记录依法需要保留以及多久属于 `LEGAL_CONFIRMATION_REQUIRED`。详见 `15_PRIVACY_AND_DATA_LIFECYCLE.md`。

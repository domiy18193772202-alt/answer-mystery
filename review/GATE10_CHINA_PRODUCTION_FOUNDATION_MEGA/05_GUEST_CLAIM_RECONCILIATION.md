# Guest to WeChat Claim Reconciliation

## 复用原则

Gate 10 没有新增第二套历史搬运逻辑。微信 exchange route 在 canonical WeChat session 建立后，直接调用已有 `runtime.claims.claimGuestHistory(...)`，随后调用既有 growth lifecycle 的 `CLAIM_RECONCILIATION`。Web/local auth 与微信入口共享同一 application service、同一 claim repository、同一 transaction 约束。

## 受测场景

受控测试完成以下链路：

1. Guest 创建并完成至少两个结果。
2. `TestWeChatIdentityProvider` 返回已验证 provider subject。
3. server 创建/解析 canonical user/session。
4. 原 Guest credential + 16–128 位 idempotency key 进入已有 claim。
5. 两个历史 attempt 被认领，历史计数不减少。
6. 使用同一 idempotency key 重试，不重复认领。
7. ResultSnapshot 保持原字节/语义，不重新运行人格算法。
8. 每个旧结果继续绑定原 test/model/result version。
9. Stage Profile 继续使用 Gate 8 V2 聚合语义；只发生 ownership reconciliation。

## 并发与失败

- claim transaction、数据库唯一约束和已有 idempotency record 共同防止重复搬运。
- 相同 key 携带不同请求会进入既有 conflict/error contract，不被当作成功。
- claim 失败时刚发出的 AuthSession 被 revoke；Guest 历史不被删除。
- upstream code 不自动重试；客户端若重新登录应获取新的 `wx.login` code，并可复用业务 idempotency intent。

## 历史真相

认领只改变 owner/identity 归属，不改写答案、ResultSnapshot、人物匹配、版本 pin 或 Stage Profile 算法。历史 ResultSnapshot 是不可重算替代的数据；不能通过“按当前引擎再算一次”来恢复。

```text
GUEST_TO_WECHAT_CLAIM=PASS
CLAIM_IDEMPOTENCY=PASS
HISTORY_PRESERVED=PASS
RESULT_SNAPSHOT_RECALCULATED=NO
STAGE_PROFILE_SEMANTICS_CHANGED=NO
PUBLISHED_HISTORY_SEMANTICS_CHANGED=NO
```

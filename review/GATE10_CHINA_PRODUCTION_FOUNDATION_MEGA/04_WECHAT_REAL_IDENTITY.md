# WeChat Real Identity Foundation

## 实现结果

一个 `WeChatIdentityProvider` contract 有且只有三种明确实现：

- `RealWeChatIdentityProvider`：server-side 调用微信 `jscode2session`。
- `DisabledWeChatIdentityProvider`：没有真实配置时返回稳定 `NOT_CONFIGURED`。
- `TestWeChatIdentityProvider`：受控测试注入，不产生真实网络依赖。

真实 provider 构造时验证 AppID 与 AppSecret 长度；exchange code 只接受 8–256 位安全字符。每次 code 只发出一次 upstream 请求，没有自动重试，因为 `wx.login` code 按一次性临时凭据处理。默认 timeout 为 5 秒，可配置范围 100ms–30s；response 上限 8 KiB。

## 官方边界

调用目标为微信官方 `https://api.weixin.qq.com/sns/jscode2session`，参数只由 server 组装。解析规则：HTTP/网络失败、timeout、微信错误码、非 JSON、异常 content length、超大 body、缺 `openid` 和非法 `unionid` 分别映射为有限内部类别；raw upstream body 永不返回客户端。

`openid` 只用于 `(provider=wechat, providerSubject)` 唯一映射。可选 `unionid` 当前不作为用户合并键，避免在未经产品/主体边界确认时引入跨应用错误认领。`session_key` 被刻意丢弃。

## Canonical session

成功 exchange 后，server 在 transaction 中查找或创建 canonical `User` 与 `AuthIdentity`，生成内部 opaque `AuthSession`。同一 provider subject 并发创建冲突时，只在数据库唯一约束后重新读取/持久化；不会生成第二个业务身份模型。返回小程序的是 opaque Answer Mystery token，不是 openid、unionid、session_key 或 AppSecret。

如果随后 guest claim 失败，新建 session 会被 revoke；避免客户端得到一个与历史认领状态不一致的活动 session。

## 稳定客户端错误

客户端只会看到诸如：

- `invalid_wechat_code`
- `wechat_identity_not_configured`
- `wechat_identity_rejected`
- `wechat_provider_invalid_response`
- `wechat_identity_unavailable`
- 通用 `server_error`

这些响应没有 stack、SQL、路径、环境变量或 raw WeChat body。日志只记录 correlation ID、provider kind、claim outcome/count 与脱敏 error category。

## 未完成的真实验证

Gate 10 不持有真实 AppSecret，也没有对微信生产接口发送 code。因此 contract、HTTP boundary、parsing、security 与 fake provider 测试为 PASS，但真实 AppID/AppSecret、网络、微信后台设置和实际 code exchange 必须在未来受控 staging 验证。

```text
WECHAT_REAL_IDENTITY_PROVIDER=PASS_CONTRACT_AND_SERVER_ADAPTER
REAL_WECHAT_LOGIN_LIVE_TEST=PENDING_EXTERNAL_CONFIGURATION
LIVE_WECHAT_LOGIN=PENDING_EXTERNAL_CONFIGURATION
WECHAT_APPSECRET_SERVER_ONLY=PASS
SESSION_KEY_CLIENT_EXPOSURE=NO
```

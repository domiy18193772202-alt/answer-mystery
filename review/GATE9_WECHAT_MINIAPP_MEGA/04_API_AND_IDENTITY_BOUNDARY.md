# API and Identity Boundary

## 客户端 API

`HttpMiniappApiClient` 使用 `Taro.request`，统一设置：

- `Accept: application/json`
- `Content-Type: application/json`
- `X-Answer-Mystery-Miniapp: wechat-miniapp-v1`
- 随机 `X-Answer-Mystery-Client-Subject`
- 受保护请求使用 `Authorization: Guest <opaque token>`

不使用浏览器 cookie，不发送数据库凭据，不接受客户端 supplied owner/result authority。401 会清除失效游客 token，并安全重建一次 session。

## 路由清单

| 方法 | 路径                                           | 作用                                                |
| ---- | ---------------------------------------------- | --------------------------------------------------- |
| GET  | `/api/public/catalog`                          | 动态世界目录                                        |
| GET  | `/api/public/tests/:slug`                      | 已发布显示定义                                      |
| POST | `/api/miniapp/guest/session`                   | 签发 opaque guest header token；不设置 cookie       |
| POST | `/api/miniapp/attempt/start`                   | 开始/恢复或 retake attempt                          |
| GET  | `/api/miniapp/attempt/current`                 | 读取同世界进行中 attempt                            |
| PUT  | `/api/miniapp/attempt/answer`                  | 服务端校验并保存一题，可覆盖该题旧答案              |
| POST | `/api/miniapp/attempt/complete`                | 调用既有服务完成并生成 canonical result             |
| GET  | `/api/miniapp/me/results/:attemptId`           | 读取拥有者的不可变历史结果                          |
| GET  | `/api/miniapp/me/results/:attemptId/evolution` | 读取 retake/长期变化                                |
| GET  | `/api/miniapp/me/timeline`                     | 读取拥有者时间线                                    |
| GET  | `/api/miniapp/me/profile`                      | 读取 Stage Profile V2                               |
| POST | `/api/miniapp/share`                           | 生成/读取安全公开分享契约                           |
| POST | `/api/miniapp/identity/wechat/exchange`        | 接收 `wx.login` code；当前诚实返回 `NOT_CONFIGURED` |

除公开 catalog/definition 外，路由要求专用 client header 和有效 guest authority。响应使用 private/no-store 与 `X-Content-Type-Options: nosniff`。

## IdentityAdapter

```text
IdentityAdapter
├─ GuestIdentityAdapter
├─ LocalReviewIdentityAdapter
└─ WeChatIdentityAdapter
     └─ Taro.login() -> code -> server exchange -> future session/claim
```

- `GuestIdentityAdapter` 保持游客身份，不制造跨设备保存成功。
- `LocalReviewIdentityAdapter` 只保存到当前设备，并明确说明清除本机数据后会消失。
- `WeChatIdentityAdapter` 仅在用户主动保存时调用 `Taro.login()`；code 发给 server，AppSecret 永远不在客户端。
- 当前 exchange 接口拒绝 `appSecret` body 字段，返回 `{ state: "NOT_CONFIGURED" }`，因此 `REAL_WECHAT_LOGIN=NOT_CONFIGURED`。

## 契约测试覆盖

测试已直接调用真实 Next route handlers，证明：

1. 缺专用 miniapp header 的受保护请求返回 403。
2. guest endpoint 签发格式受限的 opaque token，不设置 `Set-Cookie`。
3. 使用该 token 完成“start → 12 个既有正式题逐题 save → complete → result read”服务端链路。
4. 完成后的结果来自既有 runtime，答案数量完整；guest 结果不冒充已绑定账号。
5. WeChat exchange 未配置时诚实返回 `NOT_CONFIGURED`，body 注入 AppSecret 被拒绝。

这里的 12 题是既有 Gate 3 正式发布 runtime fixture，用来证明服务端 route plumbing；Gate 9 小程序的六世界显示与本地完整流程则另外严格验证 `18 / 15 / 16 / 16 / 20 / 15`。没有把首发内容重新统一成 12。

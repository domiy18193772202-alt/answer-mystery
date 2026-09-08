# Architecture

## 单一真相与客户端边界

```text
微信原生页面（Taro components）
        |
        +-- LOCAL_REVIEW --> 本机 display-only fixture + Taro storage
        |                     （固定结果预览，不执行匹配/画像聚合）
        |
        +-- WECHAT_DEV / PRODUCTION_FUTURE
                    |
                    v
              HTTPS miniapp API client
                    |
                    v
       Next miniapp route boundary（header guest token）
                    |
                    v
       既有 Answer Mystery application services
                    |
          +---------+----------+
          |                    |
          v                    v
  已发布内容/attempt       ResultSnapshot/history
  唯一匹配引擎            Stage Profile V2/timeline
          |                    |
          +---------+----------+
                    |
                    v
             服务端 persistence
```

小程序不直连 PostgreSQL，不带数据库凭据，不计算人物匹配，不聚合 Stage Profile，也不覆写旧结果。

## Monorepo 结构

| 路径                                       | 职责                                                                | 是否进入小程序包     |
| ------------------------------------------ | ------------------------------------------------------------------- | -------------------- |
| `apps/wechat-miniapp`                      | 原生小程序页面、Taro API client、identity adapter、本地审查 adapter | 是                   |
| `packages/presentation`                    | 浏览器安全的结果/画像展示 pure functions                            | 是                   |
| `@answer-mystery/schemas`                  | API 响应校验与共享契约                                              | 仅所需浏览器安全代码 |
| `apps/client/app/api/miniapp`              | 小程序专用 HTTP 边界，委托既有服务                                  | 否，服务器运行       |
| `packages/application` / engine / database | 发布、attempt、匹配、ResultSnapshot、画像、存储                     | 否，服务器运行       |

Web 原有的结果展示和维度文案路径改为 re-export `packages/presentation`，因此 Web 与小程序不会慢慢分叉成两套展示逻辑。

## 页面结构

主包页面：

- `pages/home/index`
- `pages/mine/index`
- `pages/world/index`
- `pages/test/index`
- `pages/result/index`

`package-profile` 分包：

- `pages/timeline/index`
- `pages/profile/index`

TabBar 只注册 `首页` 与 `我的`。世界介绍、答题和结果采用普通页面导航，不凭空增加第三至第五个 tab。

## 环境模型

| 环境                | 数据来源                              | 身份                                           | 结果真相                                 |
| ------------------- | ------------------------------------- | ---------------------------------------------- | ---------------------------------------- |
| `LOCAL_REVIEW`      | 已接受内容生成的 display-only fixture | 本机审查身份                                   | 明确标注的固定版式预览；不声称由答案计算 |
| `WECHAT_DEV`        | 显式 HTTPS 或开发者工具 loopback API  | guest token；可尝试 `wx.login` server exchange | 既有后端正式计算与不可变结果             |
| `PRODUCTION_FUTURE` | 仅非 loopback HTTPS origin            | guest-first + 未来真实微信身份                 | 既有后端正式计算与不可变结果             |

未配置环境时默认 `LOCAL_REVIEW`。无效或不安全 URL 会 fail closed；生产环境不接受 HTTP、路径、query、内嵌认证或 loopback。

## 可扩展内容目录

首页调用 `MiniappApiClient.getCatalog()` 并遍历返回数组，不存在 `slice(0, 6)`、固定六个卡槽或六世界上限。当前首发 catalog 恰好是六个已接受世界；题数由各自 definition 驱动，而不是统一成 12。

## 不可变语义

- 现有 `WEIGHTED_RMS_DISTANCE_V1`、8 global dimensions、人物 vectors 未改。
- 既有 ResultSnapshot 创建/读取路径未改；时间线读取每次独立结果。
- Stage Profile V2 继续使用同类测试最新有效结果、世界等权等既有语义；小程序仅展示响应。
- Retake 通过新 attempt 保留前后结果，只把最值得注意的三项变化提到首层。

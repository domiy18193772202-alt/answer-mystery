# Gate 9 微信小程序复用审计

审计基线：`50d78cd5b3091fc3ca31584e6618a65730f2e2ef`。本审计只覆盖 Gate 9 新工作树，不把 Gate 8 正式工作树里的本地证据纳入小程序。

## A. 可直接复用

| 能力                   | 复用位置                         | 小程序中的用法                                                            |
| ---------------------- | -------------------------------- | ------------------------------------------------------------------------- |
| API DTO 与运行时校验   | `@answer-mystery/schemas`        | 校验 attempt、历史结果、时间线、阶段画像、变化等服务端响应                |
| 浏览器安全的领域类型   | `@answer-mystery/domain`         | 只使用题目类型与 typed response 类型，不执行匹配                          |
| 结果展示投影           | `@answer-mystery/presentation`   | 生成“为什么像你”“哪里不同”“相关人物”的用户可读展示                        |
| 阶段画像与变化响应契约 | 既有 schemas/API                 | 小程序只呈现服务端聚合结果                                                |
| 已发布测试与历史真相   | 既有 application/server services | 小程序 API route 复用同一 attempt、ResultSnapshot、timeline、profile 服务 |

## B. 抽取后复用

| 抽取项              | 处理                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------- |
| `dimension-copy`    | 从 Web 私有目录移动到 `packages/presentation`；Web 原路径仅 re-export，避免两份文案映射 |
| `result-experience` | 从 Web 私有目录移动到 `packages/presentation`；Web 与小程序调用同一个 pure projection   |
| 分享载荷构造        | 新增 browser-safe `buildMiniappSharePayload`，只输出标题和公开秘境路径                  |
| Retake 首屏变化     | 新增 pure `selectNotableRetakeChanges`，按绝对变化排序并最多返回 3 项                   |

`packages/presentation` 不依赖 React DOM、Next.js、Node filesystem、数据库或微信客户端密钥。

## C. 保留为 Web-only

- Next.js React DOM 页面与 Web CSS。
- Web 路由导航、浏览器 cookie 假设和 `localStorage` 实现。
- Web 专属组件层。小程序页面使用 Taro 组件重新组合，没有复制 DOM 页面，也没有 `<web-view>`。

## D. 保留为 Server-only

- Next route handlers 与 Answer Mystery server runtime。
- PostgreSQL/repository、Node crypto、guest session authority。
- 已发布内容解析、匹配执行、ResultSnapshot 写入、Stage Profile V2 聚合。
- 未来微信 `code` 换身份所需 AppSecret；客户端仓库中没有 AppSecret。

## 本地审查 fixture 的边界

`LOCAL_REVIEW` fixture 由已提交的 Gate 8 已接受内容包机械生成，只包含展示所需的世界、题目、选项与固定结果版式。它不包含 weights、dimensionWeights、globalVector、localVector、匹配函数或人物图片。两次不同答案会得到同一明确标注的固定版式预览，因此不能被误认作真实计算结果。生成源校验值写入产物，连续生成的产物 SHA-256 均为 `6B8F4E3557235D450F7750043C2B8EBE430326D1147BD89B0B37F4D299EC9334`。

## 结论

```text
DUPLICATED_PERSONALITY_LOGIC=0
DUPLICATED_RESULT_CALCULATION=0
DUPLICATED_PROFILE_AGGREGATION=0
F3_CONTENT_CHANGED=NO
ENGINE_CHANGED=NO
CHARACTER_VECTORS_CHANGED=NO
STAGE_PROFILE_SEMANTICS_CHANGED=NO
PUBLISHED_HISTORY_SEMANTICS_CHANGED=NO
```

# Reuse Audit

## A — 直接复用

- `@answer-mystery/schemas`：attempt、historical result、timeline、Stage Profile、evolution 响应校验。
- `@answer-mystery/domain`：浏览器安全的题型与 typed response 类型。
- 既有 application/server services：发布内容、游客 attempt、答题、完成、ResultSnapshot、时间线和画像。
- Gate 8 已接受的 result/profile contracts 与用户可读展示规则。

## B — 抽取后复用

- `dimension-copy` 与 `result-experience` 抽到 `packages/presentation`；Web 原位置改为 re-export。
- `buildMiniappSharePayload` 统一生成安全的原生分享标题与公开世界路径。
- `selectNotableRetakeChanges` 对变化按绝对值排序，首层最多展示三项。

`packages/presentation` 是 pure/browser-safe 层，没有 React DOM、Next route、数据库、Node filesystem 或 AppSecret。

## C — Web-only，不打包进小程序

- Next.js DOM 页面与 Web CSS。
- browser cookie、Web route/navigation 和 `localStorage` 具体实现。
- Web 组件层。小程序使用 Taro `View`、`Text`、`Button`、`ScrollView` 等原生兼容组件重组页面。

## D — Server-only，不打包进小程序

- Next route handlers、server runtime、repository/PostgreSQL、Node crypto。
- guest session 签发与 authority resolution。
- 发布解析、人格匹配、ResultSnapshot 写入、Stage Profile V2 聚合。
- 未来 `wx.login` code exchange 中的 AppSecret。

## 本地 fixture 审计

- fixture 由已提交内容机械生成，首发为 6 世界 / 100 题。
- 输出中没有 `weights`、`dimensionWeights`、`globalVector`、`localVector`、`WEIGHTED_RMS_DISTANCE_V1` 或 `Math.sqrt`。
- 输出中没有人物/世界图片资源；主包图片占用为 0。
- `LOCAL_REVIEW` 的结果是固定版式预览；不同答案不会伪装成不同真实匹配结果。
- 连续两次生成产物 hash 相同：`6B8F4E3557235D450F7750043C2B8EBE430326D1147BD89B0B37F4D299EC9334`。
- 产物记录的源校验值：`056fffe7da0ea61da6237cd1fb50c26a1a8a51159d3f459244ba02d141f298ec`。

## 最终审计值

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

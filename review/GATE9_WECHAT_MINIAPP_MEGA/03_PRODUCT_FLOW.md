# Product Flow

## 完整主流程

```text
首页
→ 选择开放秘境
→ 秘境介绍
→ 游客开始测试
→ 完成世界自己的全部题目
→ 结果揭晓
→ 为什么像你
→ 哪里不同
→ 人物档案
→ 相关人物
→ 保存引导
→ 我的
→ 探索时间线
→ 当前阶段画像
→ 再测一次
→ 查看最值得注意的变化
```

## 页面/状态验收矩阵

| 能力           | 路由                                | 实现状态 | 证据边界                                                         |
| -------------- | ----------------------------------- | -------- | ---------------------------------------------------------------- |
| 首页与世界目录 | `/pages/home/index`                 | PASS     | catalog 驱动；首屏说明趣味测试、多主题、不注册可开始、有角色结果 |
| 世界介绍       | `/pages/world/index?slug=...`       | PASS     | 世界背景、题量、时间、娱乐说明和开始按钮                         |
| 题目           | `/pages/test/index?testSlug=...`    | PASS     | 进度、恢复、上一题/下一题、防重复提交、长内容滚动、安全底部      |
| 六种题型       | 同上                                | PASS     | single-choice、binary、image-choice、slider、ranking、allocation |
| 真实题量       | definition 驱动                     | PASS     | `18 / 15 / 16 / 16 / 20 / 15`，合计 100；未统一成 12             |
| 结果           | `/pages/result/index?attemptId=...` | PASS     | 完整基础结果；本地模式明确是固定版式预览                         |
| 为什么像你     | 结果页                              | PASS     | shared projection，最多 3 条行为化解释                           |
| 哪里不同       | 结果页                              | PASS     | shared projection，3 条具体差异                                  |
| 人物档案       | 结果页                              | PASS     | 简介、优势、盲点与代表事件                                       |
| 相关人物       | 结果页                              | PASS     | 最多 3 位相邻人物方向                                            |
| 保存引导       | 结果页/我的                         | PASS     | 测试前不强制登录；本地模式只承诺保留在本机                       |
| 我的           | `/pages/mine/index`                 | PASS     | 身份状态、历史、时间线与阶段画像入口                             |
| 时间线         | subpackage timeline                 | PASS     | 每次结果独立显示，旧结果不被覆盖                                 |
| 阶段画像       | subpackage profile                  | PASS     | 联网模式展示服务端响应；本地无聚合数据时诚实空态                 |
| 再测与变化     | 结果页/测试页                       | PASS     | 创建新 attempt；变化首层最多 3 项                                |
| 分享           | result hooks                        | PASS     | `onShareAppMessage` + `onShareTimeline`；安全 payload            |
| 空/加载/错误   | shared states                       | PASS     | catalog 空、历史空、网络/API/结果/保存/身份失败均有普通中文反馈  |

## Guest-first

打开小程序不会请求头像、昵称或手机号，也不会强制 `wx.login`。`LOCAL_REVIEW` 直接开始；联网模式在第一次受保护操作时自动建立匿名 guest session。只有用户完成结果后主动选择跨设备保存，`WeChatIdentityAdapter` 才调用 `Taro.login()`。

## 普通中文与真实披露

用户界面避免 Foundation、Client、Studio、Engine、runtime、snapshot、claim、schema、model、owner、migration、HTTP 500、JSON、PostgreSQL、route、API contract、code2Session、openid 和 session_key 等实现语言。开发日志可以保留安全诊断，但错误页面使用“网络似乎没有连接”“服务暂时没有回应”等普通中文。

本地模式在首页、世界、结果与“我的”显示本机审查说明；结果页使用“固定版式预览”，隐藏相似分数，且不会把固定内容说成从答案算出的真实结果。

## 本地视觉走查中发现并修复

- 返回已答题目时，子组件最初显示选中项但父级 draft 未恢复，导致“继续”不可点击；现用 `useEffect` 从已保存答案恢复 draft，并新增回归测试。
- H5 下 Taro disabled 样式覆盖选项文字；现显式设置选中/禁用文字色。
- 通用 `[disabled]` 选择器会影响 Taro custom element；现改为局部 `control--disabled` class。

这些修复均来自 320/375 宽本地运行时走查，不等同于微信开发者工具或真机验收。

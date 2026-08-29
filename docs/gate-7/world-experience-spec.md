# Gate 7：六世界体验规格

本轮是一个 WORLD + CHARACTER REBUILD MEGA Gate。正式 Git baseline 为 `d3a8b660c7e989b79c301930af4303af4d1448a6`，发布与测试仅在本地合成数据库进行。人工审阅前不提交、不推送、不部署。

## 当前内容

| 世界     | 新测试 slug            | 题数 | 完整人物 | 叙事与决策重点                               | Reveal                             |
| -------- | ---------------------- | ---: | -------: | -------------------------------------------- | ---------------------------------- |
| 三国     | three-kingdoms-rebuild |   18 |       24 | 入局、行军、定局；证据、盟约、军需、治理     | 军报归卷、盟约留痕、人物入卷       |
| 山海经   | shanhai-rebuild        |   15 |       24 | 入山、异变、归图；意象、自然边界、非人形变化 | 山雾展开、异兽成形、图志落印       |
| 西游     | journey-west-rebuild   |   16 |       24 | 启程、试炼、成道；同行、欲望、自律与反省     | 足迹、试炼回声、同行者现身         |
| 王者荣耀 | honor-of-kings-rebuild |   16 |       24 | 开局、交锋、运营；视野、资源、保护与执行     | 视野、定位、协作连线、英雄显影     |
| 末日     | afterlight-rebuild     |   20 |       16 | 回灯城三日；净水、电力、互信、秩序与交接     | 信号接通、资源、路径重放、重建档案 |
| 希腊神话 | greek-myth-rebuild     |   15 |       24 | 神谕、荣光、归途；命运、荣耀、欲望与责任     | 星图、神谕、代价、神话显现         |
| 合计     | 六个当前主线           |  100 |      136 | 不统一题量、题型或叙事句式                   | 六种配置化编排                     |

## 数据与运行时

`WorldExperienceSpec` 保存世界归属、人格命题、三幕位置、题量、题型配比、局部维度、场景语法、分享语言、初始分支状态、性别偏好模式与 Reveal 配置。它属于测试 Draft，并随 TestVersion 冻结，不读取未来草稿。

作者入口在 `scripts/gate-7/world-specs.mjs` 和各世界独立题目、人物文件。Content Pack 构建器负责解析引用、校验与生成内容哈希；不按题号自动编写题目，不根据性别推算向量。运行时通过通用 publication 路径取得当前测试定义，Client 没有六套答题或结果业务页面。

世界独有局部维度分别为 5、4、3、6、3、3 个。它们参与该世界匹配；只有测得的全局八维进入 Stage Profile。六世界不是知识测验，不提供现实诊断、段位、胜率或人格优劣判断。

## 末日连续事件

初始状态是 `water=6, trust=2, power=3, order=2`。选择产生确定性增量，后续条件匹配决定实际题目变体。例如借水后互信达到阈值，第三题呈现邻居带回水站草图的事件。20 个位置仍完整覆盖模型，分支改变场景与资源状态，不随机跳题或暗改答案分值。

服务端要求按时间顺序回答。已影响后文的旧决定不能直接回改。每条 Answer 同时保存实际 prompt/context、variantId、stateBefore/stateAfter 和 testVersion。刷新从已保存前缀重建；历史重放只使用原 publication。参见 [question-system.md](question-system.md)。

## Studio 与预览

Studio 可编辑 World Experience、题型配置、人物档案、向量、独立美术方向与素材来源；保存仍经 optimistic revision、应用服务和审计。只读世界人物预览由真实 Engine 搜索可达回答，再使用正式 Client 的 Reveal/Result 组件。预览不会新增用户测试、Claim、阶段画像、分享、奖励或订单。

全窗口预览使用一个原生 dialog 与同一 iframe，并从 Studio 的桌面工作台结构中独立挂载，以便检查 320×568、375×812、1280×720、1440×900。没有为每个世界复制预览页面。

## 兼容边界

江湖仍为 `world.jianghu`，旧测试、角色、publication 与结果保留。王者荣耀新建 `world.honor-of-kings`。当前目录只展示六个新主线，旧内容 offline 不代表删除。旧 publication 不补写 Gate 7 字段，已有 ResultSnapshot 不重算。

# 答案秘境｜Codex 新项目总工单 README

> 文档性质：正式新项目 Master Task / Codex 执行基线  
> 当前产品阶段：国内版 V1  
> 当前市场策略：中国大陆优先；题库允许中国、希腊、北欧、RPG、末日等全球文化/幻想元素；暂不开发国际版前台、海外支付和国际用户体系。  
> 重要原则：这是一个全新项目，不继承任何旧项目的品牌、目录、代码、资产、视觉、技术路线或历史实现。

---

## 0. Codex 首要任务

从零建立一个新的、可长期扩展的「答案秘境」产品工程，并完成 **国内版 V1 的可运行产品底座**。

不要把它做成一个“一堆测试页面”的网站。

产品定义是：

> **答案秘境是一款以趣味人格测试为核心交互的开放式自我养成产品。用户可以自由进入不同世界完成独立测试，每一次测试都会形成一段云端记录，并持续更新属于自己的阶段人格档案。随着探索增加，用户能够看到自己在不同世界中的身份、反复出现的特征，以及随着时间发生变化的自己。**

核心循环：

```text
进入世界
→ 完成测试
→ 获得身份 / 结果
→ 云端存档
→ 更新人格档案
→ 生成本次统计
→ 更新阶段画像
→ 解锁 / 推荐下一个世界
→ 再次探索
```

任何功能、UI、数据结构和技术决策都必须服务这个循环。

---

# 1. 全新项目边界

## 1.1 推荐新项目目录

Windows 推荐：

```text
D:\Projects2\answer-mystery
```

Codex 开始前：

1. 检查目录是否存在。
2. 如果不存在，创建全新目录。
3. 如果已经存在且非空，**禁止删除、覆盖或重置**，先输出目录状态并停止等待人工处理。
4. 不得进入、修改、恢复或复用任何旧 `answer-book` / 旧品牌项目文件。
5. 不得复制旧项目 Logo、插画、CSS、动效、代码或文案。

## 1.2 Git

新仓库初始化：

```text
main
```

实际开发分支建议：

```text
codex/v1-foundation
```

第一次提交必须在完成基础工程、README、环境示例和本地检查以后进行。

未经用户明确授权：

- 不 push
- 不部署生产
- 不绑定真实支付
- 不修改真实线上数据
- 不购买云资源
- 不开通收费服务
- 不提交真实密钥
- 不自动创建外部付费账户

---

# 2. V1 产品目标

V1 必须证明三个问题：

1. **用户愿不愿意在得到测试结果后注册并保存自己的秘境档案。**
2. **用户愿不愿意为一份 ¥9.9 左右的深度结果付费。**
3. **用户做完一次测试后，是否愿意继续第二个世界。**

当前不要用“做了多少功能”判断成功。

核心指标优先级：

```text
测试开始率
测试完成率
结果后注册率
首次付费率
分享率
第二测试继续率
7日回访
付费后继续探索率
```

V1 内部观察目标（不是行业承诺）：

```text
测试开始率        > 60%
测试完成率        > 70%
结果后注册率      > 20%
分享率            > 10%
完成后首次付费率  > 2%
继续第二测试      > 20%
```

---

# 3. 当前市场范围

## 国内优先

V1 仅针对中国大陆用户设计：

- 中文优先
- 国内网络环境优先
- 微信分享场景优先
- 国内手机号 / 微信登录接口预留
- 微信支付 / 支付宝接口预留
- 国内隐私、个人信息、未成年人和经营主体约束必须纳入设计

## 但题库不限制为中国题材

允许：

- 三国
- 山海经
- 西游
- 江湖
- 中国历史
- 希腊神话
- 北欧神话
- 西方神话生物
- RPG
- 末日
- 王国
- 太空文明
- 动物人格
- 颜色人格
- 关系
- 决策
- 压力
- 社交
- 职业/团队角色

暂不开发：

- 国际英文客户端
- 海外独立用户库
- Stripe / Paddle 等真实海外支付
- 海外税务
- 国际 Affiliate 结算

但是代码架构不得把中文文案硬编码到核心算法中，应保留未来 i18n 扩展能力。

---

# 4. 用户形态

系统必须同时支持：

## 4.1 游客

游客无需注册即可：

- 打开测试
- 完成测试
- 获得完整基础结果
- 获得分享卡
- 在云端创建匿名临时身份
- 保存本次匿名测试记录

游客不得被要求先注册才能开始测试。

## 4.2 注册用户

注册后：

- 认领游客时期的全部记录
- 永久云端保存
- 跨设备同步
- 查看「我的秘境」
- 查看身份图鉴
- 查看人格档案
- 获得阶段画像
- 积累分享奖励
- 购买报告
- 购买会员
- 参与好友 / 双人玩法

## 4.3 高级会员

高级会员不是简单“无限测试”。

核心价值：

- 完整人格时间轴
- 阶段画像深度分析
- 多测试变化对比
- 高级人格地图
- 更多深度报告权益
- 高级图鉴 / 卡面
- 好友 / 双人高级分析
- 年度秘境报告
- 会员专属内容和活动

---

# 5. 注册策略：先价值，后账号

禁止首页强制登录。

标准流程：

```text
游客进入
→ 直接测试
→ 得到基础结果
→ 系统说明“这是你的第一段秘境记录”
→ 引导“保存这个阶段的你”
→ 登录 / 注册
→ 自动认领匿名历史
```

核心 CTA 不写：

```text
立即注册
```

优先使用产品语言：

```text
保存到我的秘境
保存这个阶段的我
继续建立我的秘境档案
保存并继续探索
```

可以在以下位置引导注册：

1. 结果页保存记录。
2. 用户准备进入第二个核心测试。
3. 用户准备购买付费内容。
4. 用户准备获得分享奖励。
5. 用户准备查看完整人格历史。

首次体验必须始终允许跳过注册。

---

# 6. 测试体系

所有测试不得互相孤立。

测试分为：

## 6.1 主线测试

参与长期人格模型，权重较高。

例如：

- 三国人物
- RPG职业
- 末日身份
- 神话人格
- 决策世界
- 压力世界
- 关系模式
- 王国身份

## 6.2 支线测试

娱乐和传播优先。

例如：

- 你是什么颜色
- 你是什么动物
- 你是哪种天气
- 你是哪种饮料
- 你是哪种房间

支线测试对长期人格档案应当：

- 低权重
- 或不进入核心模型

不得让一套轻娱乐测试显著改变用户长期人格。

---

# 7. V1 首发测试策略

不要一次实现几十套测试。

V1 工程必须完整支持大量测试，但内容阶段优先：

## Flagship：三国秘境

必须作为第一套真正跑通全链路的旗舰测试：

```text
测试详情
→ 12~16题
→ 人格计算
→ 角色匹配
→ 基础结果
→ 深度报告付费墙
→ 云端存档
→ 阶段画像更新
→ 身份图鉴
→ 分享卡
→ 推荐下一测试
```

建议首批角色：

- 诸葛亮
- 曹操
- 刘备
- 孙权
- 周瑜
- 郭嘉
- 司马懿
- 赵云
- 关羽
- 张飞
- 吕布
- 荀彧

## 其余 V1 内容可以先做到可配置 Demo / Seed

- 山海经神兽
- 希腊神话
- RPG职业
- 末日身份
- 动物人格
- 好友眼中的你
- 决策世界

这些必须通过 Studio 能新增和编辑，不允许代码写死。

---

# 8. 题目设计原则

测试不能像传统考试。

优先采用：

- 情境单选
- 图片选择
- 二选一
- 轻量滑杆
- 排序（后续）
- 多选（必要时）

避免直接问：

```text
你勇敢吗？
你善于领导吗？
你喜欢冒险吗？
```

应转为情境：

```text
城门外突然出现一支来路不明的军队，
你只有半个时辰决定下一步。
```

每个答案背后映射人格维度，用户不应直接看到计分逻辑。

测试长度：

```text
极速：8题
标准：12~16题（V1主力）
深度：24~30题
```

---

# 9. 秘境人格引擎 V1

必须做成独立、纯函数、可单元测试的核心 package，不得散落在页面代码中。

基础 8 维：

1. 社交动能：独处蓄能 ↔ 人群蓄能
2. 探索倾向：熟悉稳定 ↔ 新奇未知
3. 决策温度：理性权衡 ↔ 情感共鸣
4. 行动秩序：即兴应变 ↔ 规划控制
5. 风险姿态：谨慎避险 ↔ 冒险尝试
6. 主导倾向：配合支持 ↔ 主动领导
7. 原则弹性：灵活务实 ↔ 坚守原则
8. 压力节奏：高敏反应 ↔ 稳定恢复

每个测试可以定义额外局部维度，例如：

三国：

```text
谋略 ↔ 武勇
仁义 ↔ 功利
```

这些局部维度可以参与该测试结果，但不能未经设计直接污染全局长期人格。

---

# 10. 计分与角色匹配

禁止：

```text
选择 A → 诸葛亮 +2
选择 B → 曹操 +2
```

必须采用：

```text
答案
→ 人格向量
→ 用户向量
→ 角色人格向量
→ 计算相似度
→ TOP N
```

角色模型：

```text
CharacterVector {
  socialEnergy
  exploration
  decisionWarmth
  structure
  risk
  dominance
  principle
  stress
  optionalLocalDimensions
}
```

V1 建议使用确定性的加权距离算法。

要求：

- 相同答案 + 相同版本 = 永远得到相同结果。
- 可解释。
- 可测试。
- 可在 Studio 模拟。
- 不依赖 AI 决定最终人物。

AI 未来只用于：

- 报告措辞
- 个性化叙事
- 结果解释
- 彩蛋文案

**算法决定是谁，AI只负责把故事讲好。**

---

# 11. 长期人格档案

每次主线测试必须形成一个 Personality Signal。

长期画像不能简单平均。

至少考虑：

- 测试类型
- 测试质量权重
- 主线 / 支线权重
- 时间
- 重复测试折扣
- 不同世界交叉验证
- 维度覆盖度
- 结果一致性

同一天连续刷同一个测试：

- 可以保存历史
- 可以比较结果
- 但对长期画像新增影响必须显著降低

多个不同世界反复体现同一倾向：

- 提升该维度可信度

结果矛盾时：

不要硬贴标签。

可以输出：

```text
你的风险倾向高度依赖情境
```

---

# 12. 阶段性的自己

这是核心产品能力。

系统必须支持：

```text
单次结果
→ 当前人格档案
→ 阶段画像
→ 多阶段时间线
```

阶段画像至少包含：

- 当前人格母型
- 画像完整度
- 稳定特征
- 正在成形的特征
- 尚未明确的维度
- 不同世界中反复出现的身份特征
- 推荐补全测试
- 与上一阶段的变化

阶段不是永久覆盖。

例如：

```text
2026 夏：观局者
2026 冬：守序者
2027 春：开拓者
```

全部保存。

产品文案不得声称：

```text
这就是真正的你
```

应使用：

```text
这是你在目前这些回答中呈现出来的样子
```

---

# 13. 每次测试结算页

每次完成测试，都要有固定的「本次秘境记录」。

至少：

```text
本次身份
匹配度
本次人格维度
与历史平均相比
重复出现的特征
本次新发现
阶段画像完整度变化
影响到的长期维度
推荐下一秘境
```

示例：

```text
当前阶段画像完整度
63% → 69%

新确认：
高压情境下的组织倾向
```

结算体验承担“养成游戏结算”的作用。

---

# 14. 开放式养成体验

不要做线性关卡。

禁止：

```text
第一关三国
第二关希腊
第三关RPG
```

应该：

- 用户自由选世界
- 系统只做智能推荐
- 世界逐步点亮
- 已探索内容进入图鉴
- 新世界持续加入

养成感来自：

- 世界探索
- 身份收集
- 人格档案逐渐完整
- 阶段变化
- 图鉴
- 隐藏内容
- 成就
- 年度回顾

不要走廉价手游路线：

- 不做体力
- 不做看广告复活
- 不做抽卡氪金
- 不做虚拟货币充值
- 不做随机赌博式机制

---

# 15. 客户端信息架构

移动端核心导航建议：

```text
探索
发现
图鉴
我的
```

## 探索

- Hero
- 正在流行
- 推荐秘境
- 世界入口
- 我的当前进度
- 新世界

## 发现

- 分类
- 热门
- 新测试
- 主线
- 支线
- 好友/双人

## 图鉴

- 已获得身份
- 已探索世界
- 秘境印记
- 稀有/隐藏身份（后续）
- 收藏

## 我的

核心不是账户设置，而是：

```text
此刻的我
人格档案
阶段画像
变化
时间轴
订单
会员
邀请奖励
设置
```

---

# 16. 客户端核心页面

必须设计并实现：

1. 首页 / 探索
2. 发现
3. 世界详情
4. 测试详情
5. 测试引导
6. 全屏答题
7. 中断恢复
8. 结果揭晓
9. 免费基础结果
10. 本次统计
11. 付费墙
12. 完整报告
13. 分享卡
14. 我的秘境
15. 当前阶段画像
16. 时间轴
17. 图鉴
18. 邀请奖励
19. 会员
20. 登录 / 认领游客记录
21. 订单
22. 基础设置

---

# 17. 免费与付费边界

绝对禁止：

```text
做完所有题 → 付款才告诉结果
```

免费必须给：

- 最终身份
- 匹配度
- 四个关键词
- 三条解释
- 简化人格图
- 分享卡
- 本次基础统计

付费卖“为什么”和“更深”。

---

# 18. V1 商业产品

当前价格约束：

```text
单次产品：¥3.9 ~ ¥29.9
高级会员：≤ ¥59/月
```

V1 推荐默认配置：

| 商品 | 默认价格 |
|---|---:|
| 基础结果 | 免费 |
| 彩蛋 / 单项解读 | ¥3.9 |
| 标准完整报告 | ¥9.9 |
| 阶段深度报告 | ¥19.9 |
| 双人 / 高复杂报告 | ¥29.9 |
| 高级会员 | ¥29.9/月 |

价格必须在 Studio 可配置。

不要写死在客户端。

会员当前规划硬上限：

```text
<= ¥59 / 月
```

---

# 19. 付费转化流程

免费结果之后再卖。

建议结构：

```text
你的三国身份：诸葛亮 87%

免费：
关键词
原因
简图

↓

还有：
第二匹配人物
第三匹配人物
最不像你的人
隐藏人格
决策盲区
压力状态
关系图
历史对比

↓

解锁完整报告 ¥9.9
```

¥29.9 不允许只是“更多文字”。

必须对应明显更高价值：

- 双人
- 阶段
- 复杂关系
- 多测试交叉分析
- 高级互动

---

# 20. 个人开发者与真实支付限制

用户目前是个人开发者。

因此 V1 必须将商业能力分层实现。

## 允许现在完成

- 商品模型
- 订单模型
- 优惠模型
- 支付抽象层
- Mock 支付
- 支付回调接口
- 订单状态机
- 退款状态
- 会员权益
- 支付后台
- 对账字段
- 商户配置页
- 微信 / 支付宝 Provider 接口占位

## 未经用户明确提供合法主体 / 商户资料不得

- 接真实微信支付
- 接真实支付宝商户
- 绕过主体限制
- 冒用第三方商户
- 使用私人收款码模拟商业支付
- 伪装支付成功
- 自动上线收费

代码必须做到：

```text
MockPaymentProvider
WeChatPaymentProvider (interface / adapter)
AlipayPaymentProvider (interface / adapter)
```

本地和验收环境默认 Mock。

---

# 21. 普通用户分享奖励

普通注册用户可成为传播节点。

原则：

```text
分享 ≠ 直接返钱
```

使用「秘境能量 / 积分」。

积分：

- 不可提现
- 不可转账
- 不可购买
- 只能通过平台行为获得
- 只能兑换平台内部权益

示例规则（Studio 可配置）：

| 有效行为 | 分享者 |
|---|---:|
| 好友点击 | 0 |
| 好友完成首测 | +30 |
| 好友注册 | +50 |
| 好友首次付费 | +150 |
| 好友购买会员 | +300 |

被邀请人也可以获得双边奖励。

积分可兑换：

- 测试
- 报告
- 会员体验
- 特殊卡面
- 特殊身份内容

退款：

```text
订单退款 → 对应积分自动回滚
```

---

# 22. 合作推广者 / 签约推广

与普通分享彻底分开。

## 普通分享

```text
奖励：积分
提现：否
门槛：注册用户
```

## 合作推广

```text
奖励：现金佣金
提现/结算：是
门槛：申请 + 审核 + 合同/协议
```

目标对象：

- 小红书创作者
- 抖音创作者
- 视频号创作者
- B站UP
- 网站站长
- 内容博主
- 游戏 / 娱乐 / 心理内容账号

V1 合作推广后台必须支持：

- 申请
- 审核
- 状态
- 推广 ID
- 专属链接
- 邀请码
- 点击
- 注册
- 订单
- 退款
- 待结算
- 已结算
- 佣金比例
- 结算周期
- 推广素材

现金支付 V1 可以先采用：

```text
后台确认 → 人工线下结算 → 后台记录结算凭证/状态
```

不要在主体和财务体系未明确前自动打款。

---

# 23. 推广红线

只做一级直接归因。

禁止：

- 一级 / 二级 / 三级代理
- 下线
- 团队业绩
- 拉人头计酬
- 推荐推广者再抽成
- 入门费
- 购买推广资格
- 多层返佣
- 发展人数决定等级

所有推广收益只允许来源于：

```text
推广者本人直接带来的真实有效订单
```

---

# 24. 推荐默认归因模型

普通用户分享：

```text
7~14 天
```

合作推广：

```text
30 天
```

必须有明确 AttributionRecord：

```text
sourceType
sourceId
landingUrl
firstTouchAt
lastTouchAt
registeredAt
convertedAt
orderId
```

V1 默认：

```text
最后有效来源优先
```

但必须在 Studio 可配置。

---

# 25. 推广风控

至少处理：

- 自邀自买
- 同一支付账户
- 大量同设备账号
- 高频同 IP
- 批量虚假注册
- 自动化刷测试
- 付款后退款
- 邀请码刷量
- 链接劫持异常
- 短时爆发异常

系统需要 RiskFlag。

订单退款：

```text
奖励积分回滚
推广佣金取消 / 冲正
```

---

# 26. Studio 管理后台

后台正式名称：

```text
答案秘境 Studio
```

不是普通 CRUD。

这是：

> 测试内容生产 + 人格模型管理 + 商业经营 + 用户增长 + 数据分析系统。

主导航：

```text
总览

内容
├ 世界
├ 测试
├ 题库
├ 角色库
└ 素材库

人格引擎
├ 人格维度
├ 角色模型
├ 计分规则
├ 阶段引擎
└ 模型验证

商业
├ 商品
├ 订单
├ 优惠
├ 会员
└ 退款

用户
├ 用户
├ 人格档案
├ 测试记录
└ 反馈

增长
├ 分享奖励
├ 积分规则
├ 积分流水
├ 邀请
├ 推广者申请
├ 合作推广者
├ 推广订单
├ 佣金
└ 风控

数据
├ 数据总览
├ 测试分析
├ 转化漏斗
├ 收入
├ 留存
└ A/B测试

运营
├ 首页推荐
├ 榜单
├ 活动
├ 消息
├ SEO
└ 分享配置

系统
├ 管理员
├ 权限
├ 发布记录
├ 操作日志
└ 系统设置
```

---

# 27. 测试编辑器 UI

必须采用高效三栏结构：

```text
左：测试结构树
中：实时客户端预览
右：属性 / 人格权重 / 商业设置
```

左侧：

```text
封面
引导
Q1
Q2
...
结果
付费墙
分享
```

右侧题目属性：

```text
文本
类型
选项
维度影响
权重
条件
图片
分支
标签
```

核心目标：

以后新增第 100 个测试，主要通过 Studio 完成，不应再次修改客户端业务代码。

---

# 28. 角色模型编辑器

角色页面必须可视化调整人格向量。

示例：

```text
诸葛亮

社交动能   42
探索倾向   79
决策温度   58
行动秩序   94
风险姿态   31
主导倾向   67
原则弹性   81
压力节奏   87
```

支持：

- Slider
- 数值输入
- 版本
- 修改说明
- 编辑历史
- 发布状态

---

# 29. 模型模拟器

Studio 必须提供模拟能力。

至少支持：

```text
模拟 N 个随机/规则化答题样本
固定随机种子
角色命中分布
角色不可达检测
角色占比异常检测
角色相似度过高提示
```

示例：

```text
诸葛亮 14.2%
曹操   12.8%
...
张飞    3.9%

⚠ 张飞过低
⚠ 诸葛亮 / 司马懿区分不足
```

不能上线一个只有少数角色会被命中的测试。

---

# 30. 题目分析

正式有流量以后，后台要能统计：

```text
每题曝光
每题选项分布
每题平均耗时
每题跳失
每题区分度（后续完善）
测试完成率
角色分布
结果分享率
结果付费率
```

V1 数据结构必须预留。

---

# 31. 发布与版本

测试状态：

```text
草稿
内部测试
待审核
灰度
正式
下线
```

每次正式发布产生版本：

```text
testVersion
modelVersion
resultTemplateVersion
```

历史记录不允许被新版反向篡改。

---

# 32. 每次测试必须保存的数据

至少：

```text
userId / anonymousId
testId
testVersion
modelVersion
worldId
startedAt
completedAt
answers
rawDimensionScores
normalizedDimensionScores
localDimensionScores
topMatches
finalCharacterId
matchScore
language
purchaseStatus
reportVersion
personalitySnapshotBefore
personalitySnapshotAfter
stageSnapshotId
referralAttributionId
```

完成记录原则：

- 历史不可覆盖
- 复测新增记录
- 结果可重算但必须保存原始结果
- 用户能看到历史版本
- 管理员可审计

---

# 33. 推荐核心数据实体

至少设计：

```text
User
AnonymousIdentity
AuthIdentity
World
Test
TestVersion
Question
Option
Dimension
OptionWeight
Character
CharacterVector
TestAttempt
Answer
ResultSnapshot
PersonalitySignal
PersonalityProfile
StageSnapshot
CollectionItem
Achievement
Product
Price
Order
OrderItem
PaymentTransaction
Membership
ReferralCode
ReferralAttribution
PointLedger
Affiliate
AffiliateApplication
AffiliateAttribution
CommissionLedger
RiskFlag
Experiment
AnalyticsEvent
AdminUser
AdminRole
AuditLog
Asset
```

不得用一个 giant JSON collection 解决全部问题。

允许部分复杂模型使用 JSON，但必须有清晰 schema 和版本。

---

# 34. 云端存储要求

正式产品目标是云端。

但当前开发必须做到 provider 可替换。

推荐策略：

- PostgreSQL 作为核心结构化数据模型
- ORM 使用 Drizzle 或 Prisma（二选一，不要混用）
- 本地开发允许 SQLite / 本地 Postgres
- 文件资源使用对象存储抽象
- Auth 使用 adapter
- 支付使用 provider adapter

不得把具体云厂商 SDK 散落在业务层。

建议 packages：

```text
packages/
  personality-engine
  database
  domain
  schemas
  ui
  analytics
  auth
  payments
  referrals
  config
```

---

# 35. 推荐技术架构

优先个人开发维护成本。

推荐：

```text
pnpm workspace
TypeScript
Next.js
React
PostgreSQL
Drizzle ORM 或 Prisma
Zod
Vitest
Playwright
ESLint
Prettier
```

推荐结构：

```text
answer-mystery/
├ apps/
│  ├ client/        # 用户端 Web / H5
│  └ studio/        # 管理后台
│
├ packages/
│  ├ ui/
│  ├ domain/
│  ├ schemas/
│  ├ database/
│  ├ personality-engine/
│  ├ analytics/
│  ├ auth/
│  ├ payments/
│  ├ referrals/
│  └ config/
│
├ docs/
├ scripts/
├ .env.example
└ README.md
```

不要因为想“微服务”而过度设计。

V1 以模块化单体为优先。

---

# 36. 视觉设计要求

这是全新品牌。

不要继承任何旧项目画风。

设计方向目标：

```text
Editorial Fantasy × Modern Game UI
高级编辑设计 × 轻幻想世界 × 克制的游戏化
```

禁止：

- 廉价测试网站
- 紫色占卜模板
- 心理咨询模板
- 典型 AI 科技蓝
- 手游大厅
- 满屏发光
- 过度 3D
- 过度玻璃拟态
- 纯 SaaS 客户端观感

客户端强调：

- 世界感
- 高留白
- 强主视觉
- 情绪进入
- 内容节奏
- 精致结果
- 高质量分享

Studio 强调：

- 中性
- 清晰
- 高密度
- 可验证
- 桌面效率

后台不要随世界换皮。

---

# 37. VI / Design System

必须先建立 design tokens：

```text
color
typography
spacing
radius
shadow
border
grid
breakpoint
motion
z-index
```

客户端组件至少：

```text
WorldCard
TestCard
QuestionCard
ChoiceButton
Progress
CharacterHero
ResultMetric
TraitChart
Paywall
ShareCard
CollectionCard
StageCard
Timeline
FriendCompare
```

Studio 组件：

```text
DataTable
EditorTree
PropertyPanel
PreviewCanvas
DimensionSlider
CharacterMatrix
WeightEditor
PublishPanel
AnalyticsChart
AuditTimeline
```

如果 Codex 当前环境拥有 Product Design / Figma 等可用技能或插件：

**必须优先使用设计技能完成关键 UI 原型/设计系统验证，再实施页面。**

不要直接手写一套粗糙 CSS 后宣称“设计完成”。

---

# 38. 世界主题系统

统一 UI Core + Theme Skin。

例如：

```text
三国：
墨 / 朱砂 / 旧金

希腊：
石灰白 / 爱琴海蓝 / 古典金

山海经：
青绿 / 岩色 / 朱红

RPG：
夜蓝 / 秘银 / 魔法光

末日：
灰 / 锈 / 警戒色
```

世界可以改变：

- 主视觉
- 配色
- 装饰
- 插画
- 声音（未来）
- 小范围动效语言

世界不得改变：

- 页面信息架构
- 组件逻辑
- 答题操作规则
- 可访问性
- 基础排版系统

---

# 39. Motion

动效是设计系统的一部分。

一级：

- 世界进入
- 结果揭晓
- 阶段画像形成
- 身份解锁

二级：

- 选择答案
- 卡片进入
- 图鉴点亮
- 数值变化
- 人格图变化

三级：

- hover
- press
- loading
- progress
- tooltip

原则：

```text
高级感来自节奏，不来自特效数量。
```

必须尊重：

```text
prefers-reduced-motion
```

---

# 40. 分享卡

分享卡必须作为独立可生成资产，而不是让用户截图页面。

至少包含：

- 世界名称
- 身份
- 匹配度
- 关键词
- 一句结果文案
- 品牌
- CTA
- 分享参数 / 邀请码
- 可选二维码

分享卡是增长入口之一。

---

# 41. 数据分析

所有关键行为必须事件化。

至少：

```text
landing_view
test_detail_view
test_start
question_view
question_answer
test_resume
test_complete
result_view
register_prompt_view
register_complete
paywall_view
purchase_start
purchase_success
purchase_refund
share_generate
share_click
referral_register
second_test_start
profile_view
stage_view
membership_view
membership_purchase
```

Studio Dashboard 必须展示：

- UV
- 开始测试
- 完成
- 注册
- 付费
- 收入
- 分享
- 第二测试
- 7日留存

---

# 42. 隐私和安全

这是人格/行为类产品。

必须遵循最小必要。

不得默认要求：

- 真实姓名
- 身份证
- 性别
- 出生日期
- 城市
- 精确定位

除非某功能确实需要。

必须：

- 密码/令牌安全
- 密钥不入库
- 管理员权限
- 操作日志
- 敏感操作审计
- CSRF/XSS/注入防护
- rate limit
- 数据导出 / 删除能力预留
- 用户可删除账户及历史数据（根据最终法规/业务规则完善）
- 隐私政策入口
- 趣味测试免责声明

文案不得暗示：

- 医疗诊断
- 心理疾病诊断
- 命运预测
- 权威人格认证
- 职业决定
- 替用户作重大决定

---

# 43. 管理员权限

至少：

```text
Owner
Admin
Editor
Analyst
Finance
Support
```

可以后续增加 Translator。

关键操作必须 AuditLog：

```text
谁
何时
操作了什么
原值
新值
原因
```

---

# 44. V1 验收顺序

禁止一次开发完所有内容再给用户看。

必须分关卡。

## Gate 0 — Project Bootstrap

交付：

- 新目录
- Git
- workspace
- README
- architecture
- scripts
- env example
- lint/test/typecheck

状态：

```text
ANSWER_MYSTERY_GATE_0=READY_FOR_REVIEW
```

人工确认后继续。

## Gate 1 — Product + VI + Core UI Prototype

交付：

- 客户端核心信息架构
- Design tokens
- 首页
- 世界页
- 答题页
- 结果页
- 我的秘境
- Studio 总览
- Studio 测试编辑器
- Desktop + Mobile 关键截图 / 可运行预览

状态：

```text
ANSWER_MYSTERY_GATE_1=READY_FOR_VISUAL_REVIEW
```

未经视觉通过，不进入大规模功能实施。

## Gate 2 — Personality Engine

交付：

- 8维模型
- 题目权重
- 角色向量
- deterministic scorer
- TOP N
- tests
- model simulator

状态：

```text
ANSWER_MYSTERY_GATE_2=READY_FOR_ENGINE_REVIEW
```

## Gate 3 — 三国全链路

交付：

```text
游客
→ 测试
→ 结果
→ 云存档
→ 注册认领
→ 人格档案
→ 本次统计
→ 阶段画像
→ 付费 Mock
→ 分享
```

状态：

```text
ANSWER_MYSTERY_GATE_3=READY_FOR_END_TO_END_REVIEW
```

## Gate 4 — Studio 可生产

必须可以在后台：

```text
新建世界
新建测试
加题
配权重
建角色
配结果
配价格
预览
模拟
发布测试版本
```

不改代码。

状态：

```text
ANSWER_MYSTERY_GATE_4=READY_FOR_STUDIO_REVIEW
```

## Gate 5 — Multi-World Runtime + Content MEGA

交付：

- Generic Multi-World Runtime（任意已发布世界通用 Runner）
- 六个世界：三国 + 山海经 + 西游 + 江湖 + 末日 + 希腊神话
  - 6 worlds / 6 tests / 72 questions / 288 options / 72 characters
- Immutable publication version pinning（Start 钉扎 V1，V2 发布后原 Attempt 保持 V1）
- Offline 语义（阻止新 Start，已钉扎 Attempt 可完成，历史版本可读）
- Multi-World Collection / My Mystery / Claim
- Content Pack（Validate / Dry Run / Import / Re-import / Conflict / Export）
- Studio Content Portfolio（六世界一览 + 10k 模拟 QA）
- 新世界内容创作指南与版权自审

文档：

```text
docs/gate-5-multi-world-runtime.md
docs/content-pack-format.md
docs/content-authoring-guidelines.md
docs/runtime-version-pinning.md
```

状态：

```text
ANSWER_MYSTERY_GATE_5=READY_FOR_GATE_5_MULTI_WORLD_RUNTIME_CONTENT_MEGA_REVIEW
```

---

# 45. Codex 每个 Gate 的工作方式

每一个 Gate：

1. 先检查现状。
2. 只实施当前 Gate。
3. 运行 lint。
4. 运行 typecheck。
5. 运行 unit tests。
6. 需要浏览器的运行 Playwright / 本地真实预览。
7. 做视觉检查。
8. 输出变更清单。
9. 输出风险。
10. 停止。
11. 等人工验收。

不要未经批准连续跨多个 Gate。

---

# 46. 禁止事项

- 不复用旧项目。
- 不擅自恢复旧文件。
- 不自行部署生产。
- 不自行购买资源。
- 不自行注册外部收费服务。
- 不绕过支付主体限制。
- 不使用真实个人敏感信息做 seed。
- 不把测试结果写成医学结论。
- 不把 AI 当人格判定算法。
- 不做多级分销。
- 不做虚拟币充值。
- 不做赌博式抽卡。
- 不把所有测试写死在代码。
- 不为每个世界重新复制一套页面。
- 不为了“高级”堆满动画。
- 不用临时 placeholder 视觉冒充正式视觉通过。
- 不在未通过视觉 Gate 时继续大规模写 UI。
- 不因为时间紧缩减 Studio 为简单 CRUD。

---

# 47. V1 非目标

当前不要求：

- 国际版
- 英文正式内容
- 海外支付
- App
- 微信小程序正式发布
- iOS / Android 原生
- 自动现金提现
- 大模型实时报告
- 50+测试
- 完整年度报告
- 复杂好友社交网络
- 多级组织
- 企业端
- 心理咨询
- 医疗诊断

架构可预留，不开发。

---

# 48. Codex 最终每轮回执格式

每个 Gate 结束必须输出：

```text
ANSWER_MYSTERY_RESULT=<STATUS>

PROJECT_ROOT=
BRANCH=
HEAD=

GATE=
GATE_STATUS=

IMPLEMENTED=
- ...

NOT_IMPLEMENTED=
- ...

TESTS=
- lint:
- typecheck:
- unit:
- e2e:
- visual:

FILES_CHANGED=
- ...

DATABASE_CHANGES=
- ...

EXTERNAL_SERVICES_USED=
- ...

REAL_PAYMENT_CONNECTED=NO
PRODUCTION_DEPLOYED=NO
REAL_USER_DATA_MODIFIED=NO

KNOWN_RISKS=
- ...

HUMAN_REVIEW_NEEDED=
- ...

NEXT_SAFEST_STEP=
```

如果需要用户提供资源、主体、商户号或其他外部条件：

只说明需要什么，不要伪造或绕过。

---

# 49. 第一个实际执行任务

收到本 README 后，Codex **不要直接开始实现全部系统**。

立即执行：

## ANSWER_MYSTERY_GATE_0

目标：

1. 检查 `D:\Projects2\answer-mystery`。
2. 安全创建新工程（仅当目录不存在或明确为空）。
3. 初始化 Git。
4. 建立推荐 monorepo。
5. 建立 client / studio / shared packages 基础骨架。
6. 建立 lint / typecheck / test。
7. 建立 `.env.example`。
8. 建立 `docs/architecture.md`。
9. 将本 README 放到项目根目录。
10. 运行全部基础检查。
11. 不做正式视觉。
12. 不接真实支付。
13. 不部署。
14. 不跨 Gate。

完成后输出：

```text
ANSWER_MYSTERY_GATE_0=READY_FOR_REVIEW
```

然后停止，等待人工验收。

---

# 50. 产品最高原则

所有实现都必须记住：

> **单次测试负责发现一个身份。**  
> **多个测试负责拼出此刻的你。**  
> **不同阶段负责记录变化中的你。**

答案秘境的长期价值不是：

```text
告诉用户一次“你是谁”
```

而是：

```text
让用户不断进入不同世界，
留下每一次选择，
最后看见不同阶段的自己。
```

这是一款测试驱动的开放式人格养成产品，而不是测试题集合。

---

# 51. 当前 Stage Profile V2 架构真相

Gate 8 在不改写 V1 与历史结果的前提下，将阶段画像升级为可长期积累的版本化检查点：

```text
immutable completed ResultSnapshot
→ latest result per logical test family
→ within-world aggregation
→ equal-weight world normalization
→ evidence / maturity / change / stability
→ append-only STAGE_PROFILE_V2 checkpoint
```

关键边界：

- 复测保留全部历史，但同一 test family 在当前静态画像中只有一个 canonical observation；
- 新结果、Guest claim 与缺失检查点 reconciliation 都有明确原因和幂等约束；
- legacy 用户只在实际 reconciliation 时间获得一个 baseline，不伪造过去的 V2 时间线；
- 推荐由 catalog、探索缺口、coverage 与 retake evidence 确定性地产生；
- PROFILE 分享绑定不可变检查点，只公开严格 allowlist；
- 支付、能量、奖励、邀请、订单和分享行为不能改变人格；
- Studio 只能查看版本、覆盖、成熟度、复测和诊断，不能动态调整算法或读取原始答案。

完整产品、算法、迁移与隐私合同见根目录 `DESIGN.md` 的“Gate 8 Stage Profile V2 truth contract”。

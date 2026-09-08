# Subject and WeChat Service Category Options

访问日期：2026-09-08。类别会变化，最终只以提交时微信公众平台后台对对应主体实际展示的现行类目、材料与审核意见为准。

## 已确认事实

用户已经在当前个人主体小程序后台人工确认：没有诚实适配“答案秘境 / 趣味互动测试 / 角色测试 / 娱乐型人格结果”的服务类目。

本次又在微信官方《小程序开放的服务类目》个人主体部分逐项核对。个人部分显示的一级类目为物流服务、教育服务、交通服务、生活服务、餐饮服务、旅游服务、工具、商业服务、体育；其中工具子项包含记账、日历、天气、办公、图片处理、计算器、报价/比价、信息查询、预约/报名、健康管理、备忘录等。官方个人列表没有出现“人格”“心理”“角色测试”“趣味互动测试”“投票”“电子娱乐服务”或“休闲娱乐”等可直接覆盖本产品核心功能的文字。

这不是允许把产品改名为“信息查询”“教育”“健康管理”“办公”来过审。服务能力与类目必须真实一致。

```text
PERSONAL_SUBJECT_CATEGORY_MATCH=NO
MINIPROGRAM_CATEGORY_STATUS=BLOCKED_NO_APPLICABLE_CATEGORY_FOR_PERSONAL_SUBJECT
```

## 主体对比（面向 Answer Mystery）

| 维度 | PERSONAL | INDIVIDUAL_BUSINESS | ENTERPRISE |
| --- | --- | --- | --- |
| 当前可行性 | BLOCKED：后台无诚实适配类目 | NEEDS_MANUAL_WECHAT_BACKEND_CONFIRMATION | NEEDS_MANUAL_WECHAT_BACKEND_CONFIRMATION |
| 可能类目 | 不猜、不硬套 | 官方非个人表更广，但本次没有找到可可靠断言适配“人格/角色趣味测试”的具体类目 | 同左；必须用拟注册主体在后台核对实际类目和资质 |
| 额外资质 | 当前无可用类目，讨论附加材料不能消除 blocker | 营业执照、经营范围、管理员/法人、可能的类目专项材料，均需后台确认 | 企业登记、管理员/法人、可能的类目专项材料，均需后台确认 |
| 支付能力边界 | Gate 10 不实施；不能由“个人主体”推导可用 | 未来仍需微信支付商户与类目/经营/结算资格，另行审批 | 同左；企业主体不等于自动获得支付或全部类目 |
| 主体迁移成本 | 保持现状但正式发行 blocked | 注册与维护、域名/备案/小程序主体迁移、合同税务和后台重配 | 更高的公司治理、合同税务、域名/备案/小程序重配成本 |
| 审核风险 | 类目不匹配风险已确认 | 核心服务描述与类目是否被平台接受未知 | 同样未知；主体更完整不保证类目通过 |
| 仍需人工确认 | 无真实适配项即停止提交 | 用真实拟用主体查看后台可选类目、材料、支付与迁移政策 | 同左，并确认企业经营范围与内容资质 |

## 产品与工商规划依赖

选择主体不能只看注册难度。对 Answer Mystery，至少一起决定：

- 微信服务类目能否真实描述趣味答题与角色映射；
- 网站/APP/小程序备案主体与域名实名；
- 人物 IP 与商业素材合同由谁签署、授权给谁；
- 未来支付、退款、发票、税务和客服责任；
- 未来 50% 一级邀请收益若获单独授权时的实名、反作弊、税务、提现与平台规则；
- 小程序主体迁移时用户身份、openid 范围、AppID、域名和备案的技术迁移成本。

现有 50% 分享收益规则只作为未来依赖背景，Gate 10 没有实现真钱、积分提现或二级分销。

## 来源台账

| SOURCE | ACCESS_DATE | 类型 | CONFIDENCE | 用途与限制 |
| --- | --- | --- | --- | --- |
| [微信官方：小程序开放的服务类目](https://developers.weixin.qq.com/miniprogram/product/material/) | 2026-09-08 | OFFICIAL / 微信 | HIGH（页面当日内容） | 直接核对个人主体列表与词项；页面说明类目会调整，最终以提交要求为准。 |
| 用户当前小程序后台人工核对 | 2026-09-08 前已确认 | FIRST_PARTY_MANUAL_EVIDENCE / NON_OFFICIAL_DOCUMENT | HIGH（当前账号） | 确认个人主体当前没有适配类目；不代表其他主体后台。 |

没有使用论坛、自媒体或“代过审”营销文作为类目结论依据。

```text
INDIVIDUAL_BUSINESS_CATEGORY_RESEARCH=NEEDS_MANUAL_WECHAT_BACKEND_CONFIRMATION
ENTERPRISE_CATEGORY_RESEARCH=NEEDS_MANUAL_WECHAT_BACKEND_CONFIRMATION
WECHAT_PAYMENT_IMPLEMENTED=NO
REAL_PAID_TEST_IMPLEMENTED=NO
MEMBERSHIP_PAYMENT_IMPLEMENTED=NO
WITHDRAWAL_IMPLEMENTED=NO
```

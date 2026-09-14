# Privacy and Data Lifecycle

## 真实微信身份启用后的数据面

| 数据                               | 是否收集/处理     | 目的                             | 保存位置/边界                                                |
| ---------------------------------- | ----------------- | -------------------------------- | ------------------------------------------------------------ |
| `wx.login` temporary code          | 短暂处理          | server 向微信换取已验证身份      | 只在请求内存和 outbound request；不记录日志、不持久化。      |
| WeChat `openid`                    | 是，server-only   | provider-scoped identity mapping | `auth_identity.providerSubject`；不作为 UI ID，不发客户端。  |
| Optional `unionid`                 | provider 可能返回 | 当前只校验，不用于合并           | 当前不持久化、不发客户端。                                   |
| WeChat `session_key`               | 不收进业务模型    | 本 Gate 不需要                   | provider 解析后不返回，未持久化。                            |
| Canonical user/auth session        | 是                | 登录、所有权、撤销               | server database；客户端只持 opaque token。                   |
| Guest credential/claim history     | 是                | 未登录使用、登录后历史认领与幂等 | server database；token 只保存 hash。                         |
| 测试答案、attempt、result snapshot | 是                | 完成答题、展示历史与可审计结果   | server persistence；completed history 受 immutability 保护。 |
| 时间线/Stage Profile               | 是                | 复看与画像演进                   | server persistence；基于固定历史 snapshot 语义。             |
| Correlation/security events        | 有限              | 运维与滥用分析                   | 脱敏日志，不含 code/token/完整答案/完整画像。                |

当前产品不需要并且 Gate 10 未增加：手机号、定位、通讯录、相册、摄像头、麦克风、运动信息。若未来功能请求其中任何权限，必须重新做最小必要性、微信隐私声明、授权 UI 与生命周期评审。

## 用途限制与最小化

- 微信标识只用于身份映射、会话与 Guest 历史归属；不用于公开昵称或画像标签。
- 完整答案轨迹和完整人格画像禁止进入 production log。
- rate-limit 网络主体通过 HMAC 派生，不直接把 IP 写入 bucket key；trusted proxy 必须先覆盖并验证单值真实 IP。
- share 继续是 presentation layer，不重算或覆盖 canonical snapshot。

## Retention

已有 anonymous retention policy 明确是 non-production policy，不能被默认为生产政策。正式上线前必须确定：Guest 未完成/已完成记录、认证账户、security log、claim record 和备份的保留期；同时处理法定保存、争议审计和删除请求之间的关系。

ResultSnapshot、claim history、profile checkpoint 是历史真相；在合法保留期间不能用当前算法重算替代。删除政策需要同时覆盖 live database、search/log、backup expiry 和已生成 public share 的失效。

## Account deletion audit

当前存在 session revoke、只读 archive/export 和非生产匿名 retention；不存在完整的：

- 账户删除；
- WeChat identity unlink；
- 个人结果选择性/整体删除；
- share 撤销后的全链传播；
- backup 到期擦除与用户确认回执。

Gate 10 没有擅自删除或改变历史数据库语义。正式发行前应设计经法律/产品确认的状态机：验证身份 → 停止新写入/撤销 session → 处理 share → soft-delete/法定保留隔离 → 异步物理删除 → backup 到期策略 → 可审计但不泄露的完成回执。

## 微信隐私准备

未来需要在微信后台按实际调用 API 和数据字段完成隐私保护指引/用户同意流程。本次参考腾讯云微信隐私合规接入说明作为平台操作线索，但最终必须以微信后台及官方开发文档当时要求为准。

SOURCE：[腾讯云：微信小程序用户隐私保护指引相关说明](https://cloud.tencent.cn/document/product/1301/97930)
ACCESS_DATE：2026-09-08
TYPE：OFFICIAL_VENDOR / NON_GOVERNMENT
CONFIDENCE：MEDIUM_HIGH（平台接入说明；发布时需微信后台再确认）

```text
ACCOUNT_DELETION_READINESS=DESIGN_DOCUMENTED_IMPLEMENTATION_REQUIRED_BEFORE_RELEASE
PRIVACY_READINESS=PASS_DATA_INVENTORY_PENDING_PLATFORM_DECLARATION_AND_DELETION
```

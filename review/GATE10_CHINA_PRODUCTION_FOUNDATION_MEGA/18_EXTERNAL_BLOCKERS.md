# Remaining External Blockers

以下事项不会被仓库代码、mock 或本地截图诚实地消除。它们不是 Gate 10 code failure，也没有获得执行授权。

| Blocker                          | 当前状态                                              | 谁/什么才能解除                                         | Gate 10 保护行为                                              |
| -------------------------------- | ----------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------- |
| 适配微信服务类目                 | `BLOCKED_NO_APPLICABLE_CATEGORY_FOR_PERSONAL_SUBJECT` | 用户决定主体方案，并在微信真实后台确认诚实适配类目/材料 | 不硬套信息查询、教育、健康、办公、预约等。                    |
| 主体方案                         | PENDING                                               | 用户在个人/个体工商户/企业之间做业务、法律与成本决策    | 只提供矩阵，不代注册。                                        |
| 真实域名                         | PENDING                                               | 用户授权购买/实名并选定长期域名                         | 不购买、不假造 ownership。                                    |
| ICP / APP(小程序)备案            | PENDING                                               | 真实主体、域名、接入商和主管流程                        | 不提交、不填写虚构编号。                                      |
| 公安备案适用性                   | PENDING_NEEDS_LOCAL_CONFIRMATION                      | 属地公安/接入商/专业意见                                | 只记录深圳官方实施例，不泛化。                                |
| HTTPS deployment / legal domains | PENDING                                               | 云部署、证书、DNS、微信后台 request/download 配置       | release origin 缺值/HTTP/loopback 失败关闭。                  |
| 真实 WeChat AppSecret            | PENDING                                               | 用户通过 server secret manager 注入                     | 客户端 0 hit；不请求用户把 secret 放入聊天或 Git。            |
| Live WeChat login                | PENDING                                               | staging、真实 code、AppID/AppSecret、合法域名           | provider contract 用 fake/controlled HTTP 完成，不假称 live。 |
| Managed Postgres                 | PENDING                                               | 基础设施、secret、容量、migration 审批                  | 不连接生产库；local migrate 拒绝 non-loopback。               |
| Shared production rate limit     | PENDING                                               | 网关/WAF/共享原子 store                                 | 单进程 limiter 明确标为基础而非多实例完成。                   |
| Commercial asset approvals       | PENDING                                               | 每张图的来源/版权/人工商业批准                          | 空 production manifest；未批准数为 0，批准数也为 0。          |
| Privacy backend declaration      | PENDING                                               | 实际主体、微信后台、最终数据/权限文本                   | 数据 inventory 已列，不虚构已经提交。                         |
| Account deletion                 | IMPLEMENTATION_REQUIRED                               | 法律/产品 retention 决策 + 独立实现/测试                | 不擅自删除历史或改变 snapshot 语义。                          |
| Backup/restore drill             | PENDING                                               | 托管数据库和隔离恢复环境                                | 只给策略，不假称已备份。                                      |
| Physical-device review           | PENDING                                               | 实体手机、真实网络、人工验收                            | 当前证据标注为 DevTools simulator。                           |
| WeChat review submission         | PENDING_SEPARATE_AUTHORIZATION                        | 用户明确授权且所有 prerequisite 完成                    | 本 Gate 不提交。                                              |

## 支付与收益冻结

```text
WECHAT_PAYMENT_IMPLEMENTED=NO
REAL_PAID_TEST_IMPLEMENTED=NO
MEMBERSHIP_PAYMENT_IMPLEMENTED=NO
WITHDRAWAL_IMPLEMENTED=NO
```

既有未来 50% 一级邀请收益规则没有变成真钱功能。主体、支付商户、实名、税务、风控、反自买、退款和提现都必须在另一个明确授权的 Gate 中处理。

## 外部 readiness 当前机器可读状态

`pnpm gate10:production-readiness` 在不提供真实生产值时输出：

```text
CODE_READINESS=PASS
EXTERNAL_CONFIGURATION_READINESS=BLOCKED_EXTERNAL_CONFIGURATION
```

这是预期和正确结果。只有未来所有真实外部条件完成后，才应使用 `--require-external` 要求外部项也为 PASS。

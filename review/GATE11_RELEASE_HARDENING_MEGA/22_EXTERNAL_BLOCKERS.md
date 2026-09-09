# External Blockers

这些 blocker 不因代码完整而自动变绿：

| 项目                   | 状态                                                  | 所需外部动作                                                       |
| ---------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| 个人主体类目           | `PERSONAL_SUBJECT_CATEGORY_MATCH=NO`                  | 不存在当前产品适用类目                                             |
| 小程序类目             | `BLOCKED_NO_APPLICABLE_CATEGORY_FOR_PERSONAL_SUBJECT` | 更换合法主体路径或调整产品后在微信后台复核                         |
| 个体工商户/企业        | `NEEDS_MANUAL_WECHAT_BACKEND_CONFIRMATION`            | 在对应真实主体后台确认类目、资质和服务内容                         |
| 正式域名/HTTPS/CDN     | PENDING                                               | 购买/控制域名，完成证书与微信合法域名配置                          |
| ICP                    | PENDING                                               | 由符合条件主体完成适用备案流程                                     |
| 正式 PostgreSQL/backup | PENDING                                               | 受控云资源、secret、监控、真实备份与恢复演练                       |
| 真实共享限流           | PENDING                                               | 选型并实现 production adapter、两实例验证                          |
| live WeChat login      | PENDING                                               | 真实 AppID/AppSecret、合法域名和授权测试账号                       |
| 商业人物资产           | PENDING                                               | owner/source/license proof 与人工批准；当前 0 approved / 6 pending |
| 隐私/保留/数据导出     | LEGAL/PRODUCT REQUIRED                                | 确认分类、保留窗口、用户请求与导出政策                             |
| 实体 iPhone/Android    | PENDING                                               | 按 `16_REAL_DEVICE_TEST_PLAN.md` 复审                              |
| Hosting shutdown       | PENDING INTEGRATION                                   | 托管层接入 SIGTERM/SIGINT stop-accept、drain、close boundary       |

支付、会员支付、真钱测试、提现和分享返利仍不在范围：`WECHAT_PAYMENT_IMPLEMENTED=NO`、`REAL_PAID_TEST_IMPLEMENTED=NO`、`MEMBERSHIP_PAYMENT_IMPLEMENTED=NO`、`WITHDRAWAL_IMPLEMENTED=NO`。

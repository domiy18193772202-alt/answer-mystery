# WeChat Release Checklist

本清单用于未来独立发布 Gate。全部外部动作在 Gate 10 中保持未执行。

## 主体、类目与备案

- [ ] 决定 PERSONAL / INDIVIDUAL_BUSINESS / ENTERPRISE；保存决策与授权人。
- [ ] 使用真实拟用主体在微信后台确认有且仅有诚实适配的服务类目与材料。
- [ ] 如果仍无适配类目，停止提交；不得套用信息查询、教育、健康管理、办公或预约报名。
- [ ] 完成适用的网站 ICP 与 APP/小程序备案；核对主体、域名、接入商与编号展示。
- [ ] 向属地/接入商确认公安备案等后续事项。

## 域名与基础设施

- [ ] 购买/实名域名（需单独授权），确定 brand/Web/API/assets/admin 角色。
- [ ] 部署有效 HTTPS 与证书续期监控；production 不允许 loopback/HTTP。
- [ ] 在微信后台配置 request 合法域名及实际需要的 download/image 域名。
- [ ] 部署 managed Postgres、连接预算/外部 pooler、最小权限角色。
- [ ] 建立受控 production migration job、PITR、备份与恢复演练。
- [ ] 上线 shared rate-limit/WAF、监控、脱敏日志与告警。

## 微信身份

- [ ] 从 secret manager 注入真实 `WECHAT_APP_SECRET`，绝不进入小程序/日志。
- [ ] 配置真实 AppID、Auth/Guest HMAC rotation、rate-limit privacy key、trusted proxy。
- [ ] 在 staging 用新 `wx.login` code 验证 code2session、timeout/upstream 错误和 canonical mapping。
- [ ] 验证 Guest 两条以上历史认领、重试幂等、旧版本/result snapshot/Stage Profile 保持。
- [ ] 验证 session revoke、key rotation 和异常 claim 后 session 撤销。

## 隐私、内容与用户支持

- [ ] 微信后台隐私保护指引逐项对应实际 API/数据类型与使用目的。
- [ ] 上线用户同意流程、隐私文本、测试娱乐声明、客服联系渠道（是否强制由平台后台确认）。
- [ ] 完整实现账户注销/identity unlink/result/share/backup 生命周期，并做人工验收。
- [ ] 说明登录、分享、人物映射与结果画像；不声称医学/心理诊断。
- [ ] 每张人物素材保留来源、权利链、人工审查和商业使用批准证据。
- [ ] production manifest 仅包含双批准 remote assets；验证 CDN 失败 fallback。

## 构建、设备与提交

- [ ] 用真实 production origins/AppID 运行 `pnpm gate10:production-readiness -- --require-external`；代码与外部配置均需 PASS。
- [ ] 复核 bundle 对 AppSecret、DB URL、session signing、debug、WebView、local assets 为 0 hit。
- [ ] 在至少 320/390 及主流实体微信设备完成 HOME/WORLD/QUESTION/RESULT/MINE、18 题、分享与登录 smoke。
- [ ] 微信开发者工具关闭 vConsole/debug；验证 URL check 与合法域名。
- [ ] 人工复核所有提交文案、截图、类目描述与实际功能一致。
- [ ] 获得独立“提交微信审核”授权后才执行提交。

## 明确不属于 Gate 10

```text
WECHAT_PAYMENT_IMPLEMENTED=NO
REAL_PAID_TEST_IMPLEMENTED=NO
MEMBERSHIP_PAYMENT_IMPLEMENTED=NO
WITHDRAWAL_IMPLEMENTED=NO
WECHAT_REVIEW_SUBMISSION_PERFORMED=NO
```

如未来启动支付/50% 一级邀请收益，必须另行处理商户资格、实名、税务、风控、退款、提现、平台规则与反自买；不能由本清单自动授权。

# Production Readiness Audit

审计日期：2026-09-08
审计范围：Gate 9 基线上的 monorepo、Gate 10 变更和未来中国大陆发行边界。

## 仓库构成

应用：`apps/client`（Next.js Web/API）、`apps/studio`（内容管理）、`apps/wechat-miniapp`（Taro 微信小程序）。

共享包：`analytics`、`application`、`auth`、`config`、`database`、`domain`、`payments`、`personality-engine`、`presentation`、`referrals`、`schemas`、`ui`。Gate 10 没有复制这些包中的人格、结果或画像算法。

## 分类总表

| 领域                    | 当前分类                           | 证据与边界                                                                                         |
| ----------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------- |
| Gate 8/9 产品语义       | PRODUCTION_READY（冻结）           | Gate 8 result/profile 与 Gate 9 回归通过；冻结路径无 diff。                                        |
| Production server entry | PRODUCTION_READY（基础）           | Next server runtime 统一加载配置、persistence、identity、logging、readiness。                      |
| 环境模型                | PRODUCTION_READY                   | `LOCAL_REVIEW` / `WECHAT_DEV` / `STAGING_FUTURE` / `PRODUCTION_FUTURE`；release 环境缺值直接抛错。 |
| PostgreSQL persistence  | NEEDS_HARDENING                    | adapter、事务、索引、超时已有；真实容量、外部连接池、生产迁移与恢复演练尚未配置。                  |
| Memory repository       | LOCAL_ONLY / DO_NOT_SHIP           | `NODE_ENV=production` 强制 Postgres；future release 环境也强制 Postgres。                          |
| Secrets                 | PRODUCTION_READY（代码边界）       | server-only 解析；小程序源码/配置/production dist 对敏感名 0 hit；真实 secret 未提供。             |
| WeChat identity         | PRODUCTION_READY（contract）       | Real/Disabled/Test provider；真实联网验证是 `PENDING_EXTERNAL_CONFIGURATION`。                     |
| Guest claim             | PRODUCTION_READY                   | 复用既有 `claimGuestHistory` 与 reconciliation；双结果、幂等、版本与 snapshot 测试通过。           |
| Health                  | PRODUCTION_READY（基础）           | `/api/health/live` 与只读 `/api/health/ready`；响应不含连接串或 secret。                           |
| Readiness coverage      | NEEDS_HARDENING                    | 当前探测 cloud identity 与 published persistence；growth persistence 没有独立 ping contract。      |
| Structured logging      | PRODUCTION_READY（基础）           | JSON event、request correlation、敏感键递归脱敏、字段/深度/长度上限。                              |
| API origin              | PRODUCTION_READY                   | release 只接受无路径、无 query/hash/userinfo、非 loopback HTTPS origin。                           |
| Browser mutation origin | PRODUCTION_READY                   | Web JSON mutation 要求精确 same-origin；小程序通过受控 client contract/authority。                 |
| Remote assets           | PRODUCTION_READY（闸门）           | production manifest 只接收双批准 HTTPS 条目；当前为空，安全 fallback。                             |
| Commercial rights       | EXTERNAL_BLOCKER                   | 代码不代替版权/商业授权判断；当前 approved production asset 为 0。                                 |
| Authentication/session  | PRODUCTION_READY（基础）           | Guest/Auth 独立 opaque HMAC keys；微信 provider subject 映射内部 canonical IDs。                   |
| Rate limiting           | NEEDS_HARDENING                    | 关键入口已有每分钟进程内限流；多实例正式部署前要共享存储或网关限流。                               |
| Request size            | PRODUCTION_READY（基础）           | JSON 默认 4 KiB；微信 exchange 1 KiB；provider response 8 KiB；只接收显式字段。                    |
| Error surface           | PRODUCTION_READY                   | 客户端仅稳定有限 error code；未知错误统一 `server_error`，不回传 stack/SQL/raw upstream。          |
| Security headers        | PRODUCTION_READY（基础）           | CSP、COOP、Permissions-Policy、Referrer-Policy、nosniff、DENY；production HSTS。                   |
| WeChat package contract | PRODUCTION_READY（代码）           | 非 tourist AppID、`urlCheck=true`、7 pages/2 tabs、无 WebView/debug/local assets。                 |
| Domain/HTTPS/ICP        | EXTERNAL_BLOCKER                   | 架构与清单完成；未购买、备案、部署或配置微信合法域名。                                             |
| WeChat service category | EXTERNAL_BLOCKER                   | 个人主体官方列表与后台均无诚实适配；不得硬套其他类目。                                             |
| Privacy declaration     | NEEDS_HARDENING / EXTERNAL_BLOCKER | 数据清单完成；微信后台声明、注销实现与最终文本需上线前完成。                                       |
| Account deletion        | NEEDS_HARDENING                    | 仓库没有完整删除/解绑流程；只记录设计，不改变历史语义。                                            |
| Production deployment   | DO_NOT_SHIP                        | 无 IaC、域名、证书、real secret、external store、backup drill 与审批。                             |
| Payment/withdrawal      | DO_NOT_SHIP                        | 本 Gate 明确未实施；现有 future growth 能力不得被视为真实支付入口。                                |

## PostgreSQL 连接模型

- Cloud identity pool：最大 10；idle timeout 20 秒；connect timeout 5 秒。
- Published/studio pool：最大 4（runtime 显式传入）；相同 timeout。
- Growth pool：最大 6；相同 timeout。
- 单个 client server 进程理论总上限约 20 个连接。正式容量必须乘以实例数，结合托管数据库连接上限决定是否增加外部 pooler；当前不能宣称容量验证完成。

## 迁移与恢复

当前 migration 为 `0000` 至 `0011`。仓库 `db:migrate` 会拒绝非 loopback `DATABASE_URL`，因此不会从本地工作单误写生产库；代价是上线前必须另行建立有审批、备份点、dry-run、锁与回滚策略的生产迁移作业。Gate 10 没有生成或执行新 migration。

## 最终审计判断

```text
PRODUCTION_ENV_CONTRACT=PASS
PRODUCTION_FAIL_CLOSED=PASS
CODE_READINESS=PASS
EXTERNAL_CONFIGURATION_READINESS=BLOCKED_EXTERNAL_CONFIGURATION
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
```

# Readiness Audit

审计先于实现完成。原始审计保留在 `review/gate-11-release-hardening/readiness-audit.md`；本文件记录实施后的复审映射。

## READY

- 复用既有 canonical user、微信身份、guest claim、opaque session、ResultSnapshot、Stage Profile V2、分享和 growth repository 边界。
- 服务端从当前 opaque session 派生删除对象；客户端正文不接受 `userId`。
- 账户删除有单一 application service、内存与 PostgreSQL persistence；PostgreSQL 在一个事务内删除/去标识并生成最小完成收据。
- 同一旧 token 与同一幂等键可取回原完成收据；其他旧 token 操作失败。
- 独立微信解绑因没有替代登录因子而明确 fail closed，不保留半实现。
- `RateLimitStore`、内存/测试实现、共享存储契约及多实例 fail-closed guard 已建立。
- 迁移 status、dry-run、显式 production runner、advisory lock、schema compatibility 已建立并在隔离 PostgreSQL 验证。
- core/growth persistence 使用只读 ping；liveness/readiness 分离；PRODUCTION_FUTURE 启动缺项会停止。
- 资产审批 registry、完整性校验、hash pin、撤销和确定性生产 manifest 已建立。
- LOCAL_REVIEW 的“清除本机审查记录”和正式“注销账号”已在产品层明确分离。

## PARTIAL / HOSTING BOUNDARY

- 应用提供统一资源关闭入口，可关闭数据库池、限流 store 并 flush 日志；Next/托管层拥有 HTTP listener，因此停止接流量与等待在途请求仍需未来 hosting adapter 明确接线和验证。
- 数据导出需求尚未形成产品/法务决定，状态为 `DESIGN_REQUIRED`，未顺手搭建大型导出系统。

## EXTERNAL

真实共享限流存储、正式 PostgreSQL、真实备份存储、正式域名/CDN、ICP、真实 AppSecret/login、微信后台类目和合法域名、人物图商业批准、实体 iPhone/Android 复审均未触碰。

`PERSONAL_SUBJECT_CATEGORY_MATCH=NO`；`MINIPROGRAM_CATEGORY_STATUS=BLOCKED_NO_APPLICABLE_CATEGORY_FOR_PERSONAL_SUBJECT`；个体工商户/企业路径仍需微信后台人工确认。

## DO_NOT_CHANGE

100 题、325 选项、136 人物、人格引擎、人物向量、`WEIGHTED_RMS_DISTANCE_V1`、Stage Profile V2、正常 ResultSnapshot/published/history 不可变语义、Gate 9 guest-first/两 Tab/retake 语义及 Gate 10 四态环境/失败关闭/AppSecret 服务端边界均保持冻结。

## 工具审计

未发现“马尾辫/Ponytail”技能、插件、MCP 或依赖：`PONYTAIL_PLUGIN_AVAILABLE=NO`。等价审计使用 TypeScript、ESLint、Vitest、仓库符号/路径扫描、Git diff 和依赖脚本；未安装未知全局工具。

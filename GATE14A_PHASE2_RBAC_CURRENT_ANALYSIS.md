# Gate14A Phase 2 RBAC 现状分析

审计日期：2026-10-02。工作树：`D:/Projects2/answer-mystery-worktrees/gate14a-studio-operations-foundation`；分支：`codex/v1-gate14a-studio-operations-foundation`。Gate13 accepted source delta 保持继承，不将既有 dirty 文件计为本阶段成果。

| 能力             | 分类            | 现状与处理                                                                                                                                        |
| ---------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| AdminUser        | KEEP / REFACTOR | studio_admin_users 已有身份、六角色、active/disabled；复用，不另造账户或密码体系；补管理与审计事务。                                              |
| Auth             | KEEP            | studio_admin_sessions 已有 token hash、过期、撤销、停用检查；保留 production mock fail-closed，正式外部身份提供方仍未接入。                       |
| Role             | REFACTOR        | 六个角色已存在；改为唯一 AdminRole 策略目录。继续单角色分配，避免不必要多角色合并与重复关联表。                                                   |
| Permission       | REFACTOR        | VIEW/EDIT/PUBLISH_CONTENT 等六个权限太粗；统一 Resource/Action/Scope。旧权限仅作兼容适配，不作为第二套策略源。                                    |
| Middleware       | MISSING         | 无模块级页面门槛；集中路由授权和明确“无权限访问”；API/服务端仍强制授权。                                                                          |
| API checks       | REFACTOR        | 内容 route、用户 service 已鉴权；growth 用 role 白名单；统一资源授权并保留事务内 active/role 重查。                                               |
| Menu             | MISSING         | Shell 七组菜单无过滤，SystemHub 暴露工具；使用同一权限策略过滤菜单与深链。                                                                        |
| AuditLog         | KEEP / REFACTOR | studio_audit_logs 已有 actorId/action/entityType/entityId/before/after/reason/createdAt；复用脱敏函数，补 roleSnapshot/requestId 和正式字段别名。 |
| Admin governance | MISSING         | 无管理员列表、创建、角色分配、停用、权限目录页面/API；补原因必填、禁止自身停用/降权和 Owner 保护。                                                |

## 实施假设与边界

正式角色作为版本化内置策略，权限管理展示资源/动作/范围并通过管理员角色分配改变有效权限；不新增自定义角色或任意授予功能。Admin 负责运营，不可授予 Owner 或管理 Owner；只有 Owner 管理身份与角色。支持当前单角色即可完成用户要求，复用 role 列作为 AdminUser→AdminRole 关联。角色策略的源是唯一目录，避免另建并行权限系统。

全部规定资源注册，但 MEMBER/REWARD/WITHDRAWAL/CREATOR_SUBMISSION 的权限定义不产生业务实现。Scope 明确区分 ALL、SUPPORT；未知资源/动作/范围默认拒绝。Finance 不读内容模型，Support 只读客服用户数据，Analyst 只读。Bootstrap state 必须允许这些角色登录，同时裁剪无权限快照。

数据库只扩展已有 AuditLog；本地候选 SQL 不触碰 Gate13 migration、F3 snapshot 或 artifact。正式身份登录仍沿用现有会话与开发入口，不在本阶段引入密码或生产 IdP。无生产连接、migration、部署、发布、Git add/commit/push。

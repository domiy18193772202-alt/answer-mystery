# Gate14A Phase 2 RBAC 验证回执

日期：2026-10-02（Asia/Shanghai）。工作树：`D:/Projects2/answer-mystery-worktrees/gate14a-studio-operations-foundation`。分支：`codex/v1-gate14a-studio-operations-foundation`。HEAD：`d5fca1b5ac4ca9e0302207c1c9b425585bf8c61e`。本阶段未暂存、提交、推送。

## 实现结果

- 复用 `studio_admin_users`、`studio_admin_sessions`、`studio_audit_logs`。`AdminUser.role` 关联唯一的六角色 `AdminRole` 策略目录；Permission 由 Resource / Action / Scope 定义。旧 VIEW/EDIT/PUBLISH 权限是目录派生的兼容适配，不再维护独立角色权限表。
- 注册全部 18 个指定资源；Owner 全部，Admin 运营与发布，Editor 内容编辑，Finance 商业订单，Analyst 只读，Support 用户客服 `SUPPORT` 范围。未知角色或范围默认拒绝。MEMBER、REWARD、WITHDRAWAL、CREATOR_SUBMISSION 注册不产生业务实现。
- 新增 `/system/admins`、`/system/roles` 和 `/api/studio/admins`。支持查看、创建、分配角色、停用及查看有效权限。权限分配与管理员变更原因至少五个字；更新和 AuditLog 在同一事务内。禁止自身停用/降权，保护最后一个 active Owner；停用撤销既有会话。
- 七个一级菜单保持分组，内容下可见世界/测试/题库/角色；系统下按权限显示管理员/权限管理/操作日志。直接打开无权限深链显示“无权限访问”。Finance 与 Support 可以完成 state bootstrap，返回空内容快照；Support 详情不返回人格档案推断、奖励金额、订单金额或这些对应时间线。
- 内容 commands 使用统一 `requirePermission(resource, action, scope)`；预览、审计的旧入口通过同一目录适配。运营、用户入口补显式权限检查；内容编辑、发布/下线、内容导入、用户与运营服务在事务内重新检查 persisted admin 的角色及 active 状态。会话 bootstrap 本身是有意的认证入口，不要求管理员管理权限。
- 复用现有 AuditLog 字段 actorId/entityType/entityId/before/after，读取时映射为 actorAdminId/resourceType/resourceId/oldValue/newValue，追加 roleSnapshot/requestId。发布、下线、删除、内容/运营变更以及创建/分配/停用管理员继续或新增记录；旧历史记录的新字段保持未知，不伪造历史角色。开发首次创建 Owner 也写审计，重复登录不覆盖现有角色或停用状态。复用递归脱敏，密码、token、secret 不进入变更值及原因。

## 数据库候选变更

新增 `packages/database/drizzle/0017_gate14a_admin_governance.sql`，只给既有 AuditLog 追加两个 nullable text 列：`role_snapshot`、`request_id`。journal 追加第 18 项，schema-version 同步要求该版本；保留前 17 项顺序与 SQL。既有 Gate13 F2 测试仍核对第 17 项 F3 migration，追加第 18 项断言。

SQL SHA-256：`8c87e17f25a3ab79c39e2d5c581010fff298ad707bc8b46943c0230a0f5b5ca2`。

`migrationPlan()` 静态校验通过，18 项、最后一项与 required schema 一致。没有执行任何数据库 migration，没有建立 PostgreSQL 连接。

## 实际验证

| 检查                   | 命令 / 范围                                                         | 结果                                                                                          |
| ---------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| lint                   | `pnpm lint`，全仓库                                                 | PASS，exit 0                                                                                  |
| typecheck              | `pnpm typecheck`，根项目和 Client/Studio/WeChat Miniapp             | PASS，exit 0                                                                                  |
| unit                   | `pnpm test:unit`                                                    | PASS，42 文件，597 passed / 3 既有 skipped，exit 0                                            |
| HTTP integration       | `pnpm exec vitest run --config tests/gate14a.integration.config.ts` | PASS，26 passed；真实 HTTP handler + 真实认证/管理员治理服务 + 隔离 repository double，exit 0 |
| PostgreSQL integration | 同一配置的专用 PostgreSQL suite                                     | SKIPPED，3 项；未配置 `TEST_DATABASE_URL`，Docker 本地引擎未运行                              |
| 菜单渲染               | React SSR 测试                                                      | Owner 治理入口、Editor 内容子菜单、Support 客服入口及拒绝菜单验证通过                         |
| 边界                   | 本轮开始时 1,991 个 Git 可见文件 SHA-256 比较                       | 1,063 个受保护候选文件（review/artifact/snapshot/world/content-pack 路径）变化数为 0          |
| Git                    | 当前 branch / HEAD / cached diff / whitespace                       | 分支正确，HEAD 未变，暂存 0，`git diff --check` PASS                                          |

新增测试覆盖：Owner 资源动作全集；六角色正反权限；API 401/403；外源请求；注入权限字段；直接调用内容/发布/商业 API；管理员创建/分配/停用审计；既有 session 重新解析角色；disabled admin 拒绝；旧 actor 降权后拒绝；原因必填；自身保护；审计失败事务回滚；开发入口不重新启用停用身份；客服 Scope 裁剪；实际菜单渲染。PostgreSQL suite 已编写并包含真实持久化、会话撤销与真实事务回滚，但本轮没有运行其数据库断言。

## 验证限制与 Human Review

正式六角色目前是内置策略，权限管理通过角色分配改变管理员的有效权限。本阶段未引入任意自定义角色、任意授予编辑器或第二套权限表。

当前正式外部管理员身份提供方仍未接入；新页面创建的是管理员身份记录，登录仍沿用已有会话集成及本地开发入口，production mock 保持关闭。此结果不代表生产管理员登录已经上线。

当前不存在 rollback/archive 执行 API；它们的资源动作已纳入目录，没有新增这些业务流程或宣称运行审计通过。已有可执行高风险路径保留/补充审计；以后新增这些操作必须沿用统一授权与 AuditLog。

PostgreSQL migration 与真实数据库断言未验证；本地浏览器页面和 Human Visual Review 未执行，SSR 菜单验证不等于人工视觉验收。请在 Human Review 中结合代码、候选 SQL 与变更 manifest 审阅这些边界。

```text
ANSWER_MYSTERY_RESULT=GATE14A_PHASE2_RBAC_FOUNDATION_COMPLETE
CURRENT_ANALYSIS=GATE14A_PHASE2_RBAC_CURRENT_ANALYSIS.md
RBAC_MODEL=UNIFIED_RESOURCE_ACTION_SCOPE_BUILT_IN_SIX_ROLES
ADMIN_MANAGEMENT=IMPLEMENTED_WITH_REASON_AND_TRANSACTIONAL_AUDIT
MENU_PERMISSION=IMPLEMENTED_AND_RENDER_TESTED
API_PERMISSION=UNIFIED_WITH_SERVER_AND_TRANSACTION_RECHECKS
AUDIT_LOG=EXTENDED_EXISTING_LOG_WITH_SANITIZATION
DATABASE_CHANGE=LOCAL_CANDIDATE_0017_ONLY_NOT_APPLIED
TEST_LINT=PASS
TEST_TYPECHECK=PASS
TEST_UNIT=PASS_597_SKIPPED_3
TEST_INTEGRATION=HTTP_PASS_26_POSTGRES_SKIPPED_3
CODE_CHANGED=YES
PRODUCTION_CONNECTED=NO
PRODUCTION_CHANGED=NO
GIT_ADD=NO
GIT_COMMIT=NO
GIT_PUSH=NO
HUMAN_REVIEW=PENDING
STOP
```

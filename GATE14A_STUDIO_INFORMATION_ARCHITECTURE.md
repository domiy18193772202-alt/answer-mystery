# Gate14A Phase 1 — Studio Information Architecture

日期：2026-10-01（Asia/Shanghai）。这是基于当前 Gate14A worktree 的只读架构审计与导航设计文档。本轮仅新增本文件，不改导航代码、业务逻辑、权限逻辑、六世界内容、数据库或生产，不提交。

## 1. 审计对象和证据范围

```text
WORKTREE=D:/Projects2/answer-mystery-worktrees/gate14a-studio-operations-foundation
BRANCH=codex/v1-gate14a-studio-operations-foundation
HEAD=d5fca1b5ac4ca9e0302207c1c9b425585bf8c61e
BASELINE=GATE14A_PREIMPLEMENTATION_ACCEPTED_SOURCE_BASELINE
INHERITED_GATE13_FILE_COUNT=119
INITIAL_STATUS_RECORD_COUNT=104
INITIAL_EXPANDED_DIRTY_FILE_COUNT=119
INITIAL_STAGED_PATH_COUNT=0
```

HEAD 来自 Gate12，工作树继承了上一阶段逐文件验证的 Gate13 source delta。104 是本工作树折叠目录后的 Git 状态记录数，119 是展开文件数；不能与 Gate13 的147条状态混用。本轮结论来自真实文件读取、路由分发、调用点和授权链路检查，没有连接数据库、执行HTTP请求或运行浏览器。因此“源码确认”不升级为运行时权限测试通过。

审计覆盖：Studio 的2个页面入口、客户端路由分发器、全部组件入口与链接、9个API路径/11个HTTP处理方法、30个Studio command、3个operations command，以及其权限服务、用户目录服务、public publication读取仓库链路。未读取真实env、token、cookie、凭据；未启动Studio runtime。

路径引用除明确绝对路径外均相对于上述worktree。主要证据：

| ID | 文件/位置 | 支持的事实 |
|---|---|---|
| E01 | `apps/studio/app/page.tsx:1`；`apps/studio/app/[...studioPath]/page.tsx:1` | 根页与catch-all统一加载StudioApplication，没有独立服务器页面鉴权 |
| E02 | `apps/studio/app/_components/studio-application.tsx:38`、`:97` | 客户端先依赖authenticated，随后按pathname分发；30类当前路由 |
| E03 | `apps/studio/app/_components/studio-shell.tsx:8`、`:50` | 7个一级导航无角色/permission过滤 |
| E04 | `apps/studio/app/_components/studio-live-context.tsx:83` | 全部页面先GET state，登录POST session，编辑POST commands |
| E05 | `apps/studio/app/api/studio/state/route.ts:14` | VIEW_CONTENT返回统一draft snapshot；审计另查VIEW_AUDIT；运营指标另查role白名单 |
| E06 | `apps/studio/app/api/studio/commands/route.ts:21` | origin、session、strict schema、VIEW/EDIT/PUBLISH_CONTENT分派 |
| E07 | `packages/application/src/studio-auth-service.ts:10`、`:48`、`:90` | 六角色权限表、development Owner入口、session认证 |
| E08 | `apps/studio/app/_components/studio-product-views.tsx:19`、`:235`、`:615` | 七步工作流、同草稿的细节链接、SystemHub高级入口 |
| E09 | `apps/studio/app/_components/studio-operations-view.tsx:102` | 前端canWrite按role隐藏写按钮，共用operations快照 |
| E10 | `packages/application/src/growth-operations-service.ts:13`、`:30`、`:81`、`:153` | 后端重新查active admin和role，snapshot/execute/refund方法 |
| E11 | `packages/application/src/studio-user-directory-service.ts:102`、`:187`、`:195`、`:282` | list/detail事务内授权、详情返回字段 |
| E12 | `packages/schemas/src/studio-authoring.ts:113`；`packages/schemas/src/growth.ts:101` | 30个内容command和3个运营command；确认/原因字段 |
| E13 | `apps/studio/app/_components/test-editor-live.tsx:609`、`:823`、`:988` | 原有测试编辑器和商业展示配置，不检查模块权限 |
| E14 | `apps/studio/app/api/published/tests/[slug]/route.ts:7`；`packages/database/src/postgres/studio-repositories.ts:863` | 无管理员鉴权的公开发布读取；显式version过滤published |
| E15 | `apps/studio/app/_components/studio-engine-system-views.tsx:380`、`:620`、`:684` | 发布检查、记录、审计是不同工作视图，已有UI入口 |

## 2. 正式运营信息架构

以下是本轮正式导航设计，尚未写入应用代码。PLACEHOLDER须显示`NOT_IMPLEMENTED_YET`；不能以既有本地测试能量、旧MEMBERSHIP entitlement或旧商品配置冒充正式免费会员、M1–M4、返利提现或共创。

```text
总览

内容
├ 世界
├ 测试
├ 题库
├ 角色库
└ 素材库

用户
├ 用户
└ 会员（占位 / NOT_IMPLEMENTED_YET）

商业
├ 商品
└ 订单

增长
├ 会员成长（占位 / NOT_IMPLEMENTED_YET）
├ 返利（占位 / NOT_IMPLEMENTED_YET）
├ 提现（占位 / NOT_IMPLEMENTED_YET）
└ 共创审核（占位 / NOT_IMPLEMENTED_YET）

系统
├ 管理员
├ 角色权限
├ 发布记录
├ 操作日志
└ 设置
```

导航归属和最小路由选择：

| TARGET_MODULE | 建议入口 | 当前能力/边界 |
|---|---|---|
| 总览 | `/` | 保留Overview；经营报表作为总览工具视图，保留`/data`，不新增业务 |
| 内容/世界 | `/worlds` | 已有列表/创建；完整编辑尚无页面调用链，不能标已完成 |
| 内容/测试 | `/tests`、`/content`、`/content/:testSlug/:step` | 现有列表、工作流和高级编辑共用同一草稿，不重建编辑服务 |
| 内容/题库 | `/questions` | 现有搜索列表和指向具体测试题目的编辑链接 |
| 内容/角色库 | `/characters` | 现有角色/向量/结果文案，矩阵作为附属工具 |
| 内容/素材库 | `/assets` | 现有来源登记和新版本追加；不改冻结素材 |
| 用户/用户 | `/users`、`/users/:ownerKind/:ownerId` | 现有目录和生命周期详情；阶段汇总`/profiles`是附属工具 |
| 用户/会员 | 建议`/members` | 当前无对应正式页面；占位，不复用旧MEMBERSHIP作为正式会员 |
| 商业/商品 | 现有`/commerce`的商品、offer区块 | 真实存在，但与订单合页；后续可小范围拆视图，复用既有API |
| 商业/订单 | 现有`/commerce`的订单摘要 | 只读摘要，当前无独立订单路由/详情或退款UI |
| 增长/会员成长 | 建议`/growth/membership` | 占位，未实现正式等级/成长值业务 |
| 增长/返利 | 建议`/growth/rewards` | 占位，既有不可提现测试能量不等于真实返利 |
| 增长/提现 | 建议`/growth/withdrawals` | 占位，无提现处理接口 |
| 增长/共创审核 | 建议`/growth/creator-review` | 占位，不实现投稿或审核业务 |
| 系统/管理员 | 建议`/system/admins` | 当前无管理页/API；后续Gate14A目标，本Phase仅标未实现 |
| 系统/角色权限 | 建议`/system/roles` | 当前是代码角色表，无角色管理页/API |
| 系统/发布记录 | `/publications` | 保留记录页；`/validation`是发布准备/执行附属视图，不等于记录页 |
| 系统/操作日志 | `/audit` | 保留审计页和分页API，需清楚区分无权和无记录 |
| 系统/设置 | `/system`工具索引；建议后续`/system/settings` | 索引已存在，实际根安全设置编辑器未实现 |

MOVE只调整菜单归属/发现路径，不要求重命名URL。这样保留旧深链并避免`/content/:testSlug`与新`/content/worlds`等保留字路径发生混淆。现有`/commercial`归属于内容/测试的结果展示配置；它与`/commerce`商品/订单运营是不同业务，不合并数据模型。

维度、矩阵、模拟、体验预览和内容包导入作为内容管理附属工具。旧`/system/content-data`实际遍历统一dashboard，含内容计数及受权限约束的运营指标，应归总览附属统计视图。无需为了一级导航整齐而丢弃已正确实现的能力，也不新增现实专题/共创/会员商业功能。

## 3. 当前页面 → 新导航映射

状态含义：KEEP=保留当前模块与实现；MOVE=重归属/补可发现入口，保留实现；REFACTOR=后续需要有限的视图/权限整理；PLACEHOLDER=没有对应正式能力。本表是计划，不表示本轮已执行MOVE/REFACTOR。

CURRENT_PERMISSION写真实后端授权。共同页面bootstrap要求`VIEW_CONTENT`；单独数据/写权限在表内补充。没有模块页面guard的事实单独见第6节，不把API的权限误写成页面自身已检查。

| CURRENT_ROUTE | CURRENT_COMPONENT | CURRENT_API | CURRENT_PERMISSION | TARGET_MODULE | STATUS |
|---|---|---|---|---|---|
| `/` | OverviewView | GET state；POST commands:importThreeKingdoms | VIEW_CONTENT；导入EDIT_CONTENT；运营/用户指标另查权限 | 总览 | KEEP |
| `/content` | ContentCenterView | GET state | VIEW_CONTENT | 内容/测试：生产工作台 | KEEP |
| `/content/:testSlug`；`/content/:testSlug/:step` | ContentWorkflowView | GET state；preview步骤GET preview | VIEW_CONTENT；通过链接进入编辑/发布后另检查权限 | 内容/测试：七步工作流 | KEEP |
| `/users` | UserDirectoryView | GET state；GET users | VIEW_CONTENT + VIEW_USERS | 用户/用户 | KEEP |
| `/users/:ownerKind/:ownerId` | UserDetailView | GET state；GET users/:ownerKind/:ownerId | VIEW_CONTENT + VIEW_USER_LIFECYCLE | 用户/用户：生命周期详情 | REFACTOR |
| `/system` | SystemHubView | GET state | VIEW_CONTENT；无模块导航过滤 | 系统：工具索引 | REFACTOR |
| `/system/content-data` | DataView | GET state.dashboard | VIEW_CONTENT；运营/用户指标按state中的附加检查 | 总览：旧dashboard明细视图 | MOVE |
| `/system/content-import` | ContentPackView | GET state；POST commands:validate/dryRun/import/exportContentPack | VIEW_CONTENT；导入EDIT_CONTENT | 内容/测试：内容包工具 | MOVE |
| `/portfolio` | PortfolioView | GET state；POST commands:validateTest/simulate | VIEW_CONTENT | 内容/测试：跨世界质量检查 | MOVE |
| `/content-packs` | ContentPackView | 同/system/content-import | VIEW_CONTENT；导入EDIT_CONTENT | 内容/测试：内容包工具，旧入口保留 | REFACTOR |
| `/worlds` | WorldsView | GET state；POST commands:createWorld | VIEW_CONTENT；创建EDIT_CONTENT | 内容/世界 | MOVE |
| `/tests` | TestsView | GET state；POST commands:createTest | VIEW_CONTENT；创建EDIT_CONTENT | 内容/测试：列表/创建 | MOVE |
| `/tests/:testSlug` | TestEditorView | GET state；POST commands:测试/题目/选项/权重/结果/展示配置 | VIEW_CONTENT；写EDIT_CONTENT | 内容/测试：高级编辑器 | KEEP |
| `/questions` | QuestionsView | GET state；编辑深链到/tests/:testSlug?question=:questionId | VIEW_CONTENT；编辑器写EDIT_CONTENT | 内容/题库 | MOVE |
| `/characters` | CharactersView | GET state；POST commands:create/updateCharacter、replaceCharacterVectors、upsertResultTemplate | VIEW_CONTENT；写EDIT_CONTENT | 内容/角色库 | MOVE |
| `/characters/:characterId` | CharactersView(selectedId) | 同/characters | VIEW_CONTENT；写EDIT_CONTENT | 内容/角色库：详情 | KEEP |
| `/assets` | AssetsView | GET state；POST commands:createAsset | VIEW_CONTENT；写EDIT_CONTENT | 内容/素材库 | MOVE |
| `/dimensions` | DimensionsView | GET state；POST commands:createLocalDimension | VIEW_CONTENT；写EDIT_CONTENT | 内容/测试：人格维度工具 | MOVE |
| `/matrix` | CharacterMatrixView | GET state；只读矩阵及相似度；编辑链接/characters/:id | VIEW_CONTENT；进入角色编辑后才涉及EDIT_CONTENT | 内容/角色库：矩阵工具 | MOVE |
| `/simulator` | SimulatorView | GET state；POST commands:simulate | VIEW_CONTENT | 内容/测试：模型模拟工具 | MOVE |
| `/experience-preview` | WorldExperiencePreview | GET state；GET preview | VIEW_CONTENT | 内容/测试：体验预览工具 | MOVE |
| `/validation` | ValidationView | GET state；POST commands:validateTest/publishTest/offlineTest | VIEW_CONTENT；发布/下线PUBLISH_CONTENT | 系统/发布记录：发布准备与执行 | REFACTOR |
| `/commercial` | CommercialView | GET state；编辑链接/tests/:testSlug | VIEW_CONTENT；编辑器保存EDIT_CONTENT | 内容/测试：商业展示配置 | MOVE |
| `/data` | OperationsView(section=analytics) | GET state；GET operations | VIEW_CONTENT + role读白名单Owner/Admin/Finance/Analyst | 总览：经营与转化报表 | KEEP |
| `/publications` | PublicationsView | GET state.snapshot.publications | VIEW_CONTENT；读取未单独检查PUBLISH_CONTENT | 系统/发布记录 | KEEP |
| `/audit` | AuditView | GET state.audit；GET audit分页 | VIEW_CONTENT；审计数据VIEW_AUDIT | 系统/操作日志 | REFACTOR |
| `/growth` | OperationsView(section=growth) | GET operations；POST operations:saveRewardRule | VIEW_CONTENT + role读白名单；写Owner/Admin/Finance | 系统/设置：旧本地增长验证工具；正式增长模块占位 | REFACTOR |
| `/commerce` | OperationsView(section=commerce) | GET operations；POST operations:saveProduct/saveOffer | VIEW_CONTENT + role读白名单；写Owner/Admin/Finance | 商业/商品 + 商业/订单 | REFACTOR |
| `/analytics` | OperationsView(section=analytics) | 同/data | VIEW_CONTENT + role读白名单Owner/Admin/Finance/Analyst | 总览：经营报表，旧别名 | REFACTOR |
| `/profiles` | OperationsView(section=profiles) | GET operations | VIEW_CONTENT + role读白名单Owner/Admin/Finance/Analyst | 用户/用户：阶段档案汇总工具 | MOVE |

`/content/:testSlug/:step`的七步映射进一步明确如下；无额外独立API或独立草稿：

| STEP | 当前组件/行为 | 新导航归属 |
|---|---|---|
| basics | BasicsStage；链接TestEditorView | 内容/测试/基本资料 |
| questions | QuestionsStage；链接TestEditorView | 内容/测试/题目；跨测试入口为题库 |
| characters | CharactersStage；链接CharactersView | 内容/测试/角色绑定；跨测试入口为角色库 |
| mapping | MappingStage；链接matrix/simulator | 内容/测试/结果映射 |
| assets | AssetsStage；链接AssetsView | 内容/测试/素材引用 |
| preview | WorldExperiencePreview | 内容/测试/预览 |
| publish | PublishStage；链接ValidationView | 系统/发布记录的发布准备上下文 |

占位映射：CURRENT_ROUTE为NONE表示当前不存在正式页面，建议URL仅是设计，不能直接访问后宣称已实现。

| CURRENT_ROUTE | CURRENT_COMPONENT | CURRENT_API | CURRENT_PERMISSION | TARGET_MODULE | STATUS |
|---|---|---|---|---|---|
| NONE；建议/members | NONE | NONE | NONE；未来MEMBER权限 | 用户/会员（NOT_IMPLEMENTED_YET） | PLACEHOLDER |
| NONE；建议/growth/membership | NONE | NONE | NONE；未来GROWTH权限 | 增长/会员成长（NOT_IMPLEMENTED_YET） | PLACEHOLDER |
| NONE；建议/growth/rewards | NONE；旧能量页不等同此模块 | NONE；旧saveRewardRule不等同正式返利 | NONE；未来REWARD权限 | 增长/返利（NOT_IMPLEMENTED_YET） | PLACEHOLDER |
| NONE；建议/growth/withdrawals | NONE | NONE | NONE；未来WITHDRAWAL权限 | 增长/提现（NOT_IMPLEMENTED_YET） | PLACEHOLDER |
| NONE；建议/growth/creator-review | NONE | NONE | NONE；未来CREATOR_SUBMISSION权限 | 增长/共创审核（NOT_IMPLEMENTED_YET） | PLACEHOLDER |
| NONE；建议/system/admins | NONE | NONE；development session不是管理员管理API | NONE；未来ADMIN权限 | 系统/管理员（本阶段未实现） | PLACEHOLDER |
| NONE；建议/system/roles | NONE | NONE；当前静态角色表不是角色管理API | NONE；未来ROLE权限 | 系统/角色权限（本阶段未实现） | PLACEHOLDER |
| NONE；建议/system/settings | NONE；SystemHub只是索引 | NONE；无根安全配置编辑接口 | NONE；未来SYSTEM_SETTING权限 | 系统/设置（实际设置表单未实现） | PLACEHOLDER |

## 4. API 与真实授权入口

所有`/api/studio/*`受保护数据链路都检查session或具有特殊development bootstrap边界。部分授权在服务层，不能因为route没有`auth.require`就判为无保护。

| API / METHOD | 入口与后端保护 | 当前页面调用 | 结论 |
|---|---|---|---|
| `/api/studio/session` GET | authenticate；检查token哈希/过期/撤销/active admin | StudioLiveProvider不用此GET，使用state确认登录；可API直查 | 已鉴权，无独立会话检查UI |
| `/api/studio/session` POST | exact origin + empty strict schema + createDevelopmentSession；production或mock关闭时拒绝 | 登录页“进入本地审阅工作台” | 有意允许未登录本地bootstrap，创建固定Owner；不是匿名正式管理员管理接口 |
| `/api/studio/state` GET | authenticate + VIEW_CONTENT；audit额外VIEW_AUDIT；用户计数VIEW_USERS；运营指标role白名单并由服务重查 | 所有页面共享bootstrap | 受保护，但draft数据是跨模块全量snapshot，缺资源Scope |
| `/api/studio/commands` POST | exact origin + authenticate + strict command schema + VIEW/EDIT/PUBLISH_CONTENT | 内容页、导入、模拟、编辑、发布 | 已后端检查；30个action共用3种粗粒度权限 |
| `/api/studio/preview` GET | authenticate + VIEW_CONTENT + strict query schema | WorldExperiencePreview | 已保护；无独立测试Scope |
| `/api/studio/audit` GET | authenticate + VIEW_AUDIT +分页query schema | AuditView.loadMore | 已保护，不能绕过只隐藏页面的做法 |
| `/api/studio/operations` GET | authenticate；GrowthOperationsService.snapshot事务内authorize：active admin、角色一致、读白名单 | growth/commerce/data/analytics/profiles | 已保护；一次返回商品、订单、奖励、分析和档案汇总，缺模块粒度 |
| `/api/studio/operations` POST | exact origin + authenticate + strict schema；execute事务内authorize写白名单；confirmed=true、reason、revision | OperationEditor | 已保护，前端canWrite不是唯一保护 |
| `/api/studio/users` GET | authenticate；StudioUserDirectoryService.list事务内VIEW_USERS + admin重查 | UserDirectoryView | 已保护；列表未按Analyst匿名化角色区分 |
| `/api/studio/users/:ownerKind/:ownerId` GET | authenticate；类型校验；detail事务内VIEW_USER_LIFECYCLE + admin重查 | UserDetailView | 已保护；详情字段仍需Support最小范围审核 |
| `/api/published/tests/:slug` GET | 没有管理员authenticate；PublishedContentService → findPublishedBySlug；显式version只选published，无version走current pointer | Studio页面组件无直接fetch；公开内容/版本读取边界 | 有意公开读接口，需公开payload最小化审查；不是私有管理写接口 |

commands真实分派（E06、E12）：

- PUBLISH_CONTENT：`publishTest`、`offlineTest`。
- VIEW_CONTENT：`simulate`、`validateTest`、`validateContentPack`、`dryRunContentPack`、`exportContentPack`。
- EDIT_CONTENT：其余23项，包括create/update/duplicate/delete内容、权重/角色/结果/素材、`importThreeKingdoms`、`importContentPack`、`upsertCommercialConfig`。

Operations写action只有`saveProduct`、`saveOffer`、`saveRewardRule`；`refundLocalOrder`没有纳入HTTP schema。本轮不创建退款、返利、提现或共创接口。

## 5. 重复能力与导航重复

| 编号 | 实际重叠 | 判断 | 最小整理方向（后续，未执行） |
|---|---|---|---|
| D01 | `/system/content-import`和`/content-packs`都渲染ContentPackView | 真正同组件/同API的入口别名，无第二套导入服务 | 菜单只推荐一个入口，旧深链保留 |
| D02 | `/data`和`/analytics`都渲染OperationsView analytics | 同报表视图和同API | `/data`作推荐入口，旧analytics别名兼容 |
| D03 | `/content/:slug/:step`与`/tests/:slug` | 生产工作流与细节编辑共用snapshot，主要是引导+编辑视图，不是重复业务数据 | 保留两种深度；明确工作流进入高级编辑的按钮 |
| D04 | `/content`、`/tests`、`/portfolio` | 内容卡片、列表创建、跨世界检查的集合有重叠，但目的不同 | 同归内容/测试，列表创建与质检入口明确；不合并应用服务 |
| D05 | `/commercial`与`/commerce` | 名称易混淆，业务并不重复：前者测试结果展示，后者商品/offer/订单 | 区分“结果展示配置”与“商品订单”，不把displayPrice当支付价格 |
| D06 | 总览指标、`/data`、`/profiles`、`/system/content-data` | DataView直接遍历总览共用dashboard，确有摘要/原始值展示重复；经营事件和阶段聚合另外来自operations | 总览归拢dashboard明细；保留经营事件与阶段聚合语义，不重算指标 |
| D07 | `/validation`、`/publications`、`/audit` | 分别执行发布、查看版本、追溯操作；不是重复记录系统 | 同属系统治理，保留不同视图 |

没有因路由别名或代码未在一级菜单出现就认定DEAD_CODE；本Phase不删除任何历史页面。

## 6. 权限与管理员入口发现

### F01：已登录页面缺模块权限门槛（源码确认）

E01/E02/E03：RootPage与catch-all直接返回客户端StudioApplication；ApplicationState只检查authenticated；RouteView和Shell导航没有对VIEW_AUDIT、PUBLISH_CONTENT、VIEW_USERS等模块权限进行检查。所查Studio文件中未发现middleware/proxy/server layout级模块授权。

因此Analyst/Finance/Support可进入编辑器或发布面板的组件外壳，Editor也可打开用户/运营/审计路由。部分页面随后请求API会被拒绝；不能据此说页面已有明确“无权限”门槛，也不能据此说数据/写接口都可绕过。AuditView可能显示空记录，因为state对无VIEW_AUDIT者返回空数组，界面未区分“没权限”和“没有记录”。

影响页面集合：全部RouteView路由的模块导航，特别是`/tests/:slug`、`/characters`、`/validation`、`/audit`、`/users`、`/users/:kind/:id`与`/growth`/`/commerce`。后续最小方向是集中页面/菜单permission判断并显示拒绝状态，API继续强制检查；本轮不改。

### F02：前端隐藏、后端未保护接口的核对（未发现当前私有写API实例）

E09的canWrite隐藏operations写按钮；E10在snapshot/execute事务内重新验证DB管理员active状态和role一致性、读写白名单。直接绕过按钮调用operations POST仍会经历后端授权。其他内容写UI目前通常没有按permission隐藏，commands仍按EDIT/PUBLISH_CONTENT拒绝无权限角色。

结论：在当前9个API路径、11个HTTP处理方法的源码链路中，**没有找到“只前端隐藏而私有写接口完全没有后端保护”的已确认实例**。这不是运行时渗透测试通过。存在的是F01页面门槛不足及F03/F04权限粒度问题。不能把公开published GET和有意的development登录bootstrap误报为普通私有接口漏鉴权。

### F03：Permission与role两套授权口径、Scope缺失（源码确认）

内容API用VIEW/EDIT/PUBLISH_CONTENT；运营API及state指标用Owner/Admin/Finance/Analyst角色白名单；用户服务又用VIEW_USERS/VIEW_USER_LIFECYCLE。没有统一Resource/Action/Scope。在当前actor权限表中，Owner与Admin的六项权限相同，Finance/Analyst/Support都有VIEW_CONTENT；因此这些角色可读取全量草稿模型、题库、publication信息，而不仅是页面显示的当前模块。

这是粗粒度授权的产品边界缺口，不是匿名访问。后续应复用现有身份与服务，统一权限映射，并按资源范围过滤数据；本Phase不实施RBAC。

### F04：用户详情与经营快照缺字段/模块最小化（源码确认，必要性待Human确定）

E07/E11：Support具有VIEW_USER_LIFECYCLE，详情返回profile摘要、订单标题/金额/状态、reward金额/原因、entitlement及生命周期；返回过程中未按Support角色或客服工单Scope再裁剪。现有privacy字段确实声明不暴露原始答案/凭据/session secret，不能误写成泄露完整人格向量或登录secret。

Analyst列表通过VIEW_USERS读取可识别的用户目录，未见按角色匿名化分支。GET operations对读白名单统一返回商品、订单、rewardRules、analytics、profiles，前端section只决定展示，没有后端按section拆数据。

后续需确认哪些字段属于必要支持/财务/分析范围，再细化字段与Scope。当前不能把页面不显示等同后端没有返回。

### F05：显示价格配置与商品资金权限边界（源码确认）

E12/E13：`upsertCommercialConfig`走EDIT_CONTENT，Editor可改displayPrice、deepReportEnabled、paywall文案；真正saveProduct/saveOffer走operations写白名单，Editor被排除。

两者不是同一个价格系统。当前没有证据证明Editor可据此创建真实订单、退款或改支付价格。后续需要明确展示配置归内容、真实商品价格归商业，并避免文案/导航误导；无需本Phase重写商业逻辑。

### F06：隐藏/不易发现的管理员工具入口（源码确认）

- `/tests`已有TestsView列表/创建页，但本轮遍历组件链接未发现静态入站入口；`/tests/:slug`深链有入口，不等于列表页可发现。新导航必须把测试列表显式纳入内容/测试。
- `/portfolio`已有PortfolioView和validate/simulate调用，但未发现组件内入站链接；是可直接访问的孤立高级检查入口，不是无代码能力。
- `/analytics`同样无静态入站链接，但它是可访问的`/data`别名，应避免重复菜单。
- 世界、题库、角色、素材、维度、矩阵、模拟、发布、日志目前多经`/system`高级工具发现；这些链接无角色过滤，并不意味着它们是隐藏超管后门。
- 正式“管理员管理”“角色权限管理”页面/API目前不存在。Shell显示角色名称只是标签，不是管理入口。
- `/api/studio/session` POST调用createDevelopmentSession，创建固定`studio-development-owner`；登录按钮是可见的，不是秘密入口。它受production/mock guard，但默认开发mock启用，config没有把DATABASE_URL强制限定为loopback；因此页面“仅本地”的文案不是网络/数据库隔离证明。本轮没有启动该入口。

### F07：公开publication读取边界（源码确认，公开契约需复核）

E14返回完整publication/testVersion/modelVersion/resultTemplateVersion，publication类型含publishedBy、notes、idempotencyKey、requestFingerprint；model snapshot包含评分权重与角色向量。route没有管理员认证是当前有意的公开读设计，而不是未登录修改入口。repository的显式version分支有status=published过滤，无version读取current pointer。

公开输出是否应包含这些治理字段/模型细节需要后续复核。当前不能认定内部版本可被匿名读出，也不能把“没有session检查”直接写成违规。这里记录**公开payload最小化审查项**；不改API，不改冻结snapshot。

### F08：内容服务方法自身依赖HTTP入口鉴权（源码确认）

StudioAuthoringService.execute、StudioPublicationService.publish/offline、ContentPackService.import接受actor，主要用于记录操作人，方法体未再次调用auth.require。当前commands HTTP入口先鉴权再分派，所以不是已确认的公开HTTP绕过。但未来新增API/任务入口若直调这些方法，必须保留授权前置条件；不能拿“传了actor”当权限检查。本轮只记录边界。

## 7. 后端存在但无页面入口的能力

通过30个schema action与全部Studio组件的调用点交叉核对，以下3个action未找到UI调用；这些均仍由commands API的EDIT_CONTENT保护。此结论限定于当前Studio组件范围，不证明整个仓库/外部工具不存在调用。

| 当前能力 | 后端证据 | 当前UI证据 | TARGET_MODULE | 后续最小方向 |
|---|---|---|---|---|
| updateWorld | schema及StudioAuthoringService.execute case | WorldsView只有createWorld；卡片无编辑动作 | 内容/世界 | 复用后端command补编辑入口，不能平行造world service |
| duplicateTest | schema及StudioAuthoringService.execute case；integration已有调用 | TestsView/TestEditorView没有该action调用 | 内容/测试 | 补克隆草稿入口，明确与publication新版本区别 |
| deleteOption | schema及StudioAuthoringService.execute case | Option编辑/创建有入口，未见删除action调用 | 内容/测试/选项 | 先确认运营需要，再补受控删除入口与原因 |
| refundLocalOrder | GrowthOperationsService方法，有authorize/confirmed/reason/mock provider检查；integration有调用 | operations schema仅3个save action，route未暴露退款；订单表无操作列 | 商业/订单 | 记录为服务层能力；当前没有退款API/UI，Phase1不创建 |
| session状态GET | session route已有authenticate | StudioLiveProvider通过state确认登录，没有该GET调用 | 系统/管理员：会话状态附属能力 | 无需为了消除无页面API而重复实现登录 |

createCharacter、duplicateQuestion、preview、audit分页、内容包validate/dryRun/import/export均已发现真实UI调用，不列为后端孤立能力。管理员停用/降权、角色编辑、publication rollback、提现、共创审核则未发现正式HTTP/页面链路，不能说“已有后端只是缺按钮”。

## 8. 后续最小导航基础建议与本轮停止点

1. 在现有Shell定义完整模块分组，优先保留现有URL与组件；新增菜单本身不产生新业务API。
2. `/tests`、`/portfolio`补可发现入口；内容/角色/素材从高级工具前移；真正技术工具保留附属入口。
3. `/commercial`显示为“结果展示配置”，`/commerce`明确商品/订单，避免近似名称造成错误操作。
4. 会员/会员成长/返利/提现/共创保持NOT_IMPLEMENTED_YET；旧本地能量工具单独保留历史验证标签，不能冒充正式增长。
5. 后续RBAC集中检查页面/菜单/服务端接口，保留当前正确session/origin/schema/事务保护，补权限粒度和明确拒绝状态，不做大规模路由/服务重构。

以上是下一阶段候选方向，不是本轮执行授权。本Phase只完成审计和文档；没有修改六世界、会员商业逻辑、共创或任何业务代码。

## 9. 验证与最终回执

本轮保存了变更前1990个Git可见文件的hash/size、HEAD、branch、index和展开status；完成后检查这些文件仍逐字节一致，仅允许本信息架构文档新增。验证证据保存在：

`C:/Users/未卜/Documents/ChatGPT/答案秘境/GATE14A_PHASE1_ARCHITECTURE_AUDIT_20261001/`

文档检查覆盖规定信息架构、30类路由映射、七步工作流、8项占位、9路径/11HTTP方法、30+3 commands、重复能力、管理员入口、页面门槛、接口保护和后端孤立能力。没有代码改动，不运行会启动应用/数据库的测试；未执行lint/typecheck/unit/integration/browser，未将静态审计写成运行验收。

```text
ANSWER_MYSTERY_RESULT=GATE14A_PHASE1_ARCHITECTURE_AUDIT_COMPLETE
GATE14A_PHASE1_ARCHITECTURE_AUDIT_COMPLETE
STUDIO_ARCHITECTURE_DOCUMENTED=YES
CODE_CHANGED=NO
DOCUMENT_ADDED=GATE14A_STUDIO_INFORMATION_ARCHITECTURE.md
BUSINESS_LOGIC_CHANGED=NO
SIX_WORLD_CONTENT_CHANGED=NO
PRODUCTION_CONNECTED=NO
PRODUCTION_CHANGED=NO
GIT_ADD=NO
GIT_COMMIT=NO
GIT_PUSH=NO
STOP
```

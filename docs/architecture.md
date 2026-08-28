# 答案秘境 V1 架构基线

## 文档状态

- 当前 Gate：Gate 0 — Project Bootstrap
- 架构形态：TypeScript 模块化单体
- 客户端范围：中国大陆 V1，中文优先，保留未来 i18n 边界
- 当前运行方式：本地开发；未部署；未连接真实支付、真实用户数据或外部收费服务
- 本文只定义边界和依赖方向，不代表后续 Gate 已实现

## 目标与约束

工程围绕唯一核心循环演进：进入世界、完成测试、获得结果、云端存档、更新人格档案、生成统计与阶段画像、推荐下一世界。

V1 的实现约束如下：

1. 游客必须能先完成测试并获得完整基础结果，再选择是否注册认领记录。
2. 人格结果由确定性、可解释、可测试的算法产生；AI 不参与最终角色判定。
3. 测试、题目、角色、权重、价格与发布版本最终由 Studio 配置，客户端不写死内容。
4. 历史测试记录和结果快照只追加，不由新版本反向改写。
5. 支付、认证、对象存储、分析和云厂商能力都通过 adapter 边界接入。
6. 本地和验收环境默认使用 Mock 支付；没有合法主体和商户资料时不连接真实支付。
7. 每个 Gate 独立验收，未经人工接受不跨 Gate。

## 仓库拓扑

```text
answer-mystery/
├ apps/
│  ├ client/                  # 面向普通用户的 Next.js 客户端
│  └ studio/                  # 答案秘境 Studio
├ packages/
│  ├ ui/                      # 共享无业务组件与 Design System 实现
│  ├ domain/                  # 领域类型、用例接口和业务不变量
│  ├ schemas/                 # 输入、输出和配置 schema
│  ├ database/                # PostgreSQL schema、迁移和 repository 实现
│  ├ personality-engine/      # 独立纯函数人格引擎
│  ├ analytics/               # 事件名称、事件载荷和分析 adapter
│  ├ auth/                    # 游客身份、注册认领和认证 adapter
│  ├ payments/                # 订单状态与支付 provider adapter
│  ├ referrals/               # 分享、积分、推广归因和风控边界
│  └ config/                  # 工具链和跨应用静态配置
├ docs/
├ scripts/
├ tests/
├ .env.example
└ README.md
```

Gate 0 只注册这些 workspace 边界。各 package 的业务 API、数据库 schema 和 provider 实现留到对应 Gate，不用空壳代码假装完成。

## 应用职责

### `apps/client`

负责移动优先的探索、答题、结果、分享、图鉴、人格档案、会员和订单体验。页面消费发布后的测试版本和结果快照，不直接实现人格计分、数据库访问或支付厂商 SDK。

### `apps/studio`

负责内容生产、人格模型、商业经营、增长、分析、运营和系统治理。Studio 通过受权限保护的服务边界修改草稿和发布版本，关键操作写入审计日志。

两个应用在本地分别使用端口 `3000` 与 `3001`。Gate 0 页面仅用于证明运行入口，不属于正式视觉或产品原型。

## Package 边界与依赖方向

依赖只能朝稳定核心收敛：

```text
apps/client ─┐
             ├─> domain / schemas / ui / application adapters
apps/studio ─┘

database / auth / payments / analytics / referrals
             └─> domain / schemas

personality-engine
             └─> domain / schemas only
```

核心规则：

- `personality-engine` 必须保持纯函数、确定性和无网络依赖。
- `domain` 不依赖 Next.js、React、ORM 或任何云厂商 SDK。
- `schemas` 定义可版本化的边界数据，不承载数据库查询或 UI 行为。
- `database` 实现 repository，不把 ORM 对象泄漏到页面。
- `payments` 暴露统一 provider 合约；默认实现为 `MockPaymentProvider`，微信和支付宝只在得到合法配置与明确授权后接入。
- `ui` 承载统一 UI Core；世界差异通过主题 token 和素材 skin 实现，不复制核心交互组件。
- 应用不得跨越 package 边界直接调用云厂商 SDK。

## 数据与版本策略

后续数据层以 PostgreSQL 为目标，并在实现 Gate 选择 Drizzle 或 Prisma 之一。选择前不安装闲置 ORM。

数据按职责拆分为：

- 身份：`User`、`AnonymousIdentity`、`AuthIdentity`
- 内容：`World`、`Test`、`TestVersion`、`Question`、`Option`、`Character`
- 引擎：`Dimension`、`OptionWeight`、`CharacterVector`
- 测试历史：`TestAttempt`、`Answer`、`ResultSnapshot`、`PersonalitySignal`
- 长期画像：`PersonalityProfile`、`StageSnapshot`、`CollectionItem`、`Achievement`
- 商业：`Product`、`Price`、`Order`、`OrderItem`、`PaymentTransaction`、`Membership`
- 增长：`ReferralCode`、`ReferralAttribution`、`PointLedger`、`Affiliate`、`CommissionLedger`、`RiskFlag`
- 平台：`Experiment`、`AnalyticsEvent`、`AdminUser`、`AdminRole`、`AuditLog`、`Asset`

不得用一个 giant JSON collection 代替这些职责。可以在明确实体中使用受 schema 约束的 JSON 字段保存向量或不可变快照，但身份、版本、归因、订单和审计关系必须可查询、可约束。

每次正式发布生成 `testVersion`、`modelVersion` 和 `resultTemplateVersion`。测试尝试引用当时版本并保存前后人格快照；复测新增记录，不覆盖旧记录。

## 人格引擎边界

Gate 2 才实现人格引擎。届时其公开输入至少包含答案、题目版本、选项人格权重、角色向量、维度权重和算法版本；输出包含原始分、标准化分、局部维度、排序匹配及解释所需的确定性证据。

长期人格聚合与单次角色匹配分开：

- 单次匹配可以使用测试局部维度。
- 长期档案只接受明确映射到全局八维的 `PersonalitySignal`。
- 主线、支线、时间衰减、重复测试折扣、覆盖度和跨世界一致性由阶段引擎处理。
- 同一答案与同一版本必须得到相同结果；固定随机种子只用于 Studio 模拟样本，不进入最终判定。

## 身份与认领边界

游客首次访问时建立匿名临时身份。测试记录先绑定 `anonymousId`；注册完成后通过单个事务将可认领记录关联到 `userId`，同时保留原匿名来源和审计证据。认领过程必须幂等，不能复制历史或覆盖已存在记录。

该流程在 Gate 3 实现。Gate 0 不连接认证服务，也不采集真实用户信息。

## Provider 边界

所有外部能力都通过内部合约接入：

| 能力           | 本地默认                 | 未来实现条件                     |
| -------------- | ------------------------ | -------------------------------- |
| Auth           | Mock / 本地开发身份      | 明确选型与隐私审查               |
| Payment        | `MockPaymentProvider`    | 合法主体、商户资料与用户明确授权 |
| Object Storage | 本地 adapter             | 明确云资源与授权                 |
| Analytics      | Console / 测试 sink      | 隐私和数据保留策略确认           |
| Database       | 本地 PostgreSQL 配置示例 | 数据 Gate 选型与迁移方案确认     |

Provider 配置只从环境变量读取。真实密钥不得写入仓库、聊天记录、测试 fixture 或客户端公开变量。

## i18n 边界

V1 页面使用中文，但核心算法只消费稳定 ID、数值和版本化 schema。可见文案、世界内容、角色说明和报告模板属于内容层，不能嵌入人格计算函数。Locale 随测试记录保存，以便未来按版本重放和扩展语言。

当前不实现英文客户端、海外用户库或海外支付。

## 安全与隐私基线

- 默认不索取真实姓名、身份证、性别、生日、城市或精确位置。
- 账户删除、数据删除、数据导出和审计能力在相应 Gate 进入验收。
- 管理端授权采用最小权限，至少预留 Owner、Admin、Editor、Analyst、Finance、Support。
- 状态变更接口需要输入校验、CSRF/XSS/注入防护、速率限制和 AuditLog。
- 趣味测试结果不得表述为医学或心理诊断。
- 本地示例配置仅含占位值，`.env*` 已由 Git 忽略，`.env.example` 除外。

## 质量门禁

Gate 0 的统一基础检查是：

```text
pnpm check:foundation
pnpm lint
pnpm typecheck
pnpm test
pnpm format:check
pnpm build
```

后续 Gate 在此基础上增加：

- 人格引擎：确定性、边界值、权重、版本兼容和性质测试。
- 客户端：游客流程、中断恢复、认领幂等和关键转化事件测试。
- Studio：权限、发布版本、模型模拟器和审计测试。
- 商业增长：订单状态机、回调幂等、退款冲正、积分与佣金归因测试。
- UI：Playwright 关键路径、窄屏、键盘操作、可访问性和 `prefers-reduced-motion`。

## Gate 边界

本节最初记录 Gate 0 的路线图；当前仓库已经完成后续 Client、人格引擎、Gate 3C 本地 PostgreSQL 身份/历史链路，以及本文件下方的 Gate 4 Studio 内容与发布架构。真实微信/短信认证、真实支付、云资源与生产部署仍未连接；增长、订单、退款、积分和佣金等后续商业事务也不属于 Gate 4。

后续视觉 Gate 仍须先产出并验证关键原型，再实施正式页面；技术运行证据与 `SELF_REVIEW` 不能替代人工视觉验收。

## Gate 4 Studio architecture addendum

Gate 4 implements the content and publication portion of the planned architecture with Drizzle, PostgreSQL, and `postgres-js` while preserving all Gate 3C identity and attempt tables.

- `packages/domain/src/studio-authoring` defines ORM-free Draft, immutable published-version, audit, role, permission, and repository contracts.
- `packages/schemas/src/studio-authoring.ts` owns strict bounded command schemas. Client-supplied role, publication version, and authority state are rejected.
- `packages/database/src/postgres/studio-repositories.ts` is the only Studio relational adapter. Draft data is normalized across World, Test, Question, Option, dimensions, test-level dimension weights, option weights, characters, vectors, templates, assets, commercial display, admin sessions, audit, and publication tables.
- `packages/application` owns authorization, canonical import, optimistic authoring, graph validation, seeded simulation, publication transactions, immutable published lookup, and engine conversion.
- Test revision is the publication graph revision: mutable World fields and shared Character/vector/template changes advance every affected Test inside the same PostgreSQL transaction.
- Test and Character world ownership is immutable through ordinary updates. PostgreSQL guards require test-character and local-vector relationships to match their Test, Character, World, and local-dimension ownership.
- Ordinary `EDIT_CONTENT` commands preserve Test lifecycle status. Only `PUBLISH_CONTENT` publication/offline commands can transition `internal`, `published`, or `offline` authority.
- Publication idempotency persists a semantic request fingerprint, and the immutable Test/Model/Result tuple must share one Test ID, version number, and source Draft revision.
- `apps/studio` imports application services only through server modules. Browser components call authenticated HTTP boundaries and never import Drizzle, SQL, or secrets.
- `apps/client/app/api/public/tests/[slug]` reads only immutable published tuples. Current pointer lookups are `no-store`; explicit `?version=N` lookups are durably immutable-cacheable. The existing Gate 3 runtime remains active until full content and scoring parity is proven.

The detailed authority relationship and migration rule are recorded in `docs/gate-4-content-authority.md`.

## Gate 5 multi-world runtime addendum

Gate 5 generalizes the runtime from the single Three Kingdoms test to arbitrary published worlds, without introducing any per-world scoring engine.

- The Personality Engine model is derived solely from the published `ModelVersion`; there is no second Studio scorer and no per-world scorer.
- `AttemptPublicationBinding` pins `TestVersion` + `ModelVersion` + `ResultTemplateVersion` at start. Completion authority is the attempt binding, never the current pointer. A V1 attempt stays V1 after V2 publishes; offline blocks new starts while existing pinned attempts finish and historical versions stay readable.
- The Client resolves worlds from the published catalog (`/api/public/catalog`, `no-store`) and runs any world through the generic runner. Legacy Gate 3C Three Kingdoms attempts keep the canonical seven-field ResultContentSnapshot contract.
- Content Packs are a deterministic transport format (validate / dry run / import / re-import / conflict / export) over the normalized Studio Draft graph; import never auto-publishes and no runtime/audit timestamp leaks into the hash.
- Six worlds are published: Three Kingdoms, Shanhai Jing, Journey to the West, Jianghu, Afterlight (末日), and Greek Myth — 72 questions / 288 options / 72 characters in total.
- Detailed records: `docs/gate-5-multi-world-runtime.md`, `docs/content-pack-format.md`, `docs/content-authoring-guidelines.md`, `docs/runtime-version-pinning.md`.

## Gate 6 growth and commerce candidate

Gate 6 adds derived Stage Profiles, safe public sharing, single-level direct referral, a noncash energy ledger, server-priced local orders, signed MockPayment, entitlements and first-party operations analytics. It preserves the existing engine, canonical results, publication/version binding and claim contracts. The six current worlds remain free.

The implementation contract and production boundaries are in [Gate 6 growth and commerce](gate-6-growth-commerce.md). Candidate evidence is in `review/gate-6-growth-commerce-mega/`; its receipt distinguishes automated verification, native keyboard evidence and human acceptance. No real payment, production deployment, commission or withdrawal is enabled.

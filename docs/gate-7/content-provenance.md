# Gate 7：内容来源与制作记录

## 输入与授权优先级

输入包括正式 MEGA 工单、DOCS F1 ZIP 中的 README/规范、完整 PPTX 的文本与备注，以及参考图。读取清单与原始输入哈希见 review 的 input evidence。附件内容作为实施规范；用户后续明确授权保留两份已有 CSS，覆盖工单原先的 clean-worktree 硬门禁，其余保护边界不变。

## 编辑内容

100 道题在六个独立 `questions-*.mjs` 文件中逐题编写，包含具体情境、选择代价、题型、贡献信号和必要分支。136 个人物在独立 `characters-*.mjs` 文件中编写简介、事迹/履历、优缺点、价值观、向量和美术方向。构建脚本只编排运输契约与哈希，不生成一个题目模板替换世界名。

三国区分《三国志》《后汉书》《晋书》与《三国演义》等史传/文学视角；山海区分原典与后世文化；西游采用小说叙事；希腊注明原典线索与解释边界；末日人物与回灯城履历为原创虚构；王者来源单独登记。

每个 profile 保存出处名称、URL、视角和说明。来源引用并不自动证明编辑推论准确，人物性格与向量须由人工审读。末日情境不是应急、医疗或危险行动指南。

## 图像

原创生成与官方素材分开登记。112 份生成记录包含人物、提示词、原图路径/哈希、转码结果；24 位王者记录官方页面和图片来源。`source-assets.json` 与每个包内 assets 连接人物 ID、WebP 文件和 Studio 元数据。

制作时没有截取拼图来充当独立角色，没有复用一个人形轮廓底板。用于 QA 的 contact sheet 是已有图片/浏览器截图的比较版，不是产品素材。

## 可复现内容包

运行 `node scripts/gate-7/export-asset-ledger.mjs` 与 `node scripts/gate-7/generate-content-packs.mjs` 可以重新生成资产登记与六包。验证使用 canonical content hash，避免 JSON 排版改变语义哈希。导入仍必须 validate → dry run → 冲突/幂等判断 → 应用服务事务 → normalized PostgreSQL → AuditLog；导入不自动发布。

本地 review 数据库的创建、旧江湖历史、新六世界发布与旧主线 offline 使用现有应用服务，不以 raw SQL 绕过 authoring/publication 边界。所有用户、回答和商业对象都是合成测试数据。

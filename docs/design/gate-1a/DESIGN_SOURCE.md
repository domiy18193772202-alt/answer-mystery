# 答案秘境 Gate 1A 设计源说明

状态：`READY_FOR_GATE_1A_VISUAL_REVIEW`

本目录仅包含 Gate 1A 品牌与视觉方向候选。它不是 Client 或 Studio 的正式页面实现，不包含任何业务算法、数据库、认证、支付、API 或生产部署内容。

## 正式输入

- 工程与 Gate 边界：`D:\Projects2\answer-mystery\README.md`
- 产品与视觉参考：`C:\Users\未卜\Desktop\小程序\答案秘境\答案秘境_国内版完整产品方案_V2_含商业运营.pptx`
- 未读取、参考或复用旧 `answer-book`、`答案的魔力`、`The Magic of Answers` 的代码、Logo、插画、视觉或动效。

## 可编辑设计源

- `answer-mystery-gate-1a.fig`：OpenPencil 原生 `.fig` 设计文档，已内嵌候选主视觉资产。
- `answer-mystery-gate-1a.pen`：OpenPencil 可读的可编辑交换源。
- `source/generate-gate-1a-design.mjs`：可复现上述设计结构、Variables、组件和画板的源生成器。

设计文档由已安装的 OpenPencil 0.13.2 原生引擎生成和验证。OpenPencil 桌面连接器在本轮不可用，因此没有启动或重试桌面应用；实际制作改用同一安装包的 headless CLI。静态导出时仅使用系统本地中文字体注册适配器解决 headless 字体访问，不修改项目依赖、用户 PATH 或全局环境。

## 原生结构

- 1 个页面，776 个节点。
- 8 个顶层可编辑画板：
  - `0:4` — `board-direction-a`
  - `0:126` — `board-direction-b`
  - `0:248` — `board-direction-c`
  - `0:370` — `board-logo-exploration`
  - `0:424` — `board-theme-comparison`
  - `0:463` — `board-token-comparison`
  - `0:588` — `board-motion-principles`
  - `0:689` — `board-studio-visual-principles`
- 12 个原生组件：三个方向各包含 World Card、Result Identity Card 与 My Mystery Stage Card 等复用候选。
- 1 个 Variables Collection，45 个原生变量。
- 7 个变量模式：Core、Direction A、Direction B、Direction C、Three Kingdoms、Greek、RPG。
- 候选变量覆盖 color、typography、spacing、radius、shadow、border、grid、breakpoint、motion 与 z-index 基础。
- 6 个 Brand Mark 均为独立可编辑矢量层；TOP 3 为 01 折页门、04 轨迹印记、06 折叠图谱。

## 资产来源

`ASSET_TOOL=OpenAI ImageGen`

- `assets/direction-a-ink-atlas-home.png`
  - `ASSET_PURPOSE=Direction A 墨界志的 Mobile Hero、三国世界与主题皮肤视觉候选`
- `assets/direction-b-threshold-theatre-home.png`
  - `ASSET_PURPOSE=Direction B 幕间门廊的 Mobile Hero、希腊世界与主题皮肤视觉候选`
- `assets/direction-c-living-index-home.png`
  - `ASSET_PURPOSE=Direction C 生长图谱的 Mobile Hero、RPG 世界与主题皮肤视觉候选`

以上均为 Gate 1A 设计候选资产，不自动成为正式生产资产。

## 人工审查 PNG

- `01-direction-a-board.png`
- `02-direction-b-board.png`
- `03-direction-c-board.png`
- `04-logo-exploration.png`
- `05-theme-comparison.png`
- `06-token-comparison.png`
- `07-motion-principles.png`
- `08-studio-visual-principles.png`

所有 PNG 均从原生 `.fig` 的对应顶层画板以 1× 原始尺寸导出，不是手机截图或压缩预览。

## 方向摘要

- Direction A / 墨界志 · Ink Atlas：文化志书、折页地图、版本留痕与可收藏档案；风险是中文历史气质可能偏窄。
- Direction B / 幕间门廊 · Threshold Theatre：策展门廊、电影片头与强进入动作；风险是黑场和宏大摄影可能压过内容。
- Direction C / 生长图谱 · Living Index：田野图鉴、路线层与阶段性生长；风险是过度手帐化会削弱结果重量。

三个方向共用产品信息骨架，但版式密度、材质、形状、摄影尺度、入口隐喻、档案隐喻和动效节奏均独立，不是换色版本。

## 自检结论

- 未采用紫色占卜、星盘、宗教、AI 科技蓝、手游大厅、SaaS 客户端或满屏发光语言。
- 三国与希腊/RPG 已验证共享 UI Core、不同 Theme Skin。
- Result Identity Card 包含“三国秘境 / 诸葛亮 / 87% / 远见、克制、谋略、长期判断”，具备保存与分享候选质量。
- My Mystery Stage Card 显示当前阶段画像、63% 完整度、稳定特征与推荐补全方向。
- Studio 仅提供中性、高密度、专业的视觉原则板和组件语言样本，不是完整后台页面。
- 已完成一次内部修正：修复 headless 中文字体渲染、文字截断与长文案换行；不再进行无限循环优化。

## 当前风险与人工 Gate

- Logo、字标和三套 Token 均为候选基础，尚未正式锁版。
- OpenPencil recommended lint 会对探索画板中的硬编码局部色、未绑定全部文字样式、非 Auto Layout 画板和启发式对比度产生大量提示；这些不等同于正式 UI 可访问性验收。人选方向锁定后应在 Gate 1B 将选中组件、语义色、文字样式与响应式布局正式化并逐项验证。
- 需要人工选择 Direction A / B / C，复核 Logo TOP 3、Client 视觉语言、世界主题差异及结果分享质感。
- 未经 Gate 1A 人工通过，不进入 Gate 1B。

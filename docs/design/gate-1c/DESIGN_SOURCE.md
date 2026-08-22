# Gate 1C Studio Design Source

## Studio visual thesis

答案秘境 Studio 是一套专业创作与模型检查工具，不是普通 CRUD 后台，也不是 Client 的黑金幻想换皮。视觉基线来自 Gate 1A 已锁定的 `08-studio-visual-principles.png`：中性、清晰、高密度、有秩序、工具反馈明确。

核心组合为：

- Professional Creation Tool
- High-density Desktop UI
- Editorial Control Surface
- Model Inspection System

## Studio 与 Client 的关系

Studio 与 Client 共用答案秘境的品牌纪律、共享 token 与正式世界/人物资产，但承担不同任务：

- Client 负责沉浸式世界体验。
- Studio 负责内容结构、人格向量与上线前验证。
- 世界视觉只在 Studio 的 Client Preview 或紧凑身份面板中出现，不污染 Studio chrome。
- Gate 1B Client 文件保持只读；本 Gate 不重构、不返修 Client。

## Information architecture

左侧主导航按工作任务分组：

- 总览
- 内容：世界、测试、题库、角色库、素材库
- 人格引擎：人格维度、角色模型、计分规则、阶段引擎、模型验证
- 商业、用户、增长、数据、运营、系统

Gate 1C 仅将测试、角色模型、模型验证做成真实可交互原型；其他入口显示克制的 `Later` 状态，并在点击后提供本地 Coming later 反馈。

## Editor layout

测试编辑器采用任务导向的三栏工作台：

1. 左栏：测试结构树与明确 selected state。
2. 中栏：复用 Gate 1B 正式素材的只读 Client Preview，支持 Mobile / Desktop 切换。
3. 右栏：编辑、计分、设置三种属性状态；计分态直接呈现答案对人格维度的局部影响。

角色模型编辑器将“人物内容（只读）”与“8 维人格向量（本地状态）”分离；模型摘要和验证提示独立成检查栏。模型模拟器将配置、角色命中分布和 warnings 并排组织，突出上线前模型检查而非数据录入。

## Density strategy

- 以 8px 基础节奏组织间距，核心控件使用紧凑行高。
- 1440px 下保留完整三栏工作台；1280px 仍维持三栏。
- 1024px 下按任务顺序重排为“结构 + Preview”首屏，Property Panel 在后续纵向区域继续可用。
- 固定左侧导航与顶部 workspace chrome，降低跨页面定位成本。
- 信息通过分组、细边界、表格行和状态标签建立层级，不依赖满屏大卡片。

## Typography

使用可靠的系统中文 fallback stack，不请求网络字体，不提交字体 binary。标题、面板标题、标签、数值和说明文字采用不同字号、字重与字距，保证高密度场景仍可扫描。

## Surface strategy

- 主工作区：Gate 1A 锁定的浅冷暖中性背景。
- 主要内容：白色 surface。
- 次级检查区域：浅灰 panel。
- 边界：非纯黑细线，阴影极少且仅用于 Client Preview 的设备容器。
- 不使用玻璃拟态、大面积渐变、CSS 发光或装饰性几何图形。

## Accent strategy

Studio 主工具色沿用 Gate 1A Studio 样例中的深青绿色；品牌金只用于键盘 focus、强调选择和 warning / draft 等小面积语义状态。进度条、Slider、active navigation 和主要动作统一使用同一语义体系。

## Component strategy

共享组件保持最小且任务明确：

- `StudioShell`：sidebar、workspace header、desktop advisory。
- `PageHeader`、`StatusChip`、`SegmentedControl`、`EditorTabs`。
- `DimensionSlider`：label、实时数值、描述、范围边界。
- 三个独立核心工作台组件：Test Editor、Character Model Editor、Model Simulator。

没有引入新依赖，没有建立通用后台框架，也没有把整个 Studio 合并成单一巨型页面。

## Interaction strategy

- 所有核心交互仅修改当前页面的 React local state。
- 题目选择同步更新 Preview 与 Properties。
- Slider 使用原生 `input[type="range"]`，以 `input` 事件提供连续实时反馈。
- Simulator 为固定 seed 数据，按 Idle → Running → Complete 更新状态与 timestamp。
- hover / press / selection 动效保持 120–240ms；模拟器正常时长 1100ms，reduced-motion 路径缩短为 80ms。
- “保存草稿（Prototype）”只改变本地状态提示，不写数据库；没有真实发布按钮。

## Accessibility

- Sidebar 使用语义化 navigation；当前页使用 `aria-current="page"`。
- Tabs 使用 tablist / tab / aria-selected；设备切换与问题选择使用 aria-pressed。
- 每个 Slider 都有可访问 label、实时 output 和可见范围。
- selected state 同时提供文字、边界与结构提示，不只依赖颜色。
- 全局 `:focus-visible` 使用高对比 3px focus ring。
- Simulator 状态使用 `aria-live`，并尊重 `prefers-reduced-motion`。
- 标题层级、按钮语义、图片 alt 与表单 label 均保持明确。

## Responsive scope

本 Gate 为 desktop-first：正式目标是 1440×900，并验证 1280×800 与 1024×768。极窄屏不牺牲桌面效率，而是显示“答案秘境 Studio 建议使用桌面设备”的说明。

## Professional design tools used

- Product Design workflow：既有上下文定位、image-to-code 实施约束、同屏 Design QA。
- High-end Visual Design：用于检查密度、层级、surface 与专业工具感。
- Gate 1A 锁定 PNG：`docs/design/gate-1a/08-studio-visual-principles.png` 作为唯一 Studio 视觉事实来源。
- Gate 1A OpenPencil source generator：用于核对布局、色值与 8px / 32 / 40 / 48 密度原则。
- Codex in-app Browser：真实路由、交互、断点、focus、hover、console 与截图验收。

`DESIGN_TOOL_FALLBACK_REASON=OpenPencil CLI is installed, but headless read-only inspection failed with "Bun is not defined"; Bun is unavailable and installing dependencies is prohibited. Used the locked PNG, OpenPencil source generator, Product Design workflow, and browser QA instead.`

## Known prototype limitations

- 所有测试、角色、分布与 warning 均为固定本地 seed。
- 未实现持久化、撤销历史、多人协作、真实发布与权限。
- Simulator 不计算人格距离、TOP N、阶段或画像聚合。
- Gate 1C 只覆盖四个核心路由；其余 IA 入口为 Coming later。
- 人工仍需对视觉方向、密度和 Studio / Client 品牌关系作最终验收。

## Explicit boundaries

```text
NO_REAL_DATABASE
NO_REAL_CRUD
NO_REAL_PERSONALITY_ENGINE
NO_REAL_PAYMENT
NO_PRODUCTION_DEPLOY
```

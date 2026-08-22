# 答案秘境 · Gate 1A-F1 设计源说明

## 交付状态

- Gate：`ANSWER_MYSTERY_GATE_1A_F1`
- 状态：`READY_FOR_GATE_1A_F1_VISUAL_REVIEW`
- 人工视觉验收：`PENDING`
- Logo：`DEFERRED`；本轮只使用文字品牌“答案秘境”，没有创建正式 Logo 或候选标记。
- 边界：仅包含设计、原型、视觉资产、Design System 与 Motion Proof；未进入 Gate 1B / 1C / 1D / 2，未集成正式客户端代码。

## 唯一候选方向

**回响门庭 / Echo Threshold**

这个方向保留上一轮 B 的“世界入口”优势，但没有机械地延续全屏暗色或游戏大厅。世界入口、答题与结果使用克制的沉浸暗面；“我的秘境”使用骨白档案面，把每次身份带回可长期积累的个人档案。两类表面共享同一套排版、间距、导航、操作与世界 Accent 逻辑。

产品叙事被固定为：

`Enter a world → Choose → Discover identity → Bring identity back → My Mystery → Continue`

反模板化约束：没有星座、塔罗、算命、SSR，没有 AI 卡片、游戏大厅、景点导览、手账拼贴或 SaaS 仪表盘表达。

## 上下文与依据

- 读取并检查了上一轮 Gate 1A A / B / C 评审材料；B 只作为世界入口感的参考，未直接复制。
- 只读提取了 `C:\Users\未卜\Desktop\小程序\答案秘境\答案秘境_国内版完整产品方案_V2_含商业运营.pptx` 的 79 页内容，用于校对产品故事、信息架构、世界体系和“我的秘境”的长期价值；源 PPTX 未被修改。
- 本轮没有使用线上占位图，没有手画 SVG 或用 CSS 几何图形假装视觉资产。

## 实际使用的设计工具

| 工具 | 用途 | 实际输出 |
| --- | --- | --- |
| Product Design | 梳理核心体验、唯一候选方向和一次内部设计评审 | “回响门庭”方向、6 屏产品链路、分享卡和评审修正清单 |
| High-end Visual Design | 约束高级编辑感、信息层级、密度、阴影和反通用模板表达 | 克制暗面 + 骨白档案面的视觉规则 |
| Presentations | 只读解析和渲染最新 PPTX 方案 | 79 页产品上下文和视觉依据，仅用于本轮设计决策 |
| ImageGen | 创建可裁切、无内嵌 UI/文字/标记的真实位图资产 | 三国门庭、诸葛亮身份像、希腊门庭、RPG 门庭四张 PNG |
| OpenPencil 0.13.2 | 创建可编辑原生设计源、Variables、可复用组件，嵌入真实图像并导出画板 | `answer-mystery-gate-1a-f1.pen`、`answer-mystery-gate-1a-f1.fig`、8 张审查 PNG |
| HyperFrames 0.8.5 + GSAP | 制作可运行的结果揭晓动效和时间轴 | `motion/result-reveal/` 可编辑动效源和 6 秒 `09-motion-proof.mp4` |
| Browser | 在实际 HyperFrames Player 中播放和检查中段/结尾状态 | 验证身份揭晓、87% 指标、存档文案和结尾保持状态 |

已发现但未为了“凑工具清单”而调用：Figma MCP、Canva、Adobe、Brandkit。OpenPencil 已覆盖本轮原生可编辑源与画板输出，ImageGen 已覆盖视觉资产，因此没有额外引入无关工具。

## 设计源和画板

### 原生源

- `answer-mystery-gate-1a-f1.fig`：首选评审/交接源；图片已嵌入，不依赖线上 URL。
- `answer-mystery-gate-1a-f1.pen`：OpenPencil 可编辑源。
- `source/generate-gate-1a-f1-design.mjs`：可重现 `.pen` 的结构化生成源。
- `source/embed-assets-openpencil.js`：通过 OpenPencil Figma Plugin API 将四组图片嵌入 `.fig`。
- `source/export-openpencil-boards.mjs`：通过 OpenPencil 渲染器导出画板。

### 画板节点

| 节点 | 文件 | 尺寸 | 作用 |
| --- | --- | --- | --- |
| `0:4` | `01-home.png` | 390 × 844 | Home：旗舰世界门庭、当前秘境和下一世界 |
| `0:37` | `02-world-entry.png` | 390 × 844 | World Entry：三国世界简介和进入决策 |
| `0:58` | `03-question.png` | 390 × 844 | Question：情境化问题、进度和选择状态 |
| `0:97` | `04-result-reveal.png` | 390 × 844 | Result Reveal：诸葛亮 87% 身份、特征和存档入口 |
| `0:129` | `05-my-mystery.png` | 390 × 844 | My Mystery：阶段画像、完整度、稳定/形成/不明、记录和推荐补全 |
| `0:179` | `06-multi-world.png` | 390 × 844 | Multi World：三国/希腊/RPG 共用核心 UI 与世界皮肤 |
| `0:213` | `07-share-result.png` | 1080 × 1440 | 独立分享结果卡，不是手机屏幕裁图 |
| `0:232` | `08-design-system.png` | 1600 × 1200 | 设计系统、双表面、世界 Accent、组件和 Motion 概览 |

## Design System

### 核心颜色

- Immersive Background `#10110F`
- Immersive Raised `#242520`
- Bone / Archive `#F1ECE3`
- Archive Surface `#F8F4EC`
- Old Gold `#B9985C`
- Three Kingdoms `#A94736`
- Greek `#507A80`
- RPG `#727896`

### 字体角色

- Brand / World Display / Metric：`Noto Serif SC`
- Page Heading / Section Heading / Body / Caption / Button：`Noto Sans SC`
- `.fig` 内含 58 个原生变量，覆盖 semantic color、typography、spacing、radius、border、shadow、grid、breakpoint、motion、z-index 与 world accent。
- 变量集合包含 `Core / Three Kingdoms / Greek / RPG` 四种 mode。
- 核心可复用结构包括 Primary CTA、Choice Default/Selected、World Entry Row 和 Core Bottom Navigation。

## 视觉资产谱系

| 文件 | 用途 | 生成边界 |
| --- | --- | --- |
| `assets/world-three-kingdoms-threshold.png` | Home Hero、World Entry、Question Atmosphere、Multi World | 中国山水和关口空间，预留界面裁切区，无文字/UI/Logo |
| `assets/identity-zhuge-liang.png` | Result Reveal、Share Result、Motion | 历史感人物身份像，暗部可延展，无稀有度/卡池/塔罗符号 |
| `assets/world-greek-threshold.png` | Home Recommendation、Multi World | 爱琴海石质门庭与远景，无景点海报字样 |
| `assets/world-rpg-threshold.png` | Multi World | 未知地图和边界空间，无 HUD、等级、物品栏或活动 banner |

OpenPencil 嵌入核对：三国 `4/4`，希腊 `2/2`，RPG `1/1`，诸葛亮 `2/2`。

## Motion Proof

- 源：`motion/result-reveal/`
- 成品：`09-motion-proof.mp4`
- 规格：390 × 844，6.0 秒，30 fps。
- 叙事：门庭裁切打开 → 诸葛亮身份出现 → 87% 与特征形成 → 骨白解读面进入 → “已保存至我的秘境”状态持续。
- 动效只使用 `transform + opacity + clip-path` 进行有界序列，没有粒子、流光、爆发奖励或“抽卡”语法。
- Reduced Motion：`?motion=reduced` 会立即解析到终态；CSS `prefers-reduced-motion` 也会停止动画/过渡。
- HyperFrames strict check：`lint=0 errors / 0 warnings`，`runtime=0 errors / 0 warnings`，`layout=0 errors / 0 warnings`，`contrast=61/61`。
- Browser 实际播放的组合物中段和最终持有状态均正常。HyperFrames Player 外壳曾记录一条 `MutationObserver` 参数警告，但组合物 iframe 播放和 strict runtime 检查均无错误；不将该警告冒充为人工验收通过。

## 一次内部设计评审

已将上一轮 B 参考、八张静态输出和 Motion 结尾帧放入同一比较输入。评审发现两个可见问题，并在同一次收口修正中处理：

1. Home 的希腊推荐说明右缘溢出：改为显式两行，保持原文意。
2. My Mystery 底部推荐卡与固定导航相交：压缩中间区域并将卡片收到 `y=704…770`，与 `y=778` 导航保持 8 px 空隙。

修正后重新生成原生设计源并导出画板；没有开启第二轮方向发散或额外返工。

## 人工评审关注点

- “回响门庭”是否可以成为整个产品的母视觉，而不只是三国主题皮肤。
- Home 是否同时建立“进入世界”和“我的画像在累积”两层价值。
- Result / Share 是否足够有身份奖杯感和截图价值，但仍然避免游戏卡池、塔罗或 AI 报告感。
- My Mystery 是否清楚表达当前阶段、画像完整度、稳定/形成/不明区域和推荐补全。
- 三国/希腊/RPG 是否在共用产品 UI 下保留足够的世界差异。
- Motion 是否有可感知的世界入口→身份形成→档案回归过程，同时保持克制。

## 已知技术提示

- OpenPencil `recommended` 通用设计 lint 报告 `45` 个 contrast error、`416` 个 warning 和 `277` 个 info。其中相当一部分来自工具将透明容器、图像叠层与变量解析后色值当作独立白底节点，以及把 9–11 px 的编辑式 Caption 统一标为低于 12 px。这不等同于静态画板通过可访问性验收；在 Gate 1B 实现时仍需对最终合成表面和实际文字尺寸逐项复核。
- Motion 的 HyperFrames strict runtime / layout / contrast 检查为独立技术证据，已通过 `61/61` 对比度检查；不能用它替代静态画板或人工视觉验收。

`HUMAN_VISUAL_ACCEPTANCE=PENDING`

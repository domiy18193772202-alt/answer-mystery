# 答案秘境｜Gate 1A-F2 设计源与审查说明

## 1. 状态与边界

```text
GATE=ANSWER_MYSTERY_GATE_1A_F2
DELIVERY_STATUS=READY_FOR_VISUAL_REVIEW
HUMAN_VISUAL_ACCEPTANCE=PENDING
GATE_1B_STARTED=NO
GATE_2_STARTED=NO
```

本包只收口两项系统：

1. Character Visual System：以可规模化的剪影 / 半剪影取代写实人脸作为 V1 默认人物资产。
2. Professional Logo Exploration：提交 3 个成熟的中文品牌方向供人工选择。

F1 的页面结构、信息层级、世界入口、设计 Token 与 6 秒 Result Reveal 基础节奏均被保留。`apps/client`、`apps/studio`、`packages/*`、`README` 与 `pnpm-lock.yaml` 未在本包内修改；未实现 Studio、数据库、支付、部署或任何 Gate 1B / Gate 2 内容。

## 2. 内部推荐结论

```text
CHARACTER_STYLE_RECOMMENDED=B — Luminous Relief / 边光层叠半剪影
```

推荐 B 的原因：

- 在 390px 移动端裁切中，人物高冠、羽扇、长袍与克制站姿仍能快速辨认。
- 2–4 层暗部和细窄边光带来足够的纵深，但五官仍保持不可读，不会回到写实肖像路线。
- 诸葛亮的身份感成立，同时 `87%` 仍是 Result Reveal 的第一信息核心。
- Share Result 保留收藏感与传播力，但不再像影视定妆海报。
- 同一母规则可以通过轮廓、道具、姿态、服装切面和世界光快速扩展到大量角色。

A 的优点是编辑兼容性和低成本，风险是缩小后层次偏平；C 的纸纤维与矿物墨质感有记忆点，风险是浅色材质更容易抢占结果信息，并偏向单一的东方古典语境。因此 B 被用于 `09`、`10`、六角色、跨世界和动效候选，但最终锁定仍由人工决定。

## 3. 三种人物表现方向

| 方向 | 定义 | Result | Share | 内部判断 |
| --- | --- | --- | --- | --- |
| A — Editorial Shadowcut | 强外轮廓、大面积暗部、极少世界色，面向编辑排版 | `01-character-style-a-result.png` | `04-character-style-a-share.png` | 小尺寸最克制，但层次和收藏感较弱 |
| B — Luminous Relief | 深色主体、层叠衣纹、窄边光、弱五官，面向产品默认身份资产 | `02-character-style-b-result.png` | `05-character-style-b-share.png` | 综合最稳，推荐继续人工审查 |
| C — Mineral Ink | 墨层、纸纤维、切纸边缘与局部光，保持数字产品构图 | `03-character-style-c-result.png` | `06-character-style-c-share.png` | 材质独特，但东方语境和浅底存在扩展风险 |

三个方向使用同一个诸葛亮和同一套 F1 Result / Share 信息结构；比较的是人物表现方式，不是三套 UI。候选页继续保留：

```text
诸葛亮
87%
远见
克制
谋略
长期判断
```

## 4. 多角色规模化验证

`07-character-system-six-roles.png` 使用同一套 B 方向母规则，验证六个三国角色在同一产品、同一世界中仍可仅凭整体造型区分：

- 诸葛亮：高冠、羽扇、长袍、收束站姿、安静金色边光。
- 曹操：压迫式正面姿态、披风体块、剑 / 案台轮廓、更硬的侧逆光。
- 刘备：较开放的袍袖与仁厚站姿、双股剑语义、更柔和的光场。
- 赵云：长枪、轻甲、修长快速轮廓、开放的行动姿态。
- 司马懿：收拢衣袖、阴影更深、略后撤的谋略姿态、冷静侧光。
- 孙权：更宽稳的王者轮廓、冠与剑、江东水光语义。

结论：六人不依赖写实名脸，也不只靠名字区分；轮廓、姿态、服装体块、标志性道具与光向能形成稳定的生产语法。此板用于系统验证，不等同于六个最终生产资产。

## 5. 跨世界验证

`08-character-system-cross-world.png` 将相同母规则扩展到：

- Athena / 雅典娜：头盔、长矛、圆盾与神殿边光。
- Tactical Mage / 战术法师：分层战术斗篷、法杖 / 能量器、冷色符文边光。

东方历史、西方神话与游戏幻想保持共同的深色主体、弱五官、轮廓优先和世界 Accent 逻辑，但不共享具体服装、道具或背景语汇。结论是 Character Visual System 可以作为多世界母系统，而不是三国专属画风。

## 6. Character Asset Tier

### Tier 0 — World Visual

世界级视觉，不属于具体人物。用于 Home、World Entry、World Card，例如三国山门、希腊神殿、RPG 山谷。

### Tier 1 — Identity Silhouette

V1 所有角色的默认资产。用于 Result Reveal、结果详情、图鉴、Share Result 与 My Mystery 历史记录。要求可规模化、同世界一致、跨世界可变、不依赖可辨认人脸。本轮 B 方向即 Tier 1 候选规则。

### Tier 2 — Premium Illustration

未来可选的高成本资产，只服务旗舰宣传、特殊世界、会员高级卡面、活动或极少数重点角色。不是每个角色的必选项，Gate 1A-F2 未制作 Tier 2。

未来 Studio / 数据层只记录建议，不在本轮实现：

```text
characterId
worldId
silhouetteAsset
portraitAssetOptional
backgroundAssetOptional
accent
visualVariant
assetVersion
```

## 7. Logo 三个成熟方向

本轮只提交三个经过内部筛选的方向；三者都在同一板上展示中文主标、Brand Mark、Horizontal Lockup、Compact Lockup、16 / 24 / 32px、深浅背景、Result / Share Context 与 App Icon / Favicon Preview。

### A — Threshold Cut / 门隙字场

Wordmark-driven。以“答案秘境”中文阅读为主，标记是一道克制的边界切口 / 门隙，不把 icon 放大成主角。适合 Header 与内容型产品界面。

### B — Nested Veil / 叠境

Symbol-driven。以有机的多层边界形成独立记忆点，强调“进入另一层世界”的品牌动作。三者中图形识别最强，适合 App Icon 与分享卡角标，但需要人工确认其有机轮廓是否足够贴合品牌气质。

### C — Echo Imprint / 回响印记

Hybrid。带有印记 / 回响的触感，将中文字标和图形保持为一个更具收藏感的系统。适合档案与 Share Result 场景，但需要人工确认小尺寸细节取舍。

```text
LOGO_SELECTION=HUMAN_PENDING
FINAL_VECTOR_MASTER=AFTER_HUMAN_SELECTION
CODEX_MANUALLY_DREW_LOGO=NO
```

Logo 标记来自 ImageGen 品牌图形探索；OpenPencil 只负责专业排版、规格测试、上下文组合与可编辑结构化，没有用代码、CSS、手写 SVG、随机几何或 Codex 手绘来生产标记。

## 8. 工具实际使用记录

```text
TOOL=Brandkit + High-end Visual Design
TASK=品牌战略约束、中文品牌优先级、禁用母题、候选成熟度与小尺寸审查框架
WHY_THIS_TOOL=本轮要求真正的品牌设计能力和专业筛选，而不是 icon 草图堆叠
OUTPUT=三个 Logo 概念简报、审核标准与最终 A/B/C 方向框架
```

```text
TOOL=ImageGen
TASK=生成诸葛亮 A / B / C 三种独立剪影视觉资产
WHY_THIS_TOOL=人物资产必须是完整的专业位图视觉，不能由 CSS、SVG 或代码近似绘制
OUTPUT=assets/character-styles/zhuge-liang-style-a-editorial-shadowcut.png；zhuge-liang-style-b-luminous-relief.png；zhuge-liang-style-c-mineral-ink.png
```

```text
TOOL=ImageGen
TASK=在推荐的 B 规则下生成六个三国角色与跨世界 Athena / Tactical Mage
WHY_THIS_TOOL=需要验证同一母规则的大批量生产能力、角色可辨性与跨世界扩展性
OUTPUT=assets/character-system/six-roles-luminous-relief.png；cross-world-athena-tactical-mage.png
```

```text
TOOL=ImageGen
TASK=为 A / B / C Logo 方向生成三个真正不同的品牌标记候选
WHY_THIS_TOOL=用户明确禁止 Codex 手画 Logo，并要求使用专业视觉工具完成 mark ideation
OUTPUT=assets/logo/logo-direction-a-threshold-cut.png；logo-direction-b-nested-veil.png；logo-direction-c-echo-imprint.png
```

```text
TOOL=OpenPencil
TASK=把人物资产、中文文案、Logo 方向、尺寸测试和 Result / Share 上下文组织成可编辑设计板
WHY_THIS_TOOL=需要原生可编辑图层、可替换图像槽与可继续交付的 .pen / .fig 设计源
OUTPUT=answer-mystery-gate-1a-f2.pen；answer-mystery-gate-1a-f2.fig；01–10、12–15 审查 PNG
```

```text
TOOL=HyperFrames + GSAP
TASK=制作 6 秒诸葛亮半剪影 Result Reveal：门缝打开、世界光勾边、身份与 87% 分层确认、保存归档
WHY_THIS_TOOL=需要可编辑时间轴、确定性逐帧渲染、严格布局 / 对比度检查和 MP4 交付
OUTPUT=motion/result-reveal-silhouette/ 可编辑源；11-motion-proof-silhouette.mp4
```

```text
TOOL=Codex In-app Browser
TASK=真实回放 HyperFrames 源、最终 MP4 与 reduced-motion 状态，核对中段、结尾、尺寸、媒体就绪状态和控制台
WHY_THIS_TOOL=静态截图和渲染日志不能替代真实浏览器播放验证
OUTPUT=6 秒 MP4 播放完成；390×844；readyState=4；中段与终帧可见；reduced-motion 最终静止状态成立
```

```text
CODEX_MANUALLY_DREW_CHARACTER_ASSETS=NO
```

## 9. 资产来源与派生关系

所有角色与 Logo 原始视觉均由 ImageGen 生成。以下为本次会话的原始生成文件映射：

### Character

- A：`C:\Users\未卜\.codex\generated_images\01a02267-c289-7cf3-b646-099b122d11fc\exec-14c753c9-2ef9-4106-99da-3e5a6d94542a.png`
- B：`C:\Users\未卜\.codex\generated_images\01a02267-c289-7cf3-b646-099b122d11fc\exec-a8cd183f-afbe-4a89-aed7-ae4298599bfa.png`
- C：`C:\Users\未卜\.codex\generated_images\01a02267-c289-7cf3-b646-099b122d11fc\exec-5a541344-e53b-489b-a82c-7758afae61b6.png`
- 六角色：`C:\Users\未卜\.codex\generated_images\01a02267-c289-7cf3-b646-099b122d11fc\exec-6696c136-7d4d-4402-b055-9194bd1c4940.png`
- 跨世界：`C:\Users\未卜\.codex\generated_images\01a02267-c289-7cf3-b646-099b122d11fc\exec-84a8f346-e174-4086-b7c1-d3dc4b932f46.png`

`source/prepare-character-system-assets.py` 只从已生成的跨世界板确定性裁切 Athena 与 Tactical Mage，以便在 OpenPencil 中作为独立可替换图像槽使用；它不生成或重绘人物。

### Logo

- A：`C:\Users\未卜\.codex\generated_images\01a02267-c289-7cf3-b646-099b122d11fc\exec-353502a4-1f23-47f9-b168-31719c75ea49.png`
- B：`C:\Users\未卜\.codex\generated_images\01a02267-c289-7cf3-b646-099b122d11fc\exec-78ff60ce-8459-42b9-9078-a714e80d8f00.png`
- C：`C:\Users\未卜\.codex\generated_images\01a02267-c289-7cf3-b646-099b122d11fc\exec-055ef8c3-330a-4206-be57-9ee2e767ac00.png`

ImageGen 原图把透明区表现为浅色棋盘格。`source/prepare-imagegen-logo-assets.py` 只移除近中性的浅色棋盘背景并输出透明 PNG，不重画、不修形、不改变标记几何；原图和清理后的 `*-mark.png` 都保留在 `assets/logo/` 供溯源。

## 10. 可编辑设计源与导出说明

- 主可编辑源：`answer-mystery-gate-1a-f2.pen`
- Figma 交换源：`answer-mystery-gate-1a-f2.fig`
- 设计板生成：`source/generate-gate-1a-f2-design.mjs`
- OpenPencil 资产嵌入：`source/embed-assets-openpencil.js`
- OpenPencil 板导出：`source/export-openpencil-boards.mjs`

OpenPencil 0.13.2 在当前 Windows / Node 无头 CanvasKit 导出中会丢失 CJK 字形。`.pen` 与 `.fig` 内始终保留原生、可编辑的中文文本节点；审查 PNG 使用 `source/render-openpencil-text-overlays.py` 按 `.pen` 内的精确文本、位置、颜色、字号和对齐方式，用本机已安装中文字体补齐导出层。这是无头渲染兼容层，不是把文字烘焙回设计源，也没有修改 Logo 标记或角色资产。

静态板只做过一次有界视觉校正：修复 `07` 右栏文字换行，并降低 `08` 页脚信息密度；其余 F1 页面没有扩展性重设计。

## 11. Motion 源与验证

可编辑源位于：

```text
motion/result-reveal-silhouette/
├─ DESIGN.md
├─ hyperframes.json
├─ index.html
├─ meta.json
├─ package.json
└─ assets/zhuge-liang-luminous-relief.png
```

工单要求先写 `DESIGN.md`。因此随后执行的 `hyperframes init` 因目标目录已非空而按工具规则拒绝初始化；本轮依据“当前 6 秒 Result Reveal Motion 不需要推翻”的明确要求，复用 F1 的规范 HyperFrames 源作为最小基线，并只替换为 B 人物资产、增加门缝 / 世界光 / 层次显现和 reduced-motion 状态。

Windows 渲染 QA 发现混合图层与尾帧微缩放会触发浏览器合成捕获撕裂；最终源移除了这两个非必要效果，保留完整叙事节奏，并使用硬件 BeginFrame、关闭 streaming encode 与静态帧去重完成稳定渲染。该修正来自逐帧和真实 MP4 播放证据，不改变页面信息或用户行为。

最终严格检查：

```text
HYPERFRAMES_VERSION=0.8.5
STRICT_CHECK=PASS
LINT_ERRORS=0
LINT_WARNINGS=0
RUNTIME_ERRORS=0
RUNTIME_WARNINGS=0
LAYOUT_ISSUES=0
CONTRAST_CHECKED=30
CONTRAST_PASSED=30
MOTION_DURATION_SECONDS=6
```

最终媒体探测：

```text
CODEC=h264
WIDTH=390
HEIGHT=844
PIXEL_FORMAT=yuv420p
FRAME_RATE=30/1
FRAME_COUNT=180
DURATION_SECONDS=6.000000
SHA256=11DBC1943382BB63B5C70030FE7F9169D07DFECE16BBE172D65DF50F3C5EC0C2
```

浏览器验证：

- 最终 MP4 在真实浏览器媒体元素中达到 `readyState=4`，`videoWidth=390`，`videoHeight=844`，中段 `currentTime≈3.82s` 连续可见，结尾 `currentTime=6`、`ended=true`。
- 最终 MP4 页面无 console warning / error。
- `?motion=reduced` 直接显示完整静止结果；归档确认可见、保存填充为完成态、初始保存文案隐藏、最终保存文案可见。
- HyperFrames `play` 包装器能完整播放 0–6 秒；包装器在结束后销毁 iframe 时会产生一条自身的 `MutationObserver` 错误。该错误不出现在 composition strict runtime、直接 reduced-motion 页面或最终 MP4 页面，未进入交付媒体。

复现渲染时需把 `HYPERFRAMES_BROWSER_PATH` 指向可用的 Chrome / chrome-headless-shell，并让 FFmpeg / FFprobe 位于 `PATH`：

```powershell
$env:PRODUCER_ENABLE_STREAMING_ENCODE='false'
$env:HF_STATIC_DEDUP='false'
npx --yes hyperframes@0.8.5 render . --output '..\..\11-motion-proof-silhouette.mp4' --fps 30 --quality high --strict-all --no-best-effort --workers 1 --sdr
```

## 12. 工程检查

```text
pnpm lint=PASS
pnpm typecheck=PASS
pnpm test=PASS (1 file, 2 tests)
```

首次 lint 只发现本包两个 `.mjs` 设计生成脚本缺少 `structuredClone` 的 ESLint global 声明；添加声明后完整重跑 lint、typecheck、test 均通过。没有为通过检查而修改正式应用、共享包或 lockfile。

## 13. Review 文件索引

```text
01-character-style-a-result.png
02-character-style-b-result.png
03-character-style-c-result.png
04-character-style-a-share.png
05-character-style-b-share.png
06-character-style-c-share.png
07-character-system-six-roles.png
08-character-system-cross-world.png
09-result-reveal-silhouette-candidate.png
10-share-result-silhouette-candidate.png
11-motion-proof-silhouette.mp4
12-logo-direction-a.png
13-logo-direction-b.png
14-logo-direction-c.png
15-character-system-spec.png
answer-mystery-gate-1a-f2.pen
answer-mystery-gate-1a-f2.fig
```

## 14. 人工审查问题

Character：

1. B 的剪影、边光与层次是否足够高级，又不会回到写实肖像？
2. 六角色是否仅凭整体造型即可区分？
3. Athena 与 Tactical Mage 是否证明同一母系统能跨世界？
4. Result 的 `87%` 是否仍是第一信息核心？
5. Share 是否仍有身份感、收藏感与传播力？

Logo：

1. A / B / C 哪一方向最像可长期使用的中文品牌，而不是 icon exploration？
2. 中文字标在 Header、Share 和小尺寸中是否成立？
3. Brand Mark 是否有独立识别度，并避开塔罗、眼睛、问号、书本、AI 六边形等禁用母题？

```text
HUMAN_VISUAL_ACCEPTANCE=PENDING
NEXT_SAFEST_STEP=人工选择 Character Visual System 与 Logo 方向；确认后再决定是否正式锁定 Gate 1A。
```

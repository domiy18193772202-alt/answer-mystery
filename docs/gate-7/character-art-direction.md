# Gate 7：人物独立视觉与世界 Reveal

## 平台保持不变

沿用 Editorial Fantasy、Dark Immersive Surface、Bone / Archive Surface 的平台母设计。没有重新设计平台 Logo，没有把主页改成王者荣耀站点，也没有新增六套业务页面。

## 136 个独立画面

112 个非王者人物采用本轮独立生成画面，24 个王者人物采用登记的官方英雄图。运行素材为等比例 WebP；生成原始 PNG 留在制作来源位置，不进入首页或答题 bundle。

每人独立登记 pose、silhouette/bodyShape、costumeMass、道具、背景符号、光线、机位、构图、留白、移动端和分享裁切、Reveal motion、禁止相似对象。没有用同一人体剪影换衣服、武器和颜色。

人物差异包括年长者/年轻者、坐姿/跃起/侧身/俯视、文士/工匠/战士、非人形狐兽/鸟/巨兽，以及不同空间和光照。角色视觉素材引用固定在 publication 和结果中，图鉴读取历史图片。

## 通用渲染与差异编排

`ResultRevealScreen` 与 `ResultScreen` 为统一业务组件。World Experience 决定 scroll、atlas、pilgrimage、tactical、signal、oracle 六种 motion motif、阶段文字、色调和总时长。Studio 能编辑这些数据并用正式组件预览。

人物主体采用 contain，避免沿用旧剪影遮罩或把官方横图强裁成竖图。移动端按可视高度约束画面，保留姓名及继续阅读入口。分享人物图同样保留比例。Reduced Motion 显示最终身份和分数，不保留遮罩或强制等待动画。

## 证据与状态

`ART_READY_FOR_REVIEW` 表示画面已绑定且等待人工审阅，不表示人工通过。素材清单、112 份生成记录、官方来源登记已保存在 Gate 7 review 目录。12 人物 × 桌面/手机 × Reveal/Result 的 48 张最终浏览器矩阵尚未完成；现有截图包含开发诊断与三国、山海实测，不能作为完整矩阵。

2026-08-29 续跑时，浏览器工具的 URL policy 拒绝访问既有 localhost 页面，并明确禁止绕过。拒绝原文见 `browser-policy-blocker.json`。恢复合规的浏览器访问后，必须补齐矩阵和最后一轮视觉复核，才可生成唯一最终 Review ZIP。

最终需要人工比较 12 人物的造型、年龄、表情、比例、机位、空间、叙事与同世界差异；同时审阅六世界 motion 的体验差异。静态截图无法单独证明完整动态节奏。

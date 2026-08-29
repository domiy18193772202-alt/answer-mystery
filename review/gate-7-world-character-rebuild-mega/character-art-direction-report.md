# 人物视觉与六世界 Reveal

> 内部检查点，非最终验收。浏览器 URL policy 阻塞剩余实测；没有生成最终 Review ZIP，也未标记 READY。

112 张原创建图 + 24 张登记官方英雄图，共 136 张 WebP，均与具体人物绑定。`source-assets.json` 保存尺寸、素材路径、SHA256 和来源；ImageGen 记录保存独立 prompt 与原始生成文件。没有共享人体剪影蒙版换衣服的生产路径。

每人登记 pose、silhouette/bodyShape、costumeMass、props、background、light、camera、composition、negativeSpace、mobileCrop、shareCardCrop、revealMotion 和 forbiddenSimilarityTo。原画包括坐姿文士、跃起战士、年长工匠、非人形巨兽、狐狸、鸟类和不同场景机位。平台仍沿用既有母设计与 Logo。

Reveal 使用共享业务组件及 scroll/atlas/pilgrimage/tactical/signal/oracle 配置；人物图按完整构图显示，官方横图不强裁成竖幅。Reduced Motion 逻辑、跳过及静态身份显示有实现，但最终真实浏览器 motion、焦点和裁切复核仍未完成。

`ART_READY_FOR_REVIEW` 仅代表有图并待审。23 张既有截图是开发/流程证据，其中含失败诊断与过早 loading 截图，不构成 48 张最终人物矩阵。详情见 `screenshot-manifest.json`、`browser-evidence.md`。

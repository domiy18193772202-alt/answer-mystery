# Gate 7 性能与按需载入

> 内部检查点，非最终验收；浏览器加载时序、console 和最终移动端首屏仍待补验。

## 优化构建对比

正式 baseline 通过只读 `git archive` 导出到忽略目录，工作区源码和两个 CSS 未被覆盖。基线与当前 Client 都用 Next 16.3.1 / webpack 完整构建成功；第三方依赖复用，workspace 包使用各自源码。前两次隔离目录实验失败日志保留，最后 `baseline-client-build-isolated-root.log` 为通过记录。

| 构建          | JS 文件数 | 原始总 bytes | 逐文件 gzip 总 bytes |
| ------------- | --------: | -----------: | -------------------: |
| baseline      |        53 |      1120828 |               343718 |
| Gate 7 Client |        55 |      1174591 |               363739 |

增量 53763 bytes（4.8%），逐文件 gzip 增量 20021 bytes。这是所有静态 JS chunks 的构建总量，不是首页传输量或首屏耗时。完整清单见 `client-bundle-comparison.json`。Studio 的优化 JS 总量为 1167641 bytes。

## Published runtime JSON

以下在隔离 PostgreSQL 中经 PublishedContentService 取得真实定义，按公开 route 同样的 JSON envelope 序列化计量；不是浏览器网络计时，也未绕过被拒绝的浏览器访问。

目录：18130 bytes，不含 Character Profile 和 globalVector。

| 单世界 route                             |  bytes | 题目 | 人物 |
| ---------------------------------------- | -----: | ---: | ---: |
| /api/public/tests/afterlight-rebuild     | 154890 |   20 |   16 |
| /api/public/tests/three-kingdoms-rebuild | 200275 |   18 |   24 |
| /api/public/tests/shanhai-rebuild        | 188472 |   15 |   24 |
| /api/public/tests/honor-of-kings-rebuild | 199818 |   16 |   24 |
| /api/public/tests/journey-west-rebuild   | 187681 |   16 |   24 |
| /api/public/tests/greek-myth-rebuild     | 188897 |   15 |   24 |

只有当前世界定义被答题页请求，不将全部 136 人物内容包静态 import 到首页。publications、model/result snapshots 批量读取，不逐人物 N+1 查询。旧历史按 pinned version 单独读取。

## 图片

136 个 WebP 合计 23426290 bytes（约 22.34 MiB）；最大为 apps/client/public/assets/gate-7/kunpeng.webp，368548 bytes。图片按使用位置加载，不把全部原始 PNG 带入 JS。完整 asset inventory 在 `content-packs/gate-7/source-assets.json`。

新结果使用独立真实图片与 contain，移动端按视口约束图高，正文不会等待整幅大图无限阻塞。该最后 CSS 行为仍须在浏览器恢复后检查，不能从代码推断全部设备表现。

Studio 人物列表按当前测试过滤（每组最多 24 个），避免一次挂载全部 208 张缩略图；既有 Studio state 仍读取完整 authoring graph，没有额外声称完成服务端分页或实测大规模虚拟化。后续更多内容增长时需再测。

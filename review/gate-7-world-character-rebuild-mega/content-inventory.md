# 六世界内容清单

> 内部检查点，非最终验收。浏览器 URL policy 阻塞剩余实测；没有生成最终 Review ZIP，也未标记 READY。

| 世界         | 题量 | 完整人物 | 局部维度 | 主线 test ID                     |
| ------------ | ---: | -------: | -------: | -------------------------------- |
| 三国秘境     |   18 |       24 |        5 | `test.gate7.three-kingdoms.main` |
| 山海经秘境   |   15 |       24 |        4 | `test.gate7.shanhai.main`        |
| 西游秘境     |   16 |       24 |        3 | `test.gate7.journey-west.main`   |
| 王者荣耀秘境 |   16 |       24 |        6 | `test.gate7.honor-of-kings.main` |
| 末日秘境     |   20 |       16 |        3 | `test.gate7.afterlight.main`     |
| 希腊神话秘境 |   15 |       24 |        3 | `test.gate7.greek-myth.main`     |

当前共 100 道问题、136 份完整 Character Profile、136 张独立运行图片。不是把旧 12 题改成不同计数。旧世界历史总量与当前量分开：持久库 7 worlds、12 tests、172 questions、208 characters，其中 136 人有 Gate 7 完整档案。

所有源内容由 `scripts/gate-7/questions-*.mjs` 与 `characters-*.mjs` 分别编写，构建器只做结构组装、引用解析和哈希，不用题号拼写题干。`content-packs/gate-7/manifest.json` 记录实际类型分布与 canonical content hash。

## ID 与目录

六个新主线 slug 均以 `-rebuild` 结尾；当前目录没有江湖，历史江湖行、测试、人物、snapshot 仍保留。角色 stableKey 使用 `gate7-` 前缀，防止同世界旧角色发生冲突。

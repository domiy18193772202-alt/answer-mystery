# 显式偏好与原始排名保护

> 内部检查点，非最终验收。浏览器 URL policy 阻塞剩余实测；没有生成最终 Review ZIP，也未标记 READY。

用户仅可明确选择 `unrestricted`、`preferMale`、`preferFemale`。不存在从答案推测用户性别的字段或评分路径。引擎先完成全量原始 ranking；偏好选择器再按该 ranking 顺序挑选符合人物呈现登记的首位候选。

原始距离、分数、全局/局部向量、完整 ranking 全部保存且不变。保存 selectedRawRank、偏好和诊断。候选不足最低人数时显示 pool warning；没有合格候选时明确回落原始第一。偏好固定在 attempt，DB trigger 禁止事后更改。

| 世界         | 男性呈现 | 女性呈现 | 不适用 | 模式          |
| ------------ | -------: | -------: | -----: | ------------- |
| 三国秘境     |       18 |        6 |      0 | enabled       |
| 山海经秘境   |        0 |        0 |     24 | notApplicable |
| 西游秘境     |       17 |        7 |      0 | enabled       |
| 王者荣耀秘境 |       12 |       12 |      0 | enabled       |
| 末日秘境     |        8 |        8 |      0 | enabled       |
| 希腊神话秘境 |       12 |       12 |      0 | enabled       |

山海 24 个非人形档案全部 `notApplicable`，Client intro 不显示人类性别筛选。三国浏览器测试明确选女性后命中辛宪英，展开原始 ranking 可见其原始第 3 位，原始第一孙权及其分数仍保留。六世界 × 三偏好的真实数据库对照分别保存在 `database/*-preferences.json`。

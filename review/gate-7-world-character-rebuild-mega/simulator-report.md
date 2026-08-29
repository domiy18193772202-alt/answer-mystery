# Simulator 与人物可达性报告

> 内部检查点，非最终验收。浏览器 URL policy 阻塞剩余实测；没有生成最终 Review ZIP，也未标记 READY。

策略 `structured_profiles`，seed 20260828，每世界 10,000 次，合计 60,000 次真实 typed Engine 计算。为有限样本中未命中的人物继续执行有界、确定性的可达回答搜索，再通过真实原始 top-1 检验，不直接指定最终 ID。

| 世界           |  样本 | 样本零命中 | 低命中警告 | 高命中警告 | 向量相近警告 | 实际 top-1 示例 | 未解人物 | 未访问变体 |
| -------------- | ----: | ---------: | ---------: | ---------: | -----------: | --------------: | -------: | ---------: |
| three-kingdoms | 10000 |          3 |          5 |          0 |            3 |              24 |        0 |          0 |
| shanhai        | 10000 |          3 |          6 |          0 |            1 |              24 |        0 |          0 |
| journey-west   | 10000 |          3 |          6 |          0 |            2 |              24 |        0 |          0 |
| honor-of-kings | 10000 |          1 |          5 |          0 |            1 |              24 |        0 |          0 |
| afterlight     | 10000 |          0 |          7 |          0 |            2 |              16 |        0 |          0 |
| greek-myth     | 10000 |          2 |          8 |          0 |            0 |              24 |        0 |          0 |

所有 136 人均有实际 top-1 示例，未解人物 0、未访问分支变体 0。有限随机/结构采样零命中不等于数学不可达；旧 diagnostics 中 `UNREACHABLE_CHARACTER` 的命名不能被解释成全空间证明。低命中和近似向量警告仍如实保留，未调阈值消除。

`content-calibration.json` 记录首轮发布前七个人物向量的编辑校准及理由，原 Engine 和诊断阈值未改变。校准不是从用户答案猜性别，不把模型平衡当作心理学效度或真实用户指标。

`simulator/*.simulation.json` 含分布、偏好差异、题目贡献、路径、分支与诊断；`*.engine-examples.json` 含可重放完整回答。最新全量单元/Simulator 日志为 `logs/unit-and-simulator-final-01.log`（414 passed、1 export-only skipped）。

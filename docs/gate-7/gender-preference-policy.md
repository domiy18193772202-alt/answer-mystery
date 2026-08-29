# Gate 7：显式人物性别偏好

## 不变量

不从任何答案推测用户性别。偏好表示希望看到哪种人物呈现，不表示用户身份。输入只允许 `unrestricted`、`preferMale`、`preferFemale`，默认不限。

开始前可选择；开始后固定到本次 attempt。应用服务不接受中途修改，数据库新增的 trigger 也拒绝更新已固定的 preference。旧 attempt 的 NULL 按不限处理，旧记录无需回填。

## 选择顺序

1. 完整 TypedResponse 进入同一 Engine，产生完整 raw ranking。
2. 原始每个角色的 distance、similarity 和向量不变。
3. 不限时选择 raw top-1；明确偏好时，按原始顺序选择具备该资格的第一个角色。
4. 没有候选时回退 raw top-1 并记录诊断，不伪造候选或修改分数。
5. 结果保存完整原始排名与 `selectedRawRank`，Client 可展开查看。

此逻辑位于 `packages/personality-engine/src/gender-preference.ts`，不调用评分函数。相似/差异证据随后针对实际选中人物计算。

## 候选覆盖

| 世界     | 男性资格 | 女性资格 | 不适用 |
| -------- | -------: | -------: | -----: |
| 三国     |       18 |        6 |      0 |
| 山海经   |        0 |        0 |     24 |
| 西游     |       17 |        7 |      0 |
| 王者荣耀 |       12 |       12 |      0 |
| 末日     |        8 |        8 |      0 |
| 希腊神话 |       12 |       12 |      0 |

启用偏好的世界每侧最低六个明确候选。低于覆盖阈值时 publication 验证阻断；运行时另有不足/缺失诊断，用于兼容边缘情况。山海经明确 `notApplicable`，页面不提供人类性别选项。

## 验证

专项测试比较不同 preference 下原始 ranking 与 distance，检查显式偏好、缺失候选回退、不适用模式、持久化和不可改写。Simulator 分别记录不限、男性、女性的合成分布。

本地浏览器三国实例：原始第一为孙权，女性偏好选中原始第三的辛宪英；分数与完整原始名单可见。这是合成测试证据，不是真实用户数据。详见最终 browser 与 database 证据。

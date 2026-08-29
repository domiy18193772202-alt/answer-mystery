# Gate 7 实现结构与保护区

> 内部检查点，非最终验收。浏览器 URL policy 阻塞剩余实测；没有生成最终 Review ZIP，也未标记 READY。

## 调用链

Content Pack → schema validation → dry run / conflict / idempotency → application transaction → normalized PostgreSQL → AuditLog → explicit publication → immutable versions → generic Client runtime。

| 层               | 本轮能力                                                                        | 保护方式                                             |
| ---------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Domain / Schemas | WorldExperienceSpec、QuestionPresentation、CharacterProfile、显式偏好、素材来源 | 严格校验、旧字段可空、发布后冻结                     |
| Engine adapter   | 滑杆、排序、分配完整信号及理论上下界                                            | 原 `engine.ts` weighted RMS、距离、tie-break 未修改  |
| Application      | 分支呈现/状态重放、真实匹配证据、偏好选择、只读预览                             | 先原始全 ranking 后偏好；不以 AI 选最终人物          |
| Database         | 7 nullable columns、1 preference guard、扩展题型约束                            | 0 新表；旧结果与 publication 不重写                  |
| Studio           | 编辑世界/题型/档案/视觉/来源，CAS 与审计，Simulator 与 Client preview           | 能生产相同能力；来源变更新增版本；预览无用户业务写入 |
| Client           | 通用题型控件、同一 Reveal/Result 业务组件、历史人物图鉴                         | 不复制六套业务页面；不 import 136 人物全量内容包     |

## 历史与身份

当前六世界使用新测试 ID。王者为新 `world.honor-of-kings`；江湖保持 `world.jianghu`。旧 publication 可按版本读取；已有 ResultSnapshot 冻结人物档案、图片、分数、证据和版本绑定。Claim 不新增伪造探索，不改变答案/结果。Stage Profile 仅累积全局八维。

## 关键代码

`packages/personality-engine/src/typed-responses.ts`、`gender-preference.ts`；`packages/application/src/runtime-experience.ts`、`studio-experience-preview.ts`、`world-experience-simulator.ts`；`apps/client/app/_components/test/typed-question-input.tsx`；`apps/client/app/_components/result/character-result-details.tsx`；`apps/studio/app/_components/world-experience-fields.tsx`、`world-experience-preview.tsx`。

原 Engine 文件的 diff 为零；Gate 0–6 的全量单元与集成仍参与验证。后续人工审阅应聚焦内容语义、图像差异和动态体验，不把文件数量视为完成标准。

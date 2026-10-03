# Phase1B 运行依赖清理

| 分类                    | 对象                                                                                                                 | 本轮结果                                                                                                                                                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A：正式 DB 替代         | 用户号、等级、售卖方案、会员状态/历史、客服会话/消息/备注/转交、退款流程、对账批次、渠道运营状态、提交核对队列、审计 | 查询与事务来自正式 PostgreSQL 表和既有规范模型。保留 server-side RBAC、白名单、幂等、revision 与 append-only 历史。                                                                                                      |
| B：纯 UI / 本地评审辅助 | 内容的 WorldExperiencePreview；开发岗位切换；名称中保留 preview 的组件和 CSS class                                   | WorldExperiencePreview 是已有草稿内容体验工具，不承担会员/客服/财务事实。岗位切换只在 development + LOCAL_REVIEW + 指定 loopback disposable DB 开启，并创建既有正式管理员会话。组件旧文件名不构成 preview storage 依赖。 |
| C：安全移除运行代码     | `_server/local-preview.ts`、`local-preview-contract.ts`、`api/studio/local-preview/route.ts`                         | 三个旧 JSON backend/contract/API 文件移除。Studio 启动清除 STUDIO_PREVIEW_STATE_PATH 和旧启用 flag；生产配置继续拒绝旧 preview flag，避免错误开启。                                                                      |
| 证据保留                | Phase1A/1B review、旧浏览器收据、工作树外 state.json、旧准备/验证脚本                                                | 字节保留，不导入模拟成功记录，不作为新应用运行依赖；旧证据脚本不作为 Phase1C verification 入口。                                                                                                                         |

PREVIEW_RUNTIME_DEPENDENCY_REMAINING_COUNT=0。搜索 DTO 中 previewOnly=false 是保留的兼容字段，不表示文件状态。所有不存在的数据显示空状态；原有本地订单仍为 CREATED、支付为 mock/PENDING，不能证明收款或允许退款。退款渠道回执状态测试只在自动删除的 scratch DB 使用测试 verifier，评审应用不装配该 verifier。

格式检查沿用“锁定证据保留字节”策略，明确排除旧 Phase1A/1B 证据、0016 历史 snapshot、Gate14A 既有 IA 文档及不可重采的 Phase1C BASELINE.json；没有将实现源码或测试排除。ESLint 为已有 review verify-boundaries.mjs 正确声明 Node globals，没有关闭规则、跳过测试或修改旧证据。

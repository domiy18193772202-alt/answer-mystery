# Privacy and Data Lifecycle

本文件是 `ENGINEERING_POLICY`，不是法律意见。每个保留期限、数据主体请求流程、备份删除窗口和账本义务都标为 `LEGAL_CONFIRMATION_REQUIRED`。

## 删除分类

| 分类                      | 当前工程策略                                                                                                                                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A 必须删除的体验/个人数据 | answers、attempts、ResultSnapshots、profile checkpoints/sources、timeline 数据源、share links、analytics、referral、claim records、claimed guest identity/credential、auth sessions、local mock credentials |
| B 必须失效/去标识         | WeChat identity 禁用，provider subject 替换为由内部 identity ID 派生的删除标记；全部 entitlement 撤销，未支付 order 取消；user 变为 deleted tombstone                                                       |
| C 暂保但需去标识/最小化   | completed/cancelled order、payment audit、reward ledger 的 opaque deleted-user 关联和最小 deletion receipt；目的与期限必须由法务/财务确认                                                                   |
| D 无个人内容的系统记录    | schema migration、聚合运维指标、无用户 payload 的部署/配置版本记录                                                                                                                                          |
| E 外部或备份残留          | 备份、未来 provider/日志/共享 store 中的副本；必须有短期受控窗口和重放删除/撤销机制，具体天数未定义                                                                                                         |

正常 ResultSnapshot 的“不可变”指业务写路径不可覆盖，不表示账号注销时永远不得删除。数据库只给 transaction-local、特定 user 的删除例外；其他用户及正常路径仍受 trigger 保护。

## 产品文案

用户界面只使用“注销账号”“清除本机记录”“退出登录”“解绑微信”等普通中文；不展示 userId、identity mapping、repository、foreign key 或 cascade。注销说明强调不可逆和所有设备退出；LOCAL_REVIEW 明确只影响当前设备。

## 备份边界

在线删除完成后，备份中的旧副本可能在尚待批准的短期保留窗口内存在。恢复旧备份必须重放删除/撤销控制，不能静默恢复旧微信身份、人格历史或撤销资产。没有在本 Gate 承诺固定天数。

## Data export

`DATA_EXPORT_READINESS=DESIGN_REQUIRED`。当前产品包含账号、答题、结果和阶段画像，是否在正式上线前提供用户导出、导出范围/格式、身份复核和交付安全均需产品与法务决定。本 Gate 未扩张为大型导出系统。

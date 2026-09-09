# Account Lifecycle

## 状态模型

领域契约定义 `ACCOUNT_ACTIVE`、`ACCOUNT_DELETION_REQUESTED`、`ACCOUNT_DELETION_PENDING`、`ACCOUNT_DELETED`。数据库用户状态对应 `active`、`deletion_requested`、`deletion_pending`、`deleted`；同步事务会依次经过请求、处理中、完成，失败则整个事务回滚，不留下半完成历史。

## 四种操作不可混用

| 操作         | 当前行为                                                    | 数据范围                 |
| ------------ | ----------------------------------------------------------- | ------------------------ |
| 退出登录     | 结束当前设备登录；不删除账号历史                            | 单个会话                 |
| 解绑微信     | 当前微信是唯一正式登录因子，独立解绑明确拒绝                | 无变更，提示必须注销账号 |
| 注销账号     | 服务端会话权威决定账号；删除/去标识关联数据并让全部会话失效 | 当前正式账号             |
| 清除本机记录 | 只在 LOCAL_REVIEW 清理设备本地审查存储                      | 当前设备，不调用正式删除 |

## 删除后重新登录

旧 provider subject 被移除并替换为不可逆的删除标记；旧身份行禁用。相同微信 subject 之后重新完成 `wx.login` 时创建新账号，不恢复旧 attempt、ResultSnapshot 或 Stage Profile 历史。该行为已有应用层测试。

## 正常历史边界

正常用户的 ResultSnapshot/profile/history 仍禁止覆盖或删除。只有账户删除事务设置 transaction-local 删除用户标识后，数据库 trigger 才允许删除该用户拥有的冻结记录；User B 与普通写路径继续受原不可变约束保护。

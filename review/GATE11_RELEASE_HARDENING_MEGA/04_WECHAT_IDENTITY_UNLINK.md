# WeChat Identity Unlink

当前正式账号只有微信这一种登录因子。若允许先解绑再保留账号，会让数据失去可验证入口，也会使后续重新绑定的所有权不明确。因此产品/服务层选择：

`WECHAT_IDENTITY_UNLINK=FAIL_CLOSED_REQUIRES_ACCOUNT_DELETION`

`POST /api/miniapp/account/wechat-unlink` 与删除接口一样验证小程序请求、server-side session authority、512-byte exact body、幂等键和独立限流桶；验证通过后固定返回非重试型冲突 `wechat_unlink_requires_account_deletion`。它不会禁用身份、不会撤销会话、不会转移历史，也不会产生“似乎解绑了一半”的状态。

`POST_UNLINK_LOGIN_POLICY=NOT_APPLICABLE_OPERATION_REJECTED`。如果未来新增独立且已验证的替代登录因子，应另开 Gate 重新设计 re-auth、session revocation、ownership 与 rebinding；不能放宽当前 guard。

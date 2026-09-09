# Session Revocation

## 覆盖面

- Guest credential：guest history 被 claim 后沿用既有撤销/转移语义；账户删除会删除归属于已 claim anonymous identity 的 guest credentials。
- Authenticated opaque session：账户删除先统计并标记所有未撤销会话，再删除该账号全部 session rows。
- WeChat-linked session：同一用户由多次微信登录产生的所有 session 均一并失效，不限于发起删除的设备。
- Local mock credential：随删除身份一并删除；正式环境本就禁止 mock authority。

## 删除后的访问

旧 token 不能再解析为 principal，因此 timeline、profile、result、account operations 等需要 authority 的路径返回未授权。唯一窄例外是同一旧 token hash + 同一幂等键读取已完成删除收据；该查询不恢复 session，也不返回历史或身份映射。

## 解绑与 security reset

独立解绑在当前产品被拒绝，因此不会虚假声明解绑后的 revocation。已有 repository 支持单会话撤销，可作为 future security reset 的底层能力；本 Gate 没有新造一个未经产品定义的安全重置 UI。完整的跨设备安全重置策略仍需独立产品需求。

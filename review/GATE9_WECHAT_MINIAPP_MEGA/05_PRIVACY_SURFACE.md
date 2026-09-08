# Privacy Surface

## 当前实际数据面

| 模式/时机           | 实际数据                                             | 目的                                             | 位置                                                                       |
| ------------------- | ---------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------- |
| `LOCAL_REVIEW` 答题 | 回答、typed response、进度、时间、历史、固定预览结果 | 恢复答题并审查完整流程                           | Taro 本机 storage：`answer-mystery.gate9.local-review.v1`；不出设备        |
| 联网 guest-first    | 随机 session token、随机 client subject              | 维持匿名记录与限流边界                           | 本机 storage；header 发送给 Answer Mystery API，不使用浏览器 cookie        |
| 联网答题            | 测试、回答、attempt、结果、历史/画像所需记录         | 唯一后端匹配、不可变历史、时间线和 Stage Profile | Answer Mystery 服务端 persistence；本轮自动 route 测试为 memory repository |
| 用户主动连接微信    | `wx.login()` 一次性 code                             | 未来在服务端换身份并认领 guest history           | 仅发给 server exchange；本 Gate 未配置真实交换                             |

## 未申请/未调用

- 手机号、定位、通讯录
- 相册、摄像头、麦克风
- 运动数据
- 昵称/头像授权
- 支付、提现、实名或税务信息

上述权限不是测试前置条件。静态 privileged API 扫描没有发现这些调用。

## 分享最小化

分享构造器只产生品牌化标题和 `/pages/world/index?slug=<public-world-slug>`。本地固定预览甚至不分享人物名和一句话结果。分享中没有：

- 题目答案或回答轨迹
- 完整人格/阶段画像
- 用户账号或微信身份数据
- guest token、client subject、attempt/result 内部 ID

## 密钥与传输

- AppSecret 不在客户端源码、项目配置、local storage 或 weapp 产物中。
- `WECHAT_DEV` 只允许 HTTPS，或开发者工具 loopback HTTP。
- `PRODUCTION_FUTURE` 只允许正式非 loopback HTTPS origin。
- 小程序不直连 PostgreSQL。
- 当前 `touristappid` 是官方游客占位，不是声称可用于正式登录的 AppID。

## 对用户的真实承诺

本地模式只承诺当前设备内保留，清除小程序数据会消失。真实微信身份未配置时 UI 明确说明；不会把本地 fixture、mock 身份或开发能量描述成线上服务或生产收入。

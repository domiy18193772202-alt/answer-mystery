# Gate 9 微信隐私最小化清单

## 当前实际收集与保存

| 环境/时机                                         | 数据                                                 | 原因                                                   | 保存位置与生命周期                                                                                          |
| ------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `LOCAL_REVIEW` 答题                               | 题目选择、题型响应、测试进度、完成时间、固定预览结果 | 恢复进度、展示历史/时间线并验证完整流程                | 微信/Taro 本机 storage 的 `answer-mystery.gate9.local-review.v1`；清除小程序数据后消失，不发送到服务器      |
| `WECHAT_DEV` / `PRODUCTION_FUTURE` 首次受保护请求 | 随机游客 session token、随机 client subject          | 让未注册用户安全继续同一访客记录，并用于请求边界/限流  | token 与 subject 保存在本机 storage；token 通过 `Authorization: Guest ...` header 发送，不使用浏览器 cookie |
| 联网答题                                          | 测试 ID、题目回答、进度、结果与历史记录              | 使用现有后端执行唯一匹配逻辑、保存不可变结果并提供回看 | Answer Mystery 后端；本轮自动测试用内存 repository，未来配置环境使用既有服务端持久层                        |
| 用户主动点“连接微信并保存记录”                    | `wx.login()` 返回的一次性 code                       | 交给服务器换取微信身份并认领游客历史                   | code 只发送给服务端交换端点；本 Gate 未配置真实 AppID/AppSecret，返回 `NOT_CONFIGURED`，不伪造登录成功      |

本 Gate 不把回答、完整阶段画像、账号信息、session token 或内部 attempt ID 放进分享标题、路径或 timeline query。

## 当前未申请、未调用的微信权限

- 手机号
- 定位
- 通讯录
- 相册
- 摄像头
- 麦克风
- 运动数据
- 微信昵称与头像授权
- 支付、提现或实名信息

静态扫描未发现上述 privileged API；核心流程也不需要这些能力。微信昵称/头像不是开始测试的前置条件，游客可完成全部题目并查看完整免费基础结果。

## 网络与密钥边界

- 小程序只通过 `Taro.request` 调用显式 base URL；不直连数据库。
- `WECHAT_DEV` 仅接受 HTTPS，或开发者工具中的 localhost/loopback HTTP。
- `PRODUCTION_FUTURE` 只接受非 loopback HTTPS origin。
- AppSecret 只能由未来服务器配置，不进入源码、`project.config.json` 或构建产物。
- 当前 `project.config.json` 使用官方游客占位 `touristappid`，不是虚构的真实 AppID。

## 用户可见说明

`LOCAL_REVIEW` 页面明确说明“本机审查模式”“固定版式预览”“不代表真实匹配服务”；“我的”明确说明当前不需要手机号、位置、通讯录或支付信息。

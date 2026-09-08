# 微信开发者工具打开步骤

1. 在仓库根目录执行 `pnpm --filter @answer-mystery/wechat-miniapp build:weapp`。
2. 打开微信开发者工具，导入目录 `apps/wechat-miniapp`。该目录的 `project.config.json` 已把 `miniprogramRoot` 指向 `./dist`。
3. 本地审查可保留 `touristappid`；需要真微信联调时，在开发者工具里换成你自己的 AppID 或合法测试 AppID。不要把 AppSecret 写进客户端或项目配置。
4. 当前环境的开发者工具“服务端口”关闭，因此 CLI 自动打开不可用。如你希望使用 CLI，可在开发者工具“设置 → 安全设置”中自行开启服务端口；本轮未替你改变此安全设置。
5. 编译后依次人工检查：首页、六世界、题目、结果、我的、时间线、阶段画像、再测、分享、空状态和错误状态。

当前构建默认为 `LOCAL_REVIEW`，可以离线走完产品流程，但固定结果仅用于版式与交互审查。真实登录和线上 API 需要后续服务器域名、AppID 与仅服务端持有的 AppSecret。

```text
WECHAT_DEVTOOLS_AUTOMATION=UNAVAILABLE
WECHAT_DEVTOOLS_REVIEW=UNAVAILABLE_SERVICE_PORT_DISABLED
```

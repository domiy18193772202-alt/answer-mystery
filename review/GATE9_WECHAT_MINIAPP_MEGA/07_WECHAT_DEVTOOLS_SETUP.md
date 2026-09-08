# WeChat DevTools Setup

## 用户真正需要的步骤

1. 在仓库根执行：`pnpm --filter @answer-mystery/wechat-miniapp build:weapp`。
2. 打开微信开发者工具，导入 `D:\Projects2\answer-mystery-worktrees\gate9-wechat-miniapp\apps\wechat-miniapp`。
3. `project.config.json` 已设置 `miniprogramRoot: "./dist"`，无需选择 `dist` 作为单独项目。
4. 本地流程审查可保留 `touristappid`。要做真实微信身份联调，请在开发者工具中使用你自己的 AppID 或合法测试 AppID。
5. AppSecret 只配置在未来服务器环境中，绝不能写进客户端仓库或 `project.config.json`。

## 当前自动化事实

- 检测到微信开发者工具安装在 `D:\Program Files (x86)\Tencent\微信web开发者工具`。
- 安装版本证据：uninstall metadata `2.02.2607171`；主程序 product version `2.02.0`。
- `cli.bat open --project ...` 返回“服务端口已关闭”信息，因此无法从当前 Codex 环境驱动模拟器或采集微信预览证据。
- 本轮没有更改开发者工具“安全设置”。如用户希望 CLI 可用，可自行在“设置 → 安全设置 → 服务端口”开启。

```text
WECHAT_DEVTOOLS_AUTOMATION=UNAVAILABLE
WECHAT_DEVTOOLS_REVIEW=UNAVAILABLE_SERVICE_PORT_DISABLED
```

这不是代码 Gate 的失败：weapp build、output integrity、project config、API/pure tests 和静态页面产物检查均独立完成。它仍意味着不能声称“微信模拟器 PASS”或“真机 PASS”。

## 构建模式

默认构建是 `LOCAL_REVIEW`：无需服务器即可完整走流程，但结果是明确标注的固定版式预览。联网开发需显式设置：

```powershell
$env:ANSWER_MYSTERY_MINIAPP_ENV='WECHAT_DEV'
$env:ANSWER_MYSTERY_API_BASE_URL='https://你的开发服务域名'
pnpm --filter @answer-mystery/wechat-miniapp build:weapp
```

只在微信开发者工具本机联调时允许 loopback HTTP。正式未来模式必须使用非 loopback HTTPS origin。

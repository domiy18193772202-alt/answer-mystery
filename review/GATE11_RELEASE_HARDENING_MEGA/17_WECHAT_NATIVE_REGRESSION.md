# WeChat Developer Tools Native Regression

状态：`PASS_DEVTOOLS_320_390`，证据类型 `WECHAT_DEVTOOLS_NATIVE_SIMULATOR`，不等于实体真机验收。

## 环境

微信开发者工具 `2.02.2607171`，SDK `3.17.2`，官方 `miniprogram-automator@0.12.1` 通过已打开的 DevTools endpoint 操作编译后的 `apps/wechat-miniapp/dist`。临时依赖 runtime、DevTools 项目和 9425/9430 监听在取证后关闭/删除；设备配置恢复到原 390 profile。

## LOCAL_REVIEW 完整 smoke

320（iPhone 5 模拟）与 390（iPhone 12/13 Pro 模拟）均自动执行 HOME、WORLD、QUESTION、18 题、RESULT、MINE、LOCAL REVIEW CLEAR DATA。两份 receipt 均为 result PASS、answeredQuestions=18、exceptions=[]、consoleMessages=[]、所有 vConsole selectors=false；账号页 actionText 精确为“清除本机审查记录”。

## 正式账号入口 smoke

WECHAT_DEV 构建在 320/390 均打开 `package-profile/pages/account/index`，receipt 均为 PASS、exceptions=[]、consoleMessages=[]、vConsole=false；actionText 精确为“申请注销账号”。构建中没有 Gate 7 local-review asset 文件。

## 人工目视复核

已查看 320/390 的正式账号页、LOCAL_REVIEW 清除页和 MINE 页：无横向溢出，主要按钮完整，四种操作说明可读，正式注销与本机清除不会混淆。滚动页面在首屏以下保留正常内容，不以截图裁切冒充元素缺失。

证据目录：

- `native-screenshots/local-width-320/`
- `native-screenshots/local-width-390/`
- `native-screenshots/formal-width-320/`
- `native-screenshots/formal-width-390/`

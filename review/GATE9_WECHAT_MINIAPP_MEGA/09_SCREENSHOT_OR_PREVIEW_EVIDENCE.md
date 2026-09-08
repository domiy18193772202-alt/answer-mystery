# Screenshot or Preview Evidence

## 证据结论

本轮有真实本地运行时视觉/交互走查和真实 weapp 静态产物，但没有可自动化的微信开发者工具模拟器或真机截图。因此本目录不放伪装成微信证据的 PNG。

```text
LOCAL_H5_RUNTIME_REVIEW=PASS_AUXILIARY_EVIDENCE
WEAPP_STATIC_OUTPUT_REVIEW=PASS
WECHAT_DEVTOOLS_AUTOMATION=UNAVAILABLE
WECHAT_SIMULATOR_SCREENSHOTS=NOT_CAPTURED
REAL_DEVICE_REVIEW=PENDING
```

## 本地运行时走查

使用 Taro 的 H5 辅助构建启动本地静态服务，并通过浏览器 UI 自动化实际点击页面。H5 不是产品交付目标，只用于发现响应式和状态同步问题。

### 375px

- 首页显示 6 个世界卡片。
- `scrollWidth=clientWidth=375`，无横向溢出。
- 世界介绍页无横向溢出。
- 第一题作答 → 下一题 → 返回第一题：选中答案仍在。

### 320px

- 首页、世界、问题和结果页无横向溢出。
- 选中/禁用文字对比度正常。
- 回到已答第一题后，选项选中且“继续”可用。
- 完整自动填写三国 18 题：第 3/9/16 题使用 ranking，第 5/12 题使用 allocation，其余使用 choice；最终抵达 `local-review-1` 结果页。
- 结果页显示本地审查披露、3 条原因、3 条差异、人物档案和 3 位相关人物。
- 结果保存到本机后，“我的”出现 1 条历史；时间线出现 1 条事件。
- 本地 Stage Profile 没有伪造聚合结果，而是显示真实空态。

## 走查驱动的修复

1. 修复返回已答题目时父级 draft 未水合，导致“继续”按钮错误禁用。
2. 修复 H5/Taro disabled 默认颜色覆盖选中项文字。
3. 将过宽的 `[disabled]` CSS 改为明确 `control--disabled`，避免误伤 custom elements。
4. 为 draft 恢复增加自动回归测试。

## weapp 静态产物核对

- 38 个文件，7 个页面产物齐全。
- app config、WXML/WXSS/JS/JSON 输出存在。
- 仅首页/我的两个 tab。
- 页面产物无 `<web-view>`/WebView。
- 主包 757016 bytes；图片 0 bytes。

## 为什么没有微信截图

微信开发者工具存在，但 CLI 返回服务端口关闭。按安全边界，本轮没有替用户打开“安全设置 → 服务端口”，也没有直接修改开发者工具配置文件。故真实微信模拟器、字体缩放、返回手势、暗色模式与设备差异仍需人工检查。

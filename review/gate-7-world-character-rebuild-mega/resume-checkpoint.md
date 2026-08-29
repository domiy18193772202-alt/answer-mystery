# Gate 7 续跑检查点

状态：**BLOCKED_BY_BROWSER_URL_POLICY**。仍是一个 MEGA Gate，没有新小 Gate、没有 commit/push/deploy，也没有最终 ZIP。

## 先读

`verification.md`、`browser-policy-blocker.json`、`browser-evidence.md`、`screenshot-manifest.json`，以及 `preexisting/preexisting-dirty-baseline.json`。两个 CSS SHA256 必须保持原值，已有补丁和证据不能覆盖。

## 已完成且不要重做

输入完整阅读（3 MD、89 页 PPTX 与 notes、12 refs）；新结构与全局/局部维度；六题型 adapter；100 题 / 136 完整人物 / 136 独立图；新王者与旧江湖保留；偏好后置且原 ranking 不变；分支状态持久化；Studio 编辑/预览/来源版本；数据库 migration 与历史验证；60k Simulator；当前单元、全量集成和两个产品构建通过。

## 执行顺序

恢复允许的 browser capability 后，不绕过 URL policy。重启 task-owned loopback dev servers（3100 Client、3101 Studio），使用保留的本地合成 PostgreSQL 55435，不重置库、不删除已完成结果。`logs/start-review-server.ps1 -ReviewApp client` 与 `-ReviewApp studio` 分别提供经过端口/baseline 检查的本地 mock 启动配置，不能连接真实 Auth/Payment。

先补末日 Q8 的文字边界并通过应用服务新 publication 保留旧版，然后完成 HOK / Afterlight 浏览器旅程及 Studio / Commerce 验证。最后采集 12 人物 × Desktop/Mobile × Reveal/Result 共 48 张，逐张看图，检查全结果、裁切、焦点、Reduced Motion、console、溢出与图片加载。

23 张已有截图都是中间 evidence；其中两张明确不是文件名暗示的状态。不要把它们算成最终矩阵，也不要改图生成假的浏览器截图。

最后检查格式债务界限，重新验证 hash/staged/HEAD 与受影响测试，更新所有报告。只在全部完成后生成唯一 ZIP，包含足够源码、migration/content、日志、图像、manifest、SHA256 和实际反解逐项校验。不要在浏览器未复核时生成最终包。

## 工作环境

产品 dev servers 已在此次阻塞收口时停止，避免无人验收期间保持 mock 入口运行。Docker 本地 review 库保留。为构建比较创建的 baseline exports 仅在忽略目录 `node_modules/.gate7-baseline-build`、`apps/client/.next/gate7-baseline-build`、`coverage/gate7-baseline-build`，不属于交付源码，不能打包。首两次测量目录问题日志保留；第三次 baseline 完整构建通过。

Workspace 包在 node_modules 中是物理副本，不是可靠 link。修改 packages 后执行既有 `logs/sync-workspaces.ps1`，再重新启动 Next，避免使用陈旧运行副本。代码、内容和实际文件状态以当前仓库为准，不从上一轮成功推断下一轮也成功。

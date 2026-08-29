答案秘境 Gate 7 · ChatGPT 接管续跑包

用途：
- 不重做 Gate 7 主体。
- 保留现有工作树，不 reset / restore / stash / commit。
- 更新 stale source/screenshot manifest。
- 使用本机保留的 synthetic PostgreSQL + Studio read-only Engine preview + 正式 Client 组件，自动重跑完整 48/48 人物 Reveal/Result 矩阵。
- 追加 Reduced Motion、原生 Escape、Studio / Commerce UI、console 证据。
- 运行完成后自动在桌面生成 ANSWER_MYSTERY_GATE7_CHATGPT_BROWSER_RETURN_时间戳.zip。

执行：
1. 解压本 ZIP 到任意临时目录，例如桌面。
2. PowerShell：
   cd <解压目录>
   .\APPLY_AND_RUN_CHATGPT_GATE7.ps1
3. 完成后把桌面的 ANSWER_MYSTERY_GATE7_CHATGPT_BROWSER_RETURN_*.zip 发回 ChatGPT。

边界：
- 不修改真实线上数据。
- 不创建/重置数据库；若原 Gate 7 Docker review DB 只是停止，脚本只尝试启动原容器。
- 不 commit / push / deploy。
- 浏览器使用本机 Edge/Chrome 的 headless CDP，仅访问 localhost 3100/3101。

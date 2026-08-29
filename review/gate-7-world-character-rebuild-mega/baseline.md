# Gate 7 基线与已有修改保护

> 内部检查点，非最终验收。浏览器 URL policy 阻塞剩余实测；没有生成最终 Review ZIP，也未标记 READY。

正式仓库：`D:\Projects2\answer-mystery`。正式 baseline 与当前 HEAD 均为 `d3a8b660c7e989b79c301930af4303af4d1448a6`；commit count 14；分支 `codex/v1-gate7-world-character-rebuild`；staged 0。未执行 commit、push、deploy、stash、reset、checkout、restore、clean 或临时提交。

## A. Gate 7 开始前已存在的 CSS 状态

`PREEXISTING_DIRTY_BASELINE=YES`。用户明确放宽 clean-worktree 门禁，并授权保留已有修改创建 Gate 7 分支。此授权不改变正式 baseline commit。

| 文件                                  | 原始及当前 SHA256                                                |
| ------------------------------------- | ---------------------------------------------------------------- |
| apps/client/app/styles/pages.css      | E2A972813AB39994151698180CF269D9A2A6A2D6E0DDD870C07AC20A2C3706E4 |
| apps/client/app/styles/responsive.css | A33F617D9955BED5D5B5A7D48AF5859EDC6E6C04AE1B4D13748ABEFE242A24A6 |

原始 `git diff -- apps/client/app/styles/pages.css apps/client/app/styles/responsive.css` 实际输出为 0 字节；其 SHA256 为标准空文件哈希。Git 状态仍将两文件列为 M，因此未擅自归一化、清理索引或恢复文件。保存了原始命令、完整文件字节、baseline blob 与字节分析，不虚构不存在的文本差异。

证据：`preexisting/preexisting-dirty-baseline.json`、`preexisting/preexisting-dirty-baseline.patch`、`preexisting/preexisting-byte-analysis.json`。这两项既有状态不冒充 Gate 7 新实现。

## B. Gate 7 新增变化

本轮没有继续修改上述两份 CSS；样式增量位于 `apps/client/app/styles/gate-7.css`，通过既有 globals 入口引入。功能增量、内容、素材、migration、测试与文档由 source manifest 独立列出。

## 输入与执行范围

工单、ZIP 中三份 Markdown、89 页 PPTX 文本与 notes、12 个参考图均在此前执行中完成读取。原文副本和 SHA256 位于 `inputs/`。附文中的说明不被当作新增外部账户、生产、支付或提交授权。

所有 DB 与账号均为本地合成验证。正式 PostgreSQL review 库为 `127.0.0.1:55435/answer_mystery_gate7_test`；测试另建带随机后缀的临时数据库，不清空持久 review 库。

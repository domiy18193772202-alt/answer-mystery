# 可访问性与键盘状态

> 内部检查点，非最终验收。浏览器 URL policy 阻塞剩余实测；没有生成最终 Review ZIP，也未标记 READY。

## 已实现和已验证部分

typed controls 使用匹配的 group/radiogroup 语义；排序有上移/下移可读标签；slider 有 value/min/max/step 与显示值；allocation 显示剩余量且拒绝未分配总量。图片题有等价文字信息。新控件 focus-visible 采用清晰轮廓。

浏览器已实际验证点击/输入、排序保存、资源分配与 slider dirty state：修改已保存的值后继续按钮禁用，重新保存 63 后刷新恢复 63。`press('Enter')` 曾触发排序上移。

## 不得冒充已通过

浏览器自动化的 Tab/Shift+Tab/方向键及 range 原生快捷键未可靠产生默认行为，不能从工具未报错推断原生键盘已通过。range 使用 `.fill()` 验证了真实值与 onInput，但不是硬件方向键证明。

最终 native dialog Escape、焦点陷阱、关闭后焦点返回、所有控件完整 Tab 顺序、320/375 的键盘可操作性，均需在可访问浏览器中补验。Reduced Motion 有源码/测试覆盖，最终浏览器动态状态未完成。不能用静态 CSS 搜索代替运行态 motion 证据。

状态：`NATIVE_KEYBOARD=PARTIAL_PENDING_MANUAL`；`FINAL_BROWSER_A11Y=BLOCKED_BY_URL_POLICY`。工单允许原生键盘无法完全自动化的部分交人工明确复核，但不允许把整个浏览器矩阵省略。

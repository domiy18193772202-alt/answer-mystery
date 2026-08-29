# Gate 7：保护区兼容说明

## 原始算法

`packages/personality-engine/src/engine.ts` 的 weighted RMS 算法未改动。新题型通过独立适配器进入相同 Engine；旧单选适配前后有逐值一致测试。偏好选择发生在完整原始 ranking 之后。

## Publication 与历史

新内容使用新 test ID 和带 `gate7-` 前缀的角色 stableKey，避免与老世界角色发生 ID 冲突。江湖为原 `world.jianghu`，王者为新 `world.honor-of-kings`。旧 publication 继续可按版本绑定读取，不因当前目录隐藏而失去回放能力。

旧 ResultSnapshot 没有 Gate 7 profile 时继续沿用原呈现；已有 snapshot 不能更新。新结果冻结 profile、素材、证据和偏好记录，后续 Draft 修改不影响已完成结果。正在进行的 attempt 使用开始时的 TestVersion/ModelVersion/ResultTemplateVersion。

## Guest Claim 与 Stage Profile

先完成免费结果，再由用户决定是否保存。Claim 保留原答案、结果与分数，不伪造新一次探索。全局八维进入 Stage Profile，世界局部维度不混入跨世界平均。新世界不会让旧图鉴、身份归属或历史条目被替换。

本地浏览器已完成三国 guest → result → claim，以及山海第二世界的完整流程。真实页面显示两次探索、两个世界、每个全局维度两次有效观察；图鉴分别保留辛宪英与九尾狐的实际历史画面。该证据来自合成账号。

## Growth 与 Commerce

Gate 6 referral、energy、reward、checkout、entitlement、analytics 与 HTTP security 集成继续纳入全量回归。只使用既有本地 Mock Auth/Mock Payment 边界；没有真实短信、登录、支付、生产数据或外部商业操作。

## 验证与限制

最终命令、计数、数据库收据、浏览器矩阵和已知风险集中在 `review/gate-7-world-character-rebuild-mega/verification.md`，以最终日志为准。有限 synthetic distribution 不代表真实用户分布；静态视觉与浏览器输入测试不替代最终人工视觉及原生键盘检查。

两份已有 CSS 的原始 patch、SHA256、前后文件和字节分析单独保留。它们不属于 baseline commit，也不算 Gate 7 新实现；本轮样式追加在 `gate-7.css`，未覆盖这两份文件。

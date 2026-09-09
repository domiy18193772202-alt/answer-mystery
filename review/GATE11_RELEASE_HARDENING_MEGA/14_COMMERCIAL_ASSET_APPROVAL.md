# Commercial Asset Approval Workflow

## 当前状态

六个 Gate 7 人物候选图均登记为 `reviewStatus=pending`、`commercialUseApproved=false`；production manifest 为 `[]`。`APPROVED_PRODUCTION_ASSET_COUNT=0`，`UNAPPROVED_PRODUCTION_ASSET_COUNT=6`。本 Gate 没有真实批准任何图片。

## 审批记录要求

每项记录必须含稳定 ID、source、sourcePath、owner、license/source proof reference、sourceReference、reviewStatus、commercialUseApproved、approvedAt、approvedByReference、contentHash 和 HTTPS remoteUrl。只有状态 approved、商业许可 true、批准元数据完整、源 bytes SHA-256 与 pin 一致、remote URL 合法且确定性 manifest 完全相符时，才可进入 production manifest。

仅手改 `commercialUseApproved=true` 不足以上线：缺 owner/proof/批准人/时间/远程地址或 hash 不一致都会失败。当前 `OWNER_STATUS_UNCONFIRMED` / `LEGAL_CONFIRMATION_REQUIRED` 被保留。

## Hash invalidation 与撤销

source bytes 改变会产生 `SOURCE_HASH_CHANGED`，旧批准自动失效并从 manifest 排除。`reviewStatus=revoked` 同样在下一次 manifest build 中排除；测试已覆盖 hash change 和 revoke。

## UI fallback

正式 manifest 为空、图片撤销或 CDN 加载失败时，结果页继续展示完整文字结果与既有视觉 fallback；人物图不参与评分、匹配、ResultSnapshot 或 Stage Profile 计算。WECHAT_DEV/生产向 bundle 已验证不包含 Gate 7 local-review asset bytes。

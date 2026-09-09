# Gate 11 Release Hardening 人工复审入口

本包对应基线 `9a6225bf7987862ac62a407a365b130fce97c1a5`，工作分支 `codex/v1-gate11-release-hardening`。目标是把账户生命周期、多实例防护、迁移、备份恢复、运行 readiness、商业资产审批和真机前置能力交给人工复审；它不是部署、微信审核、ICP备案、支付或法务批准。

## 建议复审顺序

1. 先读 `23_FINAL_RECEIPT.md`，确认技术结果与待办边界。
2. 读 `03_ACCOUNT_DELETION.md`、`06_DELETION_SECURITY.md` 和 `15_PRIVACY_AND_DATA_LIFECYCLE.md`，复核删除权威、跨用户隔离及工程/法务分界。
3. 读 `08_MIGRATION_RUNNER.md`、`10_BACKUP_POLICY.md`、`11_RESTORE_DRILL.md` 和 `13_HEALTH_AND_SHUTDOWN.md`，复核运维边界。
4. 读 `14_COMMERCIAL_ASSET_APPROVAL.md`、`16_REAL_DEVICE_TEST_PLAN.md`、`17_WECHAT_NATIVE_REGRESSION.md`，确认资产仍未获批、开发者工具证据不等于实体真机验收。
5. 以 `21_CHANGED_FILE_MANIFEST.md` 核对范围，以本目录下 `native-screenshots/` 与 `evidence/` 核对证据。

## 状态词

- `PASS`：本地代码、测试或隔离环境证据已通过。
- `PENDING_EXTERNAL_INFRASTRUCTURE`：代码契约存在，但真实共享存储、正式数据库等未配置。
- `LEGAL_CONFIRMATION_REQUIRED`：仅有工程建议，不构成法律结论。
- `PENDING_HUMAN_REVIEW`：本包已准备好，但尚未由人批准。
- `PENDING_REAL_DEVICE_REVIEW`：微信开发者工具已验证，但实体 iPhone/Android 尚未验收。

## 明确未做

未连接正式数据库、未使用真实 AppSecret、未购买域名、未提交 ICP、未提交微信审核、未批准人物图、未接入真实共享限流、未发生真钱、未提交 Git、未推送、未部署。Gate 10 工作树中的既有 ZIP 未删除，Gate 11 工作树也未复制该 ZIP。

# Changed File Manifest

相对于 Gate 9 HEAD `5f553641f3f314658a7e3d0fd19c7c46f494968e`。本清单在 ZIP 创建前记录 69 个工作树文件：24 个 tracked modifications + 9 个新代码/配置/测试文件 + 20 个编号复审文档 + 12 个 native evidence 文件 + 4 个逻辑交付索引。ZIP 自身是这些 review source 的容器，不计入 source-entry 数。

## Tracked modifications (24)

```text
.env.example
apps/client/app/_server/config.ts
apps/client/app/_server/route-support.ts
apps/client/app/_server/runtime.ts
apps/client/app/api/miniapp/_server.ts
apps/client/app/api/miniapp/attempt/answer/route.ts
apps/client/app/api/miniapp/attempt/complete/route.ts
apps/client/app/api/miniapp/attempt/current/route.ts
apps/client/app/api/miniapp/attempt/start/route.ts
apps/client/app/api/miniapp/identity/wechat/exchange/route.ts
apps/client/app/api/miniapp/me/profile/route.ts
apps/client/app/api/miniapp/me/results/[attemptId]/evolution/route.ts
apps/client/app/api/miniapp/me/results/[attemptId]/route.ts
apps/client/app/api/miniapp/share/route.ts
apps/client/next.config.ts
apps/wechat-miniapp/config/index.ts
apps/wechat-miniapp/project.config.json
apps/wechat-miniapp/src/contracts.ts
apps/wechat-miniapp/src/services/api/http-client.ts
apps/wechat-miniapp/src/services/api/http-contract.ts
apps/wechat-miniapp/src/services/api/index.ts
apps/wechat-miniapp/types/global.d.ts
package.json
packages/application/src/rate-limit.ts
```

## New code/config/tests (9)

```text
apps/client/app/_server/production-logging.ts
apps/client/app/_server/wechat-identity.ts
apps/client/app/api/health/live/route.ts
apps/client/app/api/health/ready/route.ts
apps/wechat-miniapp/config/production-assets.json
scripts/gate-10/capture-wechat-native-smoke.mjs
scripts/gate-10/check-production-readiness.mjs
scripts/gate-10/switch-wechat-devtools-device.mjs
tests/gate-10-production-foundation.test.ts
```

## Canonical numbered review documents (20)

```text
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/00_START_HERE.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/01_PRODUCTION_READINESS_AUDIT.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/02_PRODUCTION_ARCHITECTURE.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/03_ENV_AND_SECRET_BOUNDARY.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/04_WECHAT_REAL_IDENTITY.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/05_GUEST_CLAIM_RECONCILIATION.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/06_HTTPS_DOMAIN_ARCHITECTURE.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/07_ICP_AND_CHINA_RELEASE_READINESS.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/08_SUBJECT_AND_SERVICE_CATEGORY.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/09_REMOTE_ASSET_AND_COMMERCIAL_GATE.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/10_PRIVACY_AND_DATA_LIFECYCLE.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/11_SECURITY_HARDENING.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/12_DATABASE_BACKUP_RECOVERY.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/13_WECHAT_RELEASE_CHECKLIST.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/14_TEST_BUILD_SUMMARY.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/15_NATIVE_REGRESSION_EVIDENCE.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/16_DUPLICATE_DEAD_CODE_AUDIT.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/17_CHANGED_FILE_MANIFEST.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/18_EXTERNAL_BLOCKERS.md
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/19_FINAL_RECEIPT.md
```

## Native evidence (12)

```text
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-320/automation-receipt.json
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-320/HOME.png
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-320/MINE.png
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-320/QUESTION.png
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-320/RESULT.png
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-320/WORLD.png
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-390/automation-receipt.json
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-390/HOME.png
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-390/MINE.png
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-390/QUESTION.png
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-390/RESULT.png
review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/native-screenshots/width-390/WORLD.png
```

## Requested logical-name indexes (4)

```text
review/gate-10-china-production-foundation/production-readiness-audit.md
review/gate-10-china-production-foundation/DOMAIN_ARCHITECTURE.md
review/gate-10-china-production-foundation/ICP_AND_DOMAIN_READINESS.md
review/gate-10-china-production-foundation/SUBJECT_AND_CATEGORY_OPTIONS.md
```

## Explicit exclusions

- `apps/wechat-miniapp/dist`、`.next`、`node_modules` 与临时 automator runtime：generated/local，不纳入变更或 ZIP。
- Gate 9 的四个允许本地遗留文件：从未复制进 Gate 10 worktree。
- Gate 8 frozen content/engine/profile/result source：无 diff。
- 真实 secret、数据库 dump、raw network trace、微信 code/openid/session_key：不存在于包中。

最终 ZIP 只包含 `review/GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA/` 的 32 个 source entries（20 docs + 12 evidence）；代码通过本 manifest 和 Git working tree 独立复审。

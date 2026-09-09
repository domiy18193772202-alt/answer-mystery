# Changed File Manifest

清单快照基于最终文档完成后、ZIP 创建前的 `git diff --name-only` 与 `git ls-files --others --exclude-standard`，没有执行内容暂存：

- modified tracked paths：53
- new untracked review inputs：68
- review input total：121
- outer packaging artifact：`review/GATE11_RELEASE_HARDENING_MEGA.zip`，创建后成为第 122 个工作树路径；ZIP 不包含自身。
- staged paths：0

## Root（2）

```text
.env.example
package.json
```

## Client server/runtime/routes（25）

```text
apps/client/app/_server/config.ts
apps/client/app/_server/growth-http.ts
apps/client/app/_server/production-logging.ts
apps/client/app/_server/route-support.ts
apps/client/app/_server/runtime.ts
apps/client/app/_server/wechat-identity.ts
apps/client/app/api/attempt/answer/route.ts
apps/client/app/api/claim/route.ts
apps/client/app/api/guest/session/route.ts
apps/client/app/api/health/ready/route.ts
apps/client/app/api/local-account/login/route.ts
apps/client/app/api/local-account/register/route.ts
apps/client/app/api/miniapp/_server.ts
apps/client/app/api/miniapp/account/delete/route.ts
apps/client/app/api/miniapp/account/wechat-unlink/route.ts
apps/client/app/api/miniapp/attempt/answer/route.ts
apps/client/app/api/miniapp/attempt/complete/route.ts
apps/client/app/api/miniapp/attempt/start/route.ts
apps/client/app/api/miniapp/guest/session/route.ts
apps/client/app/api/miniapp/identity/wechat/exchange/route.ts
apps/client/app/api/miniapp/share/route.ts
apps/client/app/api/payments/mock/callback/route.ts
apps/client/app/api/share/[code]/route.ts
apps/client/app/api/worlds/access/route.ts
apps/client/instrumentation.ts
```

## WeChat Mini Program（12）

```text
apps/wechat-miniapp/config/commercial-asset-approvals.json
apps/wechat-miniapp/src/app.config.ts
apps/wechat-miniapp/src/app.css
apps/wechat-miniapp/src/contracts.ts
apps/wechat-miniapp/src/package-profile/pages/account/index.config.ts
apps/wechat-miniapp/src/package-profile/pages/account/index.tsx
apps/wechat-miniapp/src/pages/mine/index.tsx
apps/wechat-miniapp/src/services/api/http-client.ts
apps/wechat-miniapp/src/services/api/http-contract.ts
apps/wechat-miniapp/src/services/api/local-review.ts
apps/wechat-miniapp/src/services/identity/index.ts
apps/wechat-miniapp/src/services/storage.ts
```

## Application（4）

```text
packages/application/package.json
packages/application/src/account-lifecycle-service.ts
packages/application/src/index.ts
packages/application/src/rate-limit.ts
```

## Database（19）

```text
packages/database/drizzle/0012_gate_11_release_hardening.sql
packages/database/drizzle/meta/_journal.json
packages/database/package.json
packages/database/schema-version.json
packages/database/scripts/check.mjs
packages/database/scripts/migrate-production.mjs
packages/database/scripts/migrate.mjs
packages/database/scripts/migration-dry-run.mjs
packages/database/scripts/migration-status.mjs
packages/database/scripts/migration-support.d.mts
packages/database/scripts/migration-support.mjs
packages/database/src/in-memory-cloud-identity-repositories.ts
packages/database/src/postgres/account-lifecycle-persistence.ts
packages/database/src/postgres/connection.ts
packages/database/src/postgres/growth-connection.ts
packages/database/src/postgres/index.ts
packages/database/src/postgres/schema-version.ts
packages/database/src/postgres/schema.ts
packages/database/src/postgres/studio-connection.ts
```

## Domain（4）

```text
packages/domain/src/cloud-identity/account-lifecycle.ts
packages/domain/src/cloud-identity/contracts.ts
packages/domain/src/cloud-identity/index.ts
packages/domain/src/growth/repositories.ts
```

## Gate scripts（6）

```text
scripts/gate-10/capture-wechat-native-smoke.mjs
scripts/gate-10/check-production-readiness.mjs
scripts/gate-11/commercial-asset-workflow.d.mts
scripts/gate-11/commercial-asset-workflow.mjs
scripts/gate-11/commercial-assets.mjs
scripts/gate-11/restore-drill.mjs
```

## Tests（4）

```text
tests/gate-11-release-hardening.test.ts
tests/integration/gate-11-release-hardening-postgres.integration.test.ts
tests/integration/gate-4-studio-postgres.integration.test.ts
tests/integration/gate-5-multi-world-postgres.integration.test.ts
```

后两项旧集成测试只把最新 schema 断言由 49/38 更新为 50/39；没有改其业务行为。

## Lowercase audit/evidence（2）

```text
review/gate-11-release-hardening/evidence/restore-drill.json
review/gate-11-release-hardening/readiness-audit.md
```

## Human-review package inputs（43）

```text
review/GATE11_RELEASE_HARDENING_MEGA/00_START_HERE.md
review/GATE11_RELEASE_HARDENING_MEGA/01_READINESS_AUDIT.md
review/GATE11_RELEASE_HARDENING_MEGA/02_ACCOUNT_LIFECYCLE.md
review/GATE11_RELEASE_HARDENING_MEGA/03_ACCOUNT_DELETION.md
review/GATE11_RELEASE_HARDENING_MEGA/04_WECHAT_IDENTITY_UNLINK.md
review/GATE11_RELEASE_HARDENING_MEGA/05_SESSION_REVOCATION.md
review/GATE11_RELEASE_HARDENING_MEGA/06_DELETION_SECURITY.md
review/GATE11_RELEASE_HARDENING_MEGA/07_SHARED_RATE_LIMIT.md
review/GATE11_RELEASE_HARDENING_MEGA/08_MIGRATION_RUNNER.md
review/GATE11_RELEASE_HARDENING_MEGA/09_SCHEMA_COMPATIBILITY.md
review/GATE11_RELEASE_HARDENING_MEGA/10_BACKUP_POLICY.md
review/GATE11_RELEASE_HARDENING_MEGA/11_RESTORE_DRILL.md
review/GATE11_RELEASE_HARDENING_MEGA/12_MULTI_INSTANCE_READINESS.md
review/GATE11_RELEASE_HARDENING_MEGA/13_HEALTH_AND_SHUTDOWN.md
review/GATE11_RELEASE_HARDENING_MEGA/14_COMMERCIAL_ASSET_APPROVAL.md
review/GATE11_RELEASE_HARDENING_MEGA/15_PRIVACY_AND_DATA_LIFECYCLE.md
review/GATE11_RELEASE_HARDENING_MEGA/16_REAL_DEVICE_TEST_PLAN.md
review/GATE11_RELEASE_HARDENING_MEGA/17_WECHAT_NATIVE_REGRESSION.md
review/GATE11_RELEASE_HARDENING_MEGA/18_SECURITY_TESTS.md
review/GATE11_RELEASE_HARDENING_MEGA/19_TEST_BUILD_SUMMARY.md
review/GATE11_RELEASE_HARDENING_MEGA/20_DUPLICATE_DEAD_CODE_AUDIT.md
review/GATE11_RELEASE_HARDENING_MEGA/21_CHANGED_FILE_MANIFEST.md
review/GATE11_RELEASE_HARDENING_MEGA/22_EXTERNAL_BLOCKERS.md
review/GATE11_RELEASE_HARDENING_MEGA/23_FINAL_RECEIPT.md
review/GATE11_RELEASE_HARDENING_MEGA/evidence/restore-drill.json
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/formal-width-320/ACCOUNT_DELETE_ENTRY.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/formal-width-320/automation-receipt.json
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/formal-width-390/ACCOUNT_DELETE_ENTRY.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/formal-width-390/automation-receipt.json
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-320/automation-receipt.json
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-320/HOME.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-320/LOCAL_REVIEW_CLEAR_DATA.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-320/MINE.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-320/QUESTION.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-320/RESULT.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-320/WORLD.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-390/automation-receipt.json
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-390/HOME.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-390/LOCAL_REVIEW_CLEAR_DATA.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-390/MINE.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-390/QUESTION.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-390/RESULT.png
review/GATE11_RELEASE_HARDENING_MEGA/native-screenshots/local-width-390/WORLD.png
```

## Explicit exclusions

Gate 10 review ZIP、`node_modules`、Mini Program `dist`/cache、数据库 dump、secret、private config、真实外部配置和无关 raw traces 均不在包内。Gate 7 冻结 review fixture 最终 diff 为 0；没有通过 `git add` 暂存任何内容。

# Changed File Manifest

基线：`50d78cd5b3091fc3ca31584e6618a65730f2e2ef`。以下为 Gate 9 工作树的完整预期变更；没有列出的正式源码不在本 Gate 修改范围内。

## 已有文件修改（8）

- `.gitignore`
- `apps/client/app/_components/result/result-experience-projection.ts`
- `apps/client/app/_lib/dimension-copy.ts`
- `apps/client/package.json`
- `package.json`
- `pnpm-lock.yaml`
- `pnpm-workspace.yaml`
- `tsconfig.json`

两处 Web TypeScript 文件只改为从 `@answer-mystery/presentation` re-export，避免复制展示逻辑。workspace/package/lock/tsconfig 变更用于接入新 app、共享包、Taro 依赖与 Gate 9 命令；`.gitignore` 排除构建和编译缓存。

## 新增 miniapp server boundary（12）

- `apps/client/app/api/miniapp/_server.ts`
- `apps/client/app/api/miniapp/attempt/answer/route.ts`
- `apps/client/app/api/miniapp/attempt/complete/route.ts`
- `apps/client/app/api/miniapp/attempt/current/route.ts`
- `apps/client/app/api/miniapp/attempt/start/route.ts`
- `apps/client/app/api/miniapp/guest/session/route.ts`
- `apps/client/app/api/miniapp/identity/wechat/exchange/route.ts`
- `apps/client/app/api/miniapp/me/profile/route.ts`
- `apps/client/app/api/miniapp/me/results/[attemptId]/evolution/route.ts`
- `apps/client/app/api/miniapp/me/results/[attemptId]/route.ts`
- `apps/client/app/api/miniapp/me/timeline/route.ts`
- `apps/client/app/api/miniapp/share/route.ts`

## 新增 Taro app（41）

- `apps/wechat-miniapp/babel.config.cjs`
- `apps/wechat-miniapp/config/dev.ts`
- `apps/wechat-miniapp/config/index.ts`
- `apps/wechat-miniapp/config/prod.ts`
- `apps/wechat-miniapp/package.json`
- `apps/wechat-miniapp/project.config.json`
- `apps/wechat-miniapp/src/app.config.ts`
- `apps/wechat-miniapp/src/app.css`
- `apps/wechat-miniapp/src/app.tsx`
- `apps/wechat-miniapp/src/components/question-input.tsx`
- `apps/wechat-miniapp/src/components/states.tsx`
- `apps/wechat-miniapp/src/contracts.ts`
- `apps/wechat-miniapp/src/generated/local-review-fixtures.generated.ts`
- `apps/wechat-miniapp/src/index.html`
- `apps/wechat-miniapp/src/lib/display.ts`
- `apps/wechat-miniapp/src/lib/errors.ts`
- `apps/wechat-miniapp/src/lib/navigation.ts`
- `apps/wechat-miniapp/src/lib/world-presentation.ts`
- `apps/wechat-miniapp/src/package-profile/pages/profile/index.config.ts`
- `apps/wechat-miniapp/src/package-profile/pages/profile/index.tsx`
- `apps/wechat-miniapp/src/package-profile/pages/timeline/index.config.ts`
- `apps/wechat-miniapp/src/package-profile/pages/timeline/index.tsx`
- `apps/wechat-miniapp/src/pages/home/index.config.ts`
- `apps/wechat-miniapp/src/pages/home/index.tsx`
- `apps/wechat-miniapp/src/pages/mine/index.config.ts`
- `apps/wechat-miniapp/src/pages/mine/index.tsx`
- `apps/wechat-miniapp/src/pages/result/index.config.ts`
- `apps/wechat-miniapp/src/pages/result/index.tsx`
- `apps/wechat-miniapp/src/pages/test/index.config.ts`
- `apps/wechat-miniapp/src/pages/test/index.tsx`
- `apps/wechat-miniapp/src/pages/world/index.config.ts`
- `apps/wechat-miniapp/src/pages/world/index.tsx`
- `apps/wechat-miniapp/src/services/api/http-client.ts`
- `apps/wechat-miniapp/src/services/api/http-contract.ts`
- `apps/wechat-miniapp/src/services/api/index.ts`
- `apps/wechat-miniapp/src/services/api/local-review.ts`
- `apps/wechat-miniapp/src/services/identity/index.ts`
- `apps/wechat-miniapp/src/services/storage.ts`
- `apps/wechat-miniapp/src/sitemap.json`
- `apps/wechat-miniapp/tsconfig.json`
- `apps/wechat-miniapp/types/global.d.ts`

## 新增共享 presentation（7）

- `packages/presentation/package.json`
- `packages/presentation/src/dimension-copy.ts`
- `packages/presentation/src/index.ts`
- `packages/presentation/src/profile.ts`
- `packages/presentation/src/result-experience.ts`
- `packages/presentation/src/share.ts`
- `packages/presentation/tsconfig.json`

## 新增 Gate 9 验证（3）

- `scripts/gate-9/analyze-weapp-package.mjs`
- `scripts/gate-9/generate-miniapp-local-review.mjs`
- `tests/gate-9-wechat-miniapp.test.ts`

## 新增 review Markdown（16）

- `review/gate-9-wechat-miniapp/reuse-audit.md`
- `review/gate-9-wechat-miniapp/privacy-surface.md`
- `review/gate-9-wechat-miniapp/wechat-devtools-setup.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/00_START_HERE.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/01_ARCHITECTURE.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/02_REUSE_AUDIT.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/03_PRODUCT_FLOW.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/04_API_AND_IDENTITY_BOUNDARY.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/05_PRIVACY_SURFACE.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/06_PACKAGE_SIZE.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/07_WECHAT_DEVTOOLS_SETUP.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/08_TEST_BUILD_SUMMARY.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/09_SCREENSHOT_OR_PREVIEW_EVIDENCE.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/10_EXTERNAL_BLOCKERS.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/11_CHANGED_FILE_MANIFEST.md`
- `review/GATE9_WECHAT_MINIAPP_MEGA/12_FINAL_RECEIPT.md`

另生成 `review/GATE9_WECHAT_MINIAPP_MEGA.zip`，只包含上述编号目录中的 13 个 Markdown 文件。

## 明确排除

- `node_modules/`
- `apps/wechat-miniapp/dist/`
- `apps/wechat-miniapp/dist-h5/`
- `.swc/` 与其他 build cache
- `project.private.config.json`
- 数据库、raw trace、Gate 8 临时 review 文件
- 任何 AppSecret、数据库密码或 private token

## 冻结区

以下路径相对基线均无 diff：

- `packages/personality-engine`
- `packages/domain/src`
- `packages/application/src/anonymous-attempt-service.ts`
- `packages/application/src/stage-profile-service.ts`
- `packages/application/src/stage-profile-v2.ts`
- `packages/application/src/profile-checkpoint-service.ts`
- `packages/database/src`

源变更统计：8 个已有文件修改 + 63 个新增实现/验证文件 = 71 个。加 16 个 review Markdown 与 1 个 ZIP 后，Gate 9 工作树预期共有 88 条未提交状态记录；staged 始终为 0。

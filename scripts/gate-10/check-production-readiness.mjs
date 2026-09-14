import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrationPlan } from '../../packages/database/scripts/migration-support.mjs';
import { inspectCommercialAssetWorkflow } from '../gate-11/commercial-asset-workflow.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const requireExternal = process.argv.includes('--require-external');

function read(relativePath) {
  return readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function filesBelow(relativePath) {
  const absolute = path.join(ROOT, relativePath);
  if (!existsSync(absolute)) return [];
  const entries = [];
  for (const child of readdirSync(absolute)) {
    const candidate = path.join(absolute, child);
    if (statSync(candidate).isDirectory())
      entries.push(...filesBelow(path.relative(ROOT, candidate)));
    else entries.push(candidate);
  }
  return entries;
}

function safeOrigin(value, allowLoopback = false) {
  if (!value) return false;
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const loopback = ['localhost', '127.0.0.1', '::1'].includes(hostname);
    return (
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash &&
      (url.protocol === 'https:' || (allowLoopback && loopback && url.protocol === 'http:')) &&
      (allowLoopback || !loopback)
    );
  } catch {
    return false;
  }
}

function safeProductionPostgres(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return (
      ['postgres:', 'postgresql:'].includes(url.protocol) &&
      !['localhost', '127.0.0.1', '::1'].includes(hostname) &&
      Boolean(url.username && url.password && url.pathname && url.pathname !== '/') &&
      url.searchParams.getAll('sslmode').length === 1 &&
      url.searchParams.get('sslmode') === 'verify-full' &&
      !/replace|example|placeholder|changeme|\.invalid$/i.test(
        `${hostname}\u0000${url.username}\u0000${url.password}`,
      )
    );
  } catch {
    return false;
  }
}

const codeChecks = [];
const operationsChecks = [];
const externalChecks = [];
const code = (name, pass, detail) => codeChecks.push({ name, pass, detail });
const operations = (name, pass, detail) => operationsChecks.push({ name, pass, detail });
const external = (name, pass, detail) => externalChecks.push({ name, pass, detail });

const serverConfig = read('apps/client/app/_server/config.ts');
const miniappConfig = read('apps/wechat-miniapp/config/index.ts');
const projectConfig = JSON.parse(read('apps/wechat-miniapp/project.config.json'));
const appConfig = read('apps/wechat-miniapp/src/app.config.ts');
const assetManifest = JSON.parse(read('apps/wechat-miniapp/config/production-assets.json'));
const webAssetManifest = JSON.parse(read('apps/client/config/production-assets.json'));
const assetWorkflow = inspectCommercialAssetWorkflow(ROOT);
const migration = migrationPlan();
const lifecycleService = read('packages/application/src/account-lifecycle-service.ts');
const lifecyclePersistence = read(
  'packages/database/src/postgres/account-lifecycle-persistence.ts',
);
const rateLimit = read('packages/application/src/rate-limit.ts');
const retention = read('packages/application/src/anonymous-retention-service.ts');
const postgresRateLimit = read('packages/database/src/postgres/rate-limit-store.ts');
const coreConnection = read('packages/database/src/postgres/connection.ts');
const runtime = read('apps/client/app/_server/runtime.ts');
const growthConnection = read('packages/database/src/postgres/growth-connection.ts');
const studioConnection = read('packages/database/src/postgres/studio-connection.ts');
const migrationSupport = read('packages/database/scripts/migration-support.mjs');
const productionMigration = read('packages/database/scripts/migrate-production.mjs');
const productionAssetFallback = read('apps/client/app/_lib/production-character-assets.ts');
const webProductionBuilder = read('scripts/gate-12/build-web-production-rc.mjs');
const accountPage = read('apps/wechat-miniapp/src/package-profile/pages/account/index.tsx');
const accountDeleteRoute = read('apps/client/app/api/miniapp/account/delete/route.ts');
const accountUnlinkRoute = read('apps/client/app/api/miniapp/account/wechat-unlink/route.ts');

code(
  'environment_contract',
  ['LOCAL_REVIEW', 'TEST', 'WECHAT_DEV', 'STAGING_FUTURE', 'PRODUCTION_FUTURE', 'PRODUCTION'].every(
    (entry) => serverConfig.includes(entry),
  ) &&
    ['LOCAL_REVIEW', 'WECHAT_DEV', 'STAGING_FUTURE', 'PRODUCTION_FUTURE'].every((entry) =>
      miniappConfig.includes(entry),
    ),
  'Server configuration must include exact Gate 12 PRODUCTION while the Mini Program keeps its explicit build environments.',
);
code(
  'server_fail_closed',
  serverConfig.includes('Auth session HMAC keys are required when WeChat login is enabled') &&
    serverConfig.includes('must use non-loopback HTTPS in release environments') &&
    serverConfig.includes('PRODUCTION requires the PostgreSQL shared rate-limit store'),
  'Gate 12 PRODUCTION must reject insecure origins, non-PostgreSQL limiting, and missing identity signing keys.',
);
code(
  'production_postgres_tls',
  serverConfig.includes('PRODUCTION DATABASE_URL must set sslmode=verify-full') &&
    [coreConnection, growthConnection, studioConnection].every((source) =>
      source.includes('postgresSslOption(options.tlsMode)'),
    ) &&
    migrationSupport.includes('ANSWER_MYSTERY_ENV=PRODUCTION') &&
    migrationSupport.includes('sslmode=verify-full') &&
    productionMigration.includes("ssl: 'verify-full'"),
  'Core, growth, Studio, and migration connections must all verify the production PostgreSQL server certificate and hostname.',
);
code(
  'identity_provider_contract',
  [
    'RealWeChatIdentityProvider',
    'DisabledWeChatIdentityProvider',
    'TestWeChatIdentityProvider',
  ].every((entry) => read('apps/client/app/_server/wechat-identity.ts').includes(entry)),
  'Real, disabled, and controlled test providers must remain separate.',
);
code(
  'health_routes',
  existsSync(path.join(ROOT, 'apps/client/app/api/health/live/route.ts')) &&
    existsSync(path.join(ROOT, 'apps/client/app/api/health/ready/route.ts')),
  'Liveness and read-only readiness routes must both exist.',
);
code(
  'account_deletion_ready',
  lifecycleService.includes('resolveAccountAuthority') &&
    lifecyclePersistence.includes('findCompletedDeletion') &&
    lifecyclePersistence.includes("set_config('answer_mystery.account_deletion_user_id'") &&
    existsSync(path.join(ROOT, 'apps/client/app/api/miniapp/account/delete/route.ts')) &&
    !accountDeleteRoute.includes('body.userId'),
  'Deletion must use server-derived session authority, one bounded payload, and a transaction-scoped deletion exception.',
);
code(
  'session_revocation_ready',
  lifecyclePersistence.includes('update auth_session_credentials') &&
    lifecyclePersistence.includes('delete from auth_session_credentials where user_id'),
  'Account deletion must revoke and invalidate every authenticated session for that account.',
);
code(
  'wechat_unlink_fail_closed',
  lifecycleService.includes('UNLINK_REQUIRES_ACCOUNT_DELETION') &&
    accountUnlinkRoute.includes('requestWeChatUnlink'),
  'A WeChat-only account cannot be partially unlinked without an alternate login factor.',
);
code(
  'shared_rate_limit_abstraction',
  [
    'RateLimitStore',
    'InMemoryRateLimitStore',
    'TestRateLimitStore',
    'UnavailableSharedRateLimitStore',
  ].every((entry) => rateLimit.includes(entry)) &&
    postgresRateLimit.includes('export class PostgresRateLimitStore') &&
    postgresRateLimit.includes('update rate_limit_buckets') &&
    runtime.includes("config.rateLimitStoreProvider === 'postgres'"),
  'Gate 12 must wire the PostgreSQL shared limiter while retaining memory and fail-closed test boundaries.',
);
code(
  'multi_instance_rate_limit_guard',
  runtime.includes('config.instanceCount > 1') &&
    runtime.includes('config.distributedMode') &&
    runtime.includes('rateLimitStore.ready && rateLimitStore.shared'),
  'Multiple/distributed instances must reject an unavailable or process-local limiter.',
);
code(
  'rate_limit_operation_coverage',
  [
    'guest_session_issuance',
    'attempt_start',
    'answer_mutation',
    'attempt_complete',
    'wechat_exchange',
    'share_create',
    'account_delete',
    'identity_unlink',
    'data_export',
  ].every((entry) => rateLimit.includes(entry)),
  'Security-sensitive operations must keep distinct, non-global buckets.',
);
code(
  'migration_runner',
  migration.entries.at(-1)?.tag === '0013_gate_12_production_release_candidate' &&
    existsSync(path.join(ROOT, 'packages/database/scripts/migrate-production.mjs')) &&
    existsSync(path.join(ROOT, 'packages/database/scripts/migration-status.mjs')) &&
    existsSync(path.join(ROOT, 'packages/database/scripts/migration-dry-run.mjs')),
  'Production migration is explicit, ordered, status-aware, and separate from application startup.',
);
code(
  'schema_compatibility_readiness',
  runtime.includes('schemaCompatibility.compatible') &&
    read('packages/database/src/postgres/connection.ts').includes('schemaCompatibility()'),
  'Release readiness must reject a schema older than the application requirement.',
);
code(
  'growth_persistence_ping',
  growthConnection.includes('async ping()') && runtime.includes('growthPersistence.ping()'),
  'Growth persistence must be probed independently with a read-only SELECT 1.',
);
code(
  'production_startup_gate',
  existsSync(path.join(ROOT, 'apps/client/instrumentation.ts')) &&
    runtime.includes('assertProductionStartupReady') &&
    runtime.includes('PRODUCTION_STARTUP_READINESS_FAILED'),
  'Gate 12 PRODUCTION startup must stop before serving when a required readiness dependency fails.',
);
code(
  'production_retention_policy',
  retention.includes("label: 'GATE 12 PRODUCTION'") &&
    runtime.includes('GATE12_PRODUCTION_ANONYMOUS_RETENTION_POLICY') &&
    runtime.includes("retentionPolicy.label === 'GATE 12 PRODUCTION'"),
  'PRODUCTION must use an explicitly named Gate 12 retention policy rather than the non-production label.',
);
code(
  'runtime_resource_close_boundary',
  runtime.includes('export async function closeServerRuntime()') &&
    runtime.includes('Promise.allSettled(closures)') &&
    runtime.includes('await logger.flush()'),
  'The hosting adapter must have one callable boundary that closes application resources after HTTP drain.',
);
code(
  'account_lifecycle_copy_boundary',
  accountPage.includes('清除本机审查记录') &&
    accountPage.includes('注销账号') &&
    accountPage.includes('退出登录') &&
    accountPage.includes('解绑微信'),
  'Visible Chinese copy must distinguish local clearing, logout, unlink, and account deletion.',
);
code(
  'page_tab_contract',
  [
    'pages/home/index',
    'pages/world/index',
    'pages/test/index',
    'pages/result/index',
    'pages/mine/index',
  ].every((entry) => appConfig.includes(entry)) &&
    appConfig.includes("text: '首页'") &&
    appConfig.includes("text: '我的'"),
  'Gate 9 five-page flow and two-tab shell must stay present.',
);
code(
  'project_identity_and_domain_check',
  projectConfig.appid !== 'touristappid' && projectConfig.setting?.urlCheck === true,
  'The project cannot use touristappid and release-oriented domain checking must be enabled.',
);

const clientFiles = [
  ...filesBelow('apps/wechat-miniapp/src'),
  ...filesBelow('apps/wechat-miniapp/config'),
  path.join(ROOT, 'apps/wechat-miniapp/project.config.json'),
  ...filesBelow('apps/wechat-miniapp/dist'),
];
const clientText = clientFiles
  .filter((candidate) => !candidate.endsWith('check-production-readiness.mjs'))
  .map((candidate) => readFileSync(candidate, 'utf8'))
  .join('\n');
const forbiddenClientPatterns = [
  ['wechat_app_secret', /WECHAT_APP_SECRET/i],
  ['database_url', /DATABASE_URL/i],
  ['session_signing_material', /AUTH_SESSION_HMAC|GUEST_SESSION_HMAC/i],
  ['touristappid', /touristappid/i],
  ['vconsole', /vConsole|eruda/i],
];
for (const [name, pattern] of forbiddenClientPatterns) {
  code(
    `client_zero_hit_${name}`,
    !pattern.test(clientText),
    `${name} must have zero client or bundle hits.`,
  );
}
const appSourceText = filesBelow('apps/wechat-miniapp/src')
  .map((candidate) => readFileSync(candidate, 'utf8'))
  .join('\n');
const renderedMarkupText = filesBelow('apps/wechat-miniapp/dist')
  .filter((candidate) => /\.(?:wxml|json)$/i.test(candidate))
  .map((candidate) => readFileSync(candidate, 'utf8'))
  .join('\n');
code(
  'client_zero_hit_webview',
  !/<web-view|\bWebView\b/i.test(appSourceText) && !/<web-view/i.test(renderedMarkupText),
  'Application source and emitted page markup must not use a WebView; framework capability tables are ignored.',
);

const assetEntries = Array.isArray(assetManifest) ? assetManifest : [];
const approvedAssetEntries = assetEntries.filter((entry) => {
  if (
    !entry ||
    typeof entry !== 'object' ||
    entry.reviewStatus !== 'approved' ||
    entry.commercialUseApproved !== true ||
    typeof entry.sourceReference !== 'string' ||
    typeof entry.remoteUrl !== 'string'
  ) {
    return false;
  }
  try {
    const remote = new URL(entry.remoteUrl);
    return safeOrigin(remote.origin) && remote.protocol === 'https:';
  } catch {
    return false;
  }
});
const unapprovedProductionAssetCount = assetWorkflow.status.unapprovedProductionAssetCount;
const manifestValid =
  assetWorkflow.status.ready &&
  Array.isArray(assetManifest) &&
  Array.isArray(webAssetManifest) &&
  JSON.stringify(webAssetManifest) === JSON.stringify(assetManifest) &&
  approvedAssetEntries.length === assetEntries.length &&
  new Set(approvedAssetEntries.map((entry) => entry.sourceReference)).size ===
    approvedAssetEntries.length;
code(
  'commercial_asset_manifest',
  manifestValid,
  'Every production asset must have reviewStatus=approved and commercialUseApproved=true.',
);
code(
  'commercial_asset_approval_workflow',
  assetWorkflow.status.ready,
  'Approval metadata, source bytes, hash pin, production derivation, and revocation state must agree.',
);
code(
  'web_production_asset_fallback',
  productionAssetFallback.includes("asset.startsWith('/assets/gate-7/')") &&
    productionAssetFallback.includes("process.env.NODE_ENV !== 'production'") &&
    productionAssetFallback.includes('approvedCharacterAssets.get(asset) ?? null') &&
    webProductionBuilder.includes("relative !== 'assets/gate-7'") &&
    webProductionBuilder.includes('forbiddenHashes'),
  'Unapproved Gate 7 character art must resolve to a non-character fallback and be omitted by path and content hash from Web production packaging.',
);
code(
  'local_review_assets_excluded',
  !filesBelow('apps/wechat-miniapp/dist').some((candidate) =>
    candidate.replaceAll('\\', '/').includes('/assets/gate-7/'),
  ),
  'A currently present production bundle must not contain Gate 9 local-review assets.',
);

const webArtifactRoot = 'review/gate-12-production-release-candidate/generated/web-production-rc';
let webArtifactReceipt = null;
try {
  webArtifactReceipt = JSON.parse(read(`${webArtifactRoot}/gate12-web-production-rc.json`));
} catch {
  // A missing artifact remains a failed code-readiness check until the RC build runs.
}
const webArtifactGate7Hits = filesBelow(webArtifactRoot).filter((candidate) =>
  candidate.replaceAll('\\', '/').includes('/assets/gate-7/'),
);
code(
  'web_production_rc_artifact',
  webArtifactReceipt?.status === 'PASS_WEB_PRODUCTION_ART_EXCLUSION' &&
    webArtifactReceipt?.unapprovedGate7PathHitCount === 0 &&
    webArtifactReceipt?.unapprovedGate7HashHitCount === 0 &&
    webArtifactGate7Hits.length === 0,
  'The generated standalone Web RC must carry an auditable zero-hit receipt for every unapproved Gate 7 character image.',
);

external(
  'production_environment_selected',
  process.env.ANSWER_MYSTERY_ENV === 'PRODUCTION',
  'Set ANSWER_MYSTERY_ENV=PRODUCTION only in the actual Gate 12 production runtime.',
);
external(
  'shared_rate_limit_infrastructure',
  process.env.ANSWER_MYSTERY_RATE_LIMIT_STORE === 'postgres' &&
    process.env.ANSWER_MYSTERY_PERSISTENCE_PROVIDER === 'postgres',
  'The runtime must select the implemented PostgreSQL shared limiter; managed database provisioning remains external.',
);
external(
  'application_origin',
  safeOrigin(process.env.ANSWER_MYSTERY_APP_ORIGIN),
  'A controlled, non-loopback HTTPS application origin is required.',
);
external(
  'api_origin',
  safeOrigin(process.env.ANSWER_MYSTERY_API_ORIGIN),
  'A WeChat-registered, non-loopback HTTPS API origin is required.',
);
external(
  'asset_origin',
  safeOrigin(process.env.ASSET_BASE_URL ?? process.env.ANSWER_MYSTERY_ASSET_BASE_URL),
  'A WeChat-registered, non-loopback HTTPS asset origin is required.',
);
external(
  'postgres_runtime',
  process.env.ANSWER_MYSTERY_PERSISTENCE_PROVIDER === 'postgres' &&
    safeProductionPostgres(process.env.DATABASE_URL),
  'A real non-loopback PostgreSQL secret with sslmode=verify-full must be injected by the server secret manager.',
);
external(
  'wechat_identity_configuration',
  /^(?:1|true)$/i.test(process.env.WECHAT_LOGIN_ENABLED ?? '') &&
    /^wx[a-f0-9]{16}$/i.test(process.env.WECHAT_APP_ID ?? '') &&
    (process.env.WECHAT_APP_SECRET?.length ?? 0) >= 16 &&
    !/replace|example|placeholder/i.test(process.env.WECHAT_APP_SECRET ?? ''),
  'A real AppID and server-only AppSecret are required for the live exchange.',
);
external(
  'domain_and_icp_confirmation',
  process.env.ANSWER_MYSTERY_DOMAIN_OWNERSHIP_CONFIRMED === 'YES' &&
    process.env.ANSWER_MYSTERY_ICP_FILING_CONFIRMED === 'YES',
  'Domain ownership and the applicable filing must be confirmed outside this repository.',
);
external(
  'wechat_backend_confirmation',
  process.env.ANSWER_MYSTERY_WECHAT_LEGAL_DOMAINS_CONFIRMED === 'YES' &&
    process.env.ANSWER_MYSTERY_WECHAT_CATEGORY_CONFIRMED === 'YES',
  'Legal domains and an applicable service category must be confirmed in the WeChat backend.',
);
external(
  'commercial_assets_available',
  approvedAssetEntries.length > 0,
  'The empty approved manifest is safe but leaves production on text/fallback presentation.',
);

let restoreEvidence = null;
try {
  restoreEvidence = JSON.parse(
    read('review/GATE12_PRODUCTION_RELEASE_CANDIDATE_MEGA/evidence/restore-drill.json'),
  );
} catch {
  // Missing or malformed evidence is represented by the initial null value.
}
operations(
  'backup_policy',
  existsSync(
    path.join(ROOT, 'review/GATE12_PRODUCTION_RELEASE_CANDIDATE_MEGA/10_BACKUP_RESTORE.md'),
  ),
  'The review package must carry a scoped PostgreSQL/configuration backup policy without claiming a production backup.',
);
operations(
  'restore_drill',
  restoreEvidence?.status === 'PASS_ISOLATED_LOCAL_POSTGRESQL' &&
    restoreEvidence?.before?.fingerprint === restoreEvidence?.after?.fingerprint &&
    restoreEvidence?.schemaCompatibility?.before?.requiredMigrationTag ===
      '0013_gate_12_production_release_candidate' &&
    restoreEvidence?.schemaCompatibility?.after?.requiredMigrationTag ===
      '0013_gate_12_production_release_candidate' &&
    restoreEvidence?.before?.counts?.referralAttributionCount === 1 &&
    restoreEvidence?.before?.counts?.rateLimitBucketCount === 1 &&
    restoreEvidence?.before?.orphanCount === 0 &&
    restoreEvidence?.after?.orphanCount === 0 &&
    restoreEvidence?.dumpRetained === false &&
    restoreEvidence?.productionDataAccessed === false,
  'A real isolated pg_dump/pg_restore drill must prove counts, fingerprints, schema version, and referential integrity.',
);
operations(
  'migration_concurrency_drill',
  restoreEvidence?.migrationConcurrencyGuard === true &&
    restoreEvidence?.migrationRerunNoOp === true,
  'The isolated drill must prove advisory-lock contention and an idempotent migration rerun.',
);

const codeReady = codeChecks.every((check) => check.pass);
const operationsReady = operationsChecks.every((check) => check.pass);
const externalReady = externalChecks.every((check) => check.pass);
const receipt = {
  GATE: 'GATE12_PRODUCTION_RELEASE_CANDIDATE',
  CODE_READINESS: codeReady ? 'PASS' : 'FAIL',
  OPERATIONS_READINESS: operationsReady ? 'PASS' : 'FAIL',
  EXTERNAL_CONFIGURATION_READINESS: externalReady ? 'PASS' : 'BLOCKED_EXTERNAL_CONFIGURATION',
  ACCOUNT_DELETION_READY: codeChecks.find((entry) => entry.name === 'account_deletion_ready')?.pass
    ? 'PASS'
    : 'FAIL',
  SESSION_REVOCATION_READY: codeChecks.find((entry) => entry.name === 'session_revocation_ready')
    ?.pass
    ? 'PASS'
    : 'FAIL',
  SHARED_RATE_LIMIT_READY: codeChecks.find(
    (entry) => entry.name === 'shared_rate_limit_abstraction',
  )?.pass
    ? 'PASS_POSTGRES_SHARED_STORE'
    : 'FAIL',
  MIGRATION_RUNNER_READY: codeChecks.find((entry) => entry.name === 'migration_runner')?.pass
    ? 'PASS'
    : 'FAIL',
  SCHEMA_COMPATIBILITY_READY: codeChecks.find(
    (entry) => entry.name === 'schema_compatibility_readiness',
  )?.pass
    ? 'PASS'
    : 'FAIL',
  BACKUP_POLICY_READY: operationsChecks.find((entry) => entry.name === 'backup_policy')?.pass
    ? 'PASS'
    : 'FAIL',
  RESTORE_DRILL_STATUS: restoreEvidence?.status ?? 'NOT_RUN',
  GROWTH_PERSISTENCE_PING: codeChecks.find((entry) => entry.name === 'growth_persistence_ping')
    ?.pass
    ? 'PASS'
    : 'FAIL',
  COMMERCIAL_ASSET_APPROVAL_WORKFLOW: assetWorkflow.status.ready ? 'PASS' : 'FAIL',
  REGISTERED_UNAPPROVED_ASSET_COUNT: unapprovedProductionAssetCount,
  UNAPPROVED_WEB_ARTIFACT_ASSET_COUNT:
    webArtifactReceipt?.unapprovedGate7PathHitCount === 0 &&
    webArtifactReceipt?.unapprovedGate7HashHitCount === 0
      ? 0
      : null,
  APPROVED_PRODUCTION_ASSET_COUNT: approvedAssetEntries.length,
  codeChecks,
  operationsChecks,
  externalChecks,
};

console.log(JSON.stringify(receipt, null, 2));
if (!codeReady || !operationsReady) process.exitCode = 1;
else if (requireExternal && !externalReady) process.exitCode = 2;

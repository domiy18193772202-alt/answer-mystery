import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const codeChecks = [];
const externalChecks = [];
const code = (name, pass, detail) => codeChecks.push({ name, pass, detail });
const external = (name, pass, detail) => externalChecks.push({ name, pass, detail });

const serverConfig = read('apps/client/app/_server/config.ts');
const miniappConfig = read('apps/wechat-miniapp/config/index.ts');
const projectConfig = JSON.parse(read('apps/wechat-miniapp/project.config.json'));
const appConfig = read('apps/wechat-miniapp/src/app.config.ts');
const assetManifest = JSON.parse(read('apps/wechat-miniapp/config/production-assets.json'));

code(
  'environment_contract',
  ['LOCAL_REVIEW', 'WECHAT_DEV', 'STAGING_FUTURE', 'PRODUCTION_FUTURE'].every(
    (entry) => serverConfig.includes(entry) && miniappConfig.includes(entry),
  ),
  'All four environments must be explicit in server and Mini Program configuration.',
);
code(
  'server_fail_closed',
  serverConfig.includes('Auth session HMAC keys are required when WeChat login is enabled') &&
    serverConfig.includes('must use non-loopback HTTPS in future release environments') &&
    serverConfig.includes("environment === 'production' && provider !== 'postgres'"),
  'Production must reject memory persistence, insecure origins, and missing identity signing keys.',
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
const unapprovedProductionAssetCount = Array.isArray(assetManifest)
  ? assetEntries.length - approvedAssetEntries.length
  : 1;
const manifestValid =
  Array.isArray(assetManifest) &&
  approvedAssetEntries.length === assetEntries.length &&
  new Set(approvedAssetEntries.map((entry) => entry.sourceReference)).size ===
    approvedAssetEntries.length;
code(
  'commercial_asset_manifest',
  manifestValid,
  'Every production asset must have reviewStatus=approved and commercialUseApproved=true.',
);
code(
  'local_review_assets_excluded',
  !filesBelow('apps/wechat-miniapp/dist').some((candidate) =>
    candidate.replaceAll('\\', '/').includes('/assets/gate-7/'),
  ),
  'A currently present production bundle must not contain Gate 9 local-review assets.',
);

external(
  'production_environment_selected',
  process.env.ANSWER_MYSTERY_ENV === 'PRODUCTION_FUTURE',
  'Set ANSWER_MYSTERY_ENV=PRODUCTION_FUTURE only in the future production runtime.',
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
    /^postgres(?:ql)?:\/\//.test(process.env.DATABASE_URL ?? '') &&
    !/localhost|127\.0\.0\.1|replace|example/i.test(process.env.DATABASE_URL ?? ''),
  'A real PostgreSQL secret must be injected by the server secret manager.',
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

const codeReady = codeChecks.every((check) => check.pass);
const externalReady = externalChecks.every((check) => check.pass);
const receipt = {
  CODE_READINESS: codeReady ? 'PASS' : 'FAIL',
  EXTERNAL_CONFIGURATION_READINESS: externalReady ? 'PASS' : 'BLOCKED_EXTERNAL_CONFIGURATION',
  UNAPPROVED_PRODUCTION_ASSET_COUNT: unapprovedProductionAssetCount,
  approvedProductionAssetCount: approvedAssetEntries.length,
  codeChecks,
  externalChecks,
};

console.log(JSON.stringify(receipt, null, 2));
if (!codeReady) process.exitCode = 1;
else if (requireExternal && !externalReady) process.exitCode = 2;

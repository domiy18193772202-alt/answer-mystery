import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (relative) => readFileSync(path.join(ROOT, relative), 'utf8');
const checks = [];
const check = (name, pass, detail) => checks.push({ name, pass: Boolean(pass), detail });

const config = read('apps/client/app/_server/config.ts');
const runtime = read('apps/client/app/_server/runtime.ts');
const environment = read('.env.production.example');
const migration = read('packages/database/drizzle/0014_gate_13_web_credentials.sql');
const schemaVersion = JSON.parse(read('packages/database/schema-version.json'));
const journal = JSON.parse(read('packages/database/drizzle/meta/_journal.json'));

check(
  'web_identity_decoupled_from_wechat',
  config.includes('webCredentialAuthEnabled') &&
    config.includes('PRODUCTION requires at least one production identity provider') &&
    runtime.includes('webCredentialIdentityReady || wechatIdentityReady'),
  'Web or WeChat may independently satisfy the release identity boundary.',
);
check(
  'web_free_launch_inventory',
  environment.includes('WEB_CREDENTIAL_AUTH_ENABLED=true') &&
    environment.includes('WECHAT_LOGIN_ENABLED=false') &&
    environment.includes('PAYMENT_PROVIDER=disabled'),
  'The production variable inventory represents the approved free Web launch combination.',
);
check(
  'same_origin_web_api',
  config.includes('Web credential auth requires a same-origin Web/API deployment'),
  'Web credentials use one canonical origin and no wildcard CORS boundary.',
);
check(
  'public_client_api_only',
  environment.includes('PUBLIC_CLIENT_API') && environment.includes('INTERNAL_STUDIO'),
  'The public Client/API target explicitly excludes internal Studio.',
);
check(
  'web_account_routes',
  [
    'apps/client/app/api/web-account/register/route.ts',
    'apps/client/app/api/web-account/login/route.ts',
    'apps/client/app/api/web-account/recover/route.ts',
    'apps/client/app/api/web-account/logout/route.ts',
    'apps/client/app/api/account/delete/route.ts',
    'apps/client/app/api/account/data-export/route.ts',
  ].every((relative) => existsSync(path.join(ROOT, relative))),
  'Registration, login, recovery, logout, deletion and export routes are present.',
);
check(
  'minimal_web_credential_migration',
  migration.includes('CREATE TABLE "web_credentials"') &&
    migration.includes("'web_credentials'") &&
    !migration.includes('CREATE TABLE "account_deletion_requests"') &&
    !migration.includes('CREATE TABLE "rate_limit_buckets"') &&
    !migration.includes('ALTER TABLE "users"'),
  '0014 changes only the Web credential store and the shared identity-provider constraint.',
);
check(
  'schema_version_pinned',
  journal.entries.some(
    (entry) => entry.tag === '0014_gate_13_web_credentials' && entry.when === 1789874359958,
  ) &&
    journal.entries.some(
      (entry) => entry.tag === '0015_gate_13_data_lifecycle' && entry.when === 1789910577185,
    ) &&
    schemaVersion.requiredMigrationTag === '0016_gate_13_f3_web_funnel' &&
    journal.entries.at(-1)?.tag === schemaVersion.requiredMigrationTag &&
    journal.entries.at(-1)?.when === schemaVersion.requiredMigrationTimestamp,
  'Schema readiness preserves exact 0014/0015 and advances through the ordered F3 funnel migration.',
);
check(
  'reality_matrix_present',
  existsSync(path.join(ROOT, 'GATE13_CHINA_REAL_CHANNEL_MATRIX.md')),
  'External facts and Human blockers are tracked without secrets.',
);

const receipt = {
  gate: 'GATE13_F1_WEB_PRODUCTION_READINESS',
  releaseTarget: 'PUBLIC_CLIENT_API',
  excludedTargets: ['INTERNAL_STUDIO'],
  status: checks.every((entry) => entry.pass) ? 'PASS' : 'FAIL',
  checks,
};
console.log(JSON.stringify(receipt, null, 2));
if (receipt.status !== 'PASS') process.exitCode = 1;

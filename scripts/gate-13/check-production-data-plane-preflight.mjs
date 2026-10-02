import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Local contract check only. External readiness requires separately reviewed evidence.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const environment = readFileSync(join(root, '.env.production.example'), 'utf8');
const config = readFileSync(join(root, 'apps/client/app/_server/config.ts'), 'utf8');
const canonical =
  environment.includes('ANSWER_MYSTERY_APP_ORIGIN=https://daanmijing.cn') &&
  environment.includes('ANSWER_MYSTERY_API_ORIGIN=https://daanmijing.cn') &&
  config.includes("applicationOrigin !== 'https://daanmijing.cn'");

const checks = {
  DOMAIN_REGISTERED: 'YES', // Human-confirmed registrar record, 2026-09-23.
  DOMAIN_CANONICAL: canonical ? 'YES' : 'NO',
  ICP_READY: 'NO',
  HTTPS_CERT_READY: 'NO',
  PRODUCTION_DB_READY: 'NO',
  DB_LOOPBACK_BIND_VERIFIED: 'NO',
  DB_NETWORK_TLS_READY: 'NOT_APPLICABLE_FOR_SELECTED_MODE',
  DB_BACKUP_READY: 'NO',
  COS_UPLOAD_VERIFIED: 'NO',
  RESTORE_DRILL_READY: 'NO',
  PRODUCTION_SECRETS_READY: 'NO',
  MIGRATION_AUTHORIZED: 'NO',
  PUBLIC_DEPLOY_AUTHORIZED: 'NO',
};

process.stdout.write(
  `${JSON.stringify(
    {
      gate: 'GATE13_PRODUCTION_DATA_PLANE',
      mode: 'LOCAL_ONLY_NO_NETWORK',
      status: 'BLOCKED_EXTERNAL_CONFIGURATION',
      canonicalDomain: 'daanmijing.cn',
      databaseHostingDecision: 'SELF_HOSTED_SAME_HOST',
      tencentDbRequired: false,
      tencentDbTde: 'NOT_APPLICABLE_FOR_SELECTED_MODE',
      rpoStatus: 'TARGET_NOT_PROVEN',
      rtoStatus: 'TARGET_NOT_PROVEN',
      checks,
      productionMigrationPerformed: false,
      publicDeploymentPerformed: false,
    },
    null,
    2,
  )}\n`,
);
process.exitCode = 2;

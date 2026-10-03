import { execFileSync } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import postgres from 'postgres';
import { readMigrationStatus } from '../../packages/database/scripts/migration-support.mjs';
const local = JSON.parse((await readFile('.env.gate14b.local', 'utf8')).replace(/^\uFEFF/, ''));
const url = new URL(local.databaseUrl);
if (
  local.environment !== 'DISPOSABLE_LOCAL_TEST_ONLY' ||
  url.hostname !== '127.0.0.1' ||
  url.pathname !== '/answer_mystery_gate14b_test'
)
  throw Error('Dedicated disposable review database only');
const db = postgres(url.toString(), { max: 1 });
const receiptPath = 'review/GATE14B_PHASE1C/LOCAL_DATABASE_MIGRATION.json';
let migrated = false;
async function preservedRows() {
  const result = {};
  for (const table of [
    'users',
    'auth_identities',
    'studio_admin_users',
    'studio_admin_sessions',
    'studio_audit_logs',
    'orders',
    'payment_attempts',
    'studio_current_publications',
    'published_test_versions',
    'published_model_versions',
    'published_result_template_versions',
  ]) {
    const rows = await db.unsafe(
      'select row_to_json(r) as row from ' +
        table +
        ' r order by ' +
        (table === 'studio_current_publications' ? 'test_id' : 'id'),
    );
    result[table] = {
      count: rows.length,
      sha256: createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
    };
  }
  return result;
}
try {
  const before = await readMigrationStatus(db);
  if (
    !before.appliedPrefixValid ||
    before.hashMismatches.length ||
    before.unexpectedMigrationTimestamps.length ||
    before.duplicateMigrationTimestamps.length ||
    before.invalidMigrationRowCount
  )
    throw Error('Review database migration prefix is inconsistent');
  if (
    before.appliedMigrationCount !== 0 &&
    before.appliedMigrationCount !== 18 &&
    before.appliedMigrationCount !== 19
  )
    throw Error('Only fresh,0017,0018 review databases are admitted');
  if (!before.compatible) {
    let preserved = null,
      backup = null;
    if (before.appliedMigrationCount === 18) {
      preserved = await preservedRows();
      const backupDir = join(process.env.LOCALAPPDATA, 'AnswerMysteryGate14BReview', 'backups');
      await mkdir(backupDir, { recursive: true });
      backup = join(
        backupDir,
        'before-0018-' + new Date().toISOString().replaceAll(/[:.]/g, '-') + '.pgdump',
      );
      const bytes = execFileSync(
        'docker',
        [
          'exec',
          local.containerName,
          'pg_dump',
          '-U',
          decodeURIComponent(url.username),
          '-d',
          'answer_mystery_gate14b_test',
          '--format=custom',
        ],
        { maxBuffer: 128 * 1024 * 1024 },
      );
      await writeFile(backup, bytes);
    }
    execFileSync(process.execPath, ['packages/database/scripts/migrate.mjs'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: url.toString(),
        TEST_DATABASE_URL: url.toString(),
        ANSWER_MYSTERY_ENV: 'LOCAL_REVIEW',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const after = await readMigrationStatus(db);
    if (!after.compatible) throw Error('0018 review migration did not complete');
    const verified = preserved ? await preservedRows() : null;
    if (preserved && JSON.stringify(verified) !== JSON.stringify(preserved))
      throw Error('Existing review rows changed during0018');
    await writeFile(
      receiptPath,
      JSON.stringify(
        {
          at: new Date().toISOString(),
          environment: local.environment,
          bindAddress: '127.0.0.1',
          beforeMigrationCount: before.appliedMigrationCount,
          afterMigrationCount: after.appliedMigrationCount,
          migration: '0018_gate14b_studio_operations_v2',
          oldRowsPreserved: true,
          preserved,
          backupPath: backup,
          productionMigrationExecuted: false,
        },
        null,
        2,
      ) + '\n',
    );
    migrated = true;
  }
  if (before.compatible)
    await writeFile(
      'review/GATE14B_PHASE1C/LOCAL_DATABASE_SCHEMA_STATUS.json',
      JSON.stringify(
        {
          at: new Date().toISOString(),
          schema: '0018_gate14b_studio_operations_v2',
          appliedMigrationCount: before.appliedMigrationCount,
          hashesVerified: true,
          migrationAppliedThisStart: false,
          pre0018BackupVerified: false,
          note: 'This disposable review database was migrated during the initial integration-test target error. Subsequent tests override both DATABASE_URL and TEST_DATABASE_URL and prove migration preservation on separate scratch databases.',
          productionConnected: false,
        },
        null,
        2,
      ) + '\n',
    );
  await db.begin(async (tx) => {
    for (const [key, role] of [
      ['owner', 'owner'],
      ['admin', 'admin'],
      ['editor', 'editor'],
      ['finance', 'finance'],
      ['analyst', 'analyst'],
      ['support-a', 'support'],
      ['support-b', 'support'],
      ['support-lead', 'support_lead'],
    ])
      await tx`insert into studio_admin_users(id,display_name,role,status,created_at,updated_at) values(${'studio-preview-' + key},${'本地评审 · ' + key},${role},'active',now(),now()) on conflict(id) do nothing`;
    const [prior] =
      await tx`select role,status from studio_admin_users where id='studio-preview-support-lead' for update`;
    const [upgraded] =
      await tx`select id from studio_audit_logs where action='STUDIO_V2_LOCAL_LEAD_ROLE_UPGRADE' and entity_id='studio-preview-support-lead' limit 1`;
    if (!upgraded && prior.role === 'support' && prior.status === 'active') {
      await tx`update studio_admin_users set role='support_lead',updated_at=now() where id='studio-preview-support-lead'`;
      await tx`insert into studio_audit_logs(id,actor_id,action,role_snapshot,request_id,entity_type,entity_id,before,after,reason,created_at) values('phase1c-local-lead-role-upgrade','studio-preview-owner','STUDIO_V2_LOCAL_LEAD_ROLE_UPGRADE','owner','phase1c-local-lead-role-upgrade','ADMIN','studio-preview-support-lead',${tx.json({ role: 'support' })},${tx.json({ role: 'support_lead' })},'将Phase1B已存在本地主管岗位升级为0018正式角色',now())`;
    }
    await tx`insert into users(id,status,created_at) values('gate14b-phase1b-user','active',now()) on conflict(id) do nothing`;
    await tx`insert into auth_identities(id,user_id,provider,provider_subject,verified_at,created_at) values('gate14b-phase1b-identity','gate14b-phase1b-user','mock','gate14b-phase1b-fixture',now(),now()) on conflict(id) do nothing`;
    await tx`insert into local_mock_credentials(id,auth_identity_id,login_name_normalized,display_name,password_hash,password_salt,password_hash_algorithm,created_at) values('gate14b-phase1b-credential','gate14b-phase1b-identity','13800009021','本地隔离用户 · 小林',${randomBytes(48).toString('hex')},${randomBytes(24).toString('hex')},'scrypt-v1',now()) on conflict(id) do nothing`;
  });
  console.log(
    JSON.stringify({
      databaseReady: true,
      schema: '0018_gate14b_studio_operations_v2',
      migrationAppliedThisStart: migrated,
      environment: 'DISPOSABLE_LOCAL_TEST_ONLY',
      productionConnected: false,
      paymentExecuted: false,
    }),
  );
} finally {
  await db.end({ timeout: 5 });
}

import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { requireLocalDatabaseUrl } from '../../packages/database/scripts/database-url-guard.mjs';
import {
  migrationPlan,
  readMigrationStatus,
  withMigrationLock,
} from '../../packages/database/scripts/migration-support.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const fullMigrationsFolder = path.join(root, 'packages', 'database', 'drizzle');
const evidenceRoot = path.join(root, 'review', 'GATE13_F2_DATA_LIFECYCLE', 'evidence');
const plan = migrationPlan();
const container = process.env.GATE13_F2_POSTGRES_CONTAINER ?? '';
if (!/^answer-mystery-gate13-f2-postgres(?:-[a-z0-9]+)?$/.test(container)) {
  throw new Error('GATE13_F2_POSTGRES_CONTAINER must name the dedicated Gate 13 F2 container');
}

const { raw } = requireLocalDatabaseUrl({ requireTestName: true });
const rootUrl = new URL(raw);
const adminUrl = new URL(rootUrl);
adminUrl.pathname = '/postgres';
const inspection = spawnSync('docker', ['inspect', container], {
  encoding: 'utf8',
  windowsHide: true,
});
if (inspection.status !== 0) throw new Error('Gate 13 F2 PostgreSQL container is unavailable');
const containerMetadata = JSON.parse(inspection.stdout)[0];
const portBindings = containerMetadata?.NetworkSettings?.Ports?.['5432/tcp'] ?? [];
const loopbackBindingsOnly =
  portBindings.length > 0 &&
  portBindings.every((binding) => ['127.0.0.1', '::1'].includes(binding.HostIp));
const databasePortMatches = portBindings.some(
  (binding) => binding.HostPort === (rootUrl.port || '5432'),
);
if (
  containerMetadata?.State?.Running !== true ||
  containerMetadata?.Config?.Labels?.['answer-mystery.scope'] !== 'gate13-f2-local-test' ||
  !containerMetadata?.Config?.Image?.startsWith('postgres:') ||
  !loopbackBindingsOnly ||
  !databasePortMatches
) {
  throw new Error('Gate 13 F2 requires the running loopback-only labeled test container');
}

const suffix = randomUUID().replaceAll('-', '');
const databaseNames = {
  clean: `answer_mystery_g13f2_c_${suffix}`,
  upgrade: `answer_mystery_g13f2_u_${suffix}`,
  partialFailure: `answer_mystery_g13f2_p_${suffix}`,
  wrongVersion: `answer_mystery_g13f2_w_${suffix}`,
  backupSource: `answer_mystery_g13f2_s_${suffix}`,
  restoreTarget: `answer_mystery_g13f2_r_${suffix}`,
};
const safeDatabaseName = /^answer_mystery_g13f2_[cupwsr]_[a-f0-9]{32}$/;
if (Object.values(databaseNames).some((name) => !safeDatabaseName.test(name))) {
  throw new Error('Unsafe Gate 13 F2 database name');
}
const dumpPath = `/tmp/answer-mystery-gate13-f2-${suffix}.dump`;
const temporaryMigrationRoot = mkdtempSync(
  path.join(tmpdir(), 'answer-mystery-gate13-f2-migrations-'),
);
const gate12MigrationsFolder = path.join(temporaryMigrationRoot, 'gate12');

function databaseUrl(name) {
  if (!safeDatabaseName.test(name)) throw new Error('Unsafe database URL target');
  const value = new URL(rootUrl);
  value.pathname = `/${name}`;
  return value.toString();
}

function dockerExec(...args) {
  const result = spawnSync('docker', ['exec', container, ...args], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(`Docker PostgreSQL tool failed: ${args[0]} (${result.status ?? 'unknown'})`);
  }
  return result.stdout.trim();
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function stableValue(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, stableValue(nested)]),
    );
  }
  return value;
}

function fingerprint(value) {
  return `sha256:${sha256(JSON.stringify(stableValue(value)))}`;
}

function prepareGate12Migrations() {
  mkdirSync(path.join(gate12MigrationsFolder, 'meta'), { recursive: true });
  const journal = JSON.parse(
    readFileSync(path.join(fullMigrationsFolder, 'meta', '_journal.json'), 'utf8'),
  );
  const entries = journal.entries.filter((entry) => entry.idx <= 13);
  if (entries.at(-1)?.tag !== '0013_gate_12_production_release_candidate') {
    throw new Error('Gate 12 migration boundary is not the expected 0013 entry');
  }
  for (const entry of entries) {
    copyFileSync(
      path.join(fullMigrationsFolder, `${entry.tag}.sql`),
      path.join(gate12MigrationsFolder, `${entry.tag}.sql`),
    );
  }
  writeFileSync(
    path.join(gate12MigrationsFolder, 'meta', '_journal.json'),
    `${JSON.stringify({ ...journal, entries }, null, 2)}\n`,
    'utf8',
  );
}

async function createDatabase(admin, name) {
  if (!safeDatabaseName.test(name)) throw new Error('Unsafe create database target');
  await admin.unsafe(`create database "${name}"`);
}

async function dropDatabase(admin, name) {
  if (!safeDatabaseName.test(name)) throw new Error('Unsafe drop database target');
  await admin.unsafe(`drop database if exists "${name}" with (force)`);
}

function connect(name, maximumConnections = 1) {
  return postgres(databaseUrl(name), {
    max: maximumConnections,
    connect_timeout: 5,
    onnotice: () => {},
  });
}

async function applyMigrations(client, migrationsFolder) {
  await withMigrationLock(client, () => migrate(drizzle(client), { migrationsFolder }));
}

async function tableShape(client, tableNames) {
  const columns = await client`
    select table_name as "tableName", column_name as "columnName",
      ordinal_position as "ordinalPosition", data_type as "dataType",
      udt_name as "udtName", is_nullable as "isNullable",
      coalesce(column_default, '') as "columnDefault"
    from information_schema.columns
    where table_schema = 'public' and table_name = any(${tableNames})
    order by table_name, ordinal_position
  `;
  const constraints = await client`
    select relation.relname as "tableName", constraint_row.conname as name,
      constraint_row.contype as type,
      pg_get_constraintdef(constraint_row.oid, true) as definition
    from pg_constraint constraint_row
    join pg_class relation on relation.oid = constraint_row.conrelid
    join pg_namespace namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public' and relation.relname = any(${tableNames})
    order by relation.relname, constraint_row.conname
  `;
  const indexes = await client`
    select tablename as "tableName", indexname as name, indexdef as definition
    from pg_indexes
    where schemaname = 'public' and tablename = any(${tableNames})
    order by tablename, indexname
  `;
  return stableValue({ columns, constraints, indexes });
}

async function gate13SchemaInspection(client) {
  const status = await readMigrationStatus(client);
  const webCredentialColumns = await client`
    select column_name as name, is_nullable as "isNullable", data_type as "dataType"
    from information_schema.columns
    where table_schema = 'public' and table_name = 'web_credentials'
    order by ordinal_position
  `;
  const constraints = await client`
    select relation.relname as "tableName", constraint_row.conname as name,
      pg_get_constraintdef(constraint_row.oid, true) as definition
    from pg_constraint constraint_row
    join pg_class relation on relation.oid = constraint_row.conrelid
    join pg_namespace namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relname in (
        'auth_identities', 'web_credentials', 'share_links', 'referral_attributions'
      )
    order by relation.relname, constraint_row.conname
  `;
  const indexes = await client`
    select indexname as name, indexdef as definition
    from pg_indexes
    where schemaname = 'public' and tablename = 'web_credentials'
    order by indexname
  `;
  const lifecycleColumns = await client`
    select table_name as "tableName", column_name as name
    from information_schema.columns
    where table_schema = 'public'
      and (
        (table_name = 'share_links' and column_name = 'revoked_at')
        or (table_name = 'referral_attributions' and column_name = 'redacted_at')
      )
    order by table_name, column_name
  `;
  const lifecycleFunctions = await client`
    select proname as name, pg_get_functiondef(oid) as definition
    from pg_proc
    where proname in ('am_gate13_guard_share_redaction', 'am_gate6_guard_referral')
    order by proname
  `;
  const providerConstraint = constraints.find(
    (row) => row.name === 'auth_identities_provider_check',
  );
  const requiredProviders = ['mock', 'wechat', 'phone', 'web_credentials'];
  const providerConstraintValid = requiredProviders.every((provider) =>
    String(providerConstraint?.definition ?? '').includes(`'${provider}'`),
  );
  const requiredColumns = [
    'id',
    'auth_identity_id',
    'login_name_normalized',
    'display_name',
    'password_hash',
    'password_salt',
    'password_hash_algorithm',
    'recovery_hash',
    'recovery_salt',
    'recovery_hash_algorithm',
    'created_at',
    'updated_at',
  ];
  const columnNames = webCredentialColumns.map((row) => row.name);
  const requiredIndexes = [
    'web_credentials_auth_identity_unique',
    'web_credentials_login_name_unique',
  ];
  const indexNames = indexes.map((row) => row.name);
  const relationshipConstraint = constraints.find(
    (row) => row.name === 'web_credentials_auth_identity_id_auth_identities_id_fk',
  );
  const shareOwnerConstraint = constraints.find((row) => row.name === 'share_owner_xor');
  const referralVisitorConstraint = constraints.find(
    (row) => row.name === 'referral_visitor_present',
  );
  const lifecycleColumnsValid =
    lifecycleColumns.some((row) => row.tableName === 'share_links' && row.name === 'revoked_at') &&
    lifecycleColumns.some(
      (row) => row.tableName === 'referral_attributions' && row.name === 'redacted_at',
    );
  const lifecycleFunctionsValid =
    lifecycleFunctions.some(
      (row) =>
        row.name === 'am_gate13_guard_share_redaction' &&
        String(row.definition).includes('revoked_at'),
    ) &&
    lifecycleFunctions.some(
      (row) =>
        row.name === 'am_gate6_guard_referral' && String(row.definition).includes('redacted_at'),
    );
  const valid =
    status.compatible &&
    JSON.stringify(columnNames) === JSON.stringify(requiredColumns) &&
    requiredIndexes.every((name) => indexNames.includes(name)) &&
    providerConstraintValid &&
    String(relationshipConstraint?.definition ?? '').includes('auth_identities') &&
    String(shareOwnerConstraint?.definition ?? '').includes('revoked_at') &&
    String(referralVisitorConstraint?.definition ?? '').includes('redacted_at') &&
    lifecycleColumnsValid &&
    lifecycleFunctionsValid;
  return {
    valid,
    status,
    webCredentialColumns: columnNames,
    webCredentialIndexes: indexNames,
    providerConstraintValid,
    authIdentityRelationshipValid: Boolean(relationshipConstraint),
    lifecycleColumnsValid,
    lifecycleFunctionsValid,
  };
}

async function seedUpgradeFixture(client) {
  await client.begin(async (sql) => {
    await sql`
      insert into users (id, status, created_at)
      values ('upgrade-user', 'active', '2026-09-19T10:00:00.000Z')
    `;
    await sql`
      insert into auth_identities (
        id, user_id, provider, provider_subject, verified_at, created_at, disabled_at
      ) values (
        'upgrade-identity', 'upgrade-user', 'wechat', 'upgrade-openid',
        '2026-09-19T10:00:00.000Z', '2026-09-19T10:00:00.000Z', null
      )
    `;
    await sql`
      insert into anonymous_identities (id, status, created_at, last_seen_at, expires_at)
      values
        ('upgrade-claimed-guest', 'claimed', '2026-09-19T09:00:00.000Z',
          '2026-09-19T10:00:00.000Z', '2026-10-19T09:00:00.000Z'),
        ('upgrade-referral-guest', 'active', '2026-09-19T10:00:00.000Z',
          '2026-09-19T10:00:00.000Z', '2026-10-19T10:00:00.000Z')
    `;
    await sql`
      insert into identity_claims (
        id, anonymous_identity_id, target_user_id, idempotency_key,
        request_fingerprint, claimed_attempt_count, completed_at
      ) values (
        'upgrade-claim', 'upgrade-claimed-guest', 'upgrade-user',
        'upgrade-claim-request', 'sha256:upgrade-claim', 1,
        '2026-09-19T10:00:00.000Z'
      )
    `;
    await sql`
      insert into identity_claim_requests (
        target_user_id, idempotency_key, claim_id, anonymous_identity_id,
        request_fingerprint, created_at
      ) values (
        'upgrade-user', 'upgrade-claim-request', 'upgrade-claim',
        'upgrade-claimed-guest', 'sha256:upgrade-claim', '2026-09-19T10:00:00.000Z'
      )
    `;
    await sql`
      insert into test_attempts (
        id, world_id, test_id, test_version, model_version, result_template_version,
        anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
        status, locale, started_at, completed_at
      ) values (
        'upgrade-attempt', 'three-kingdoms', 'three-kingdoms-core', 'test-v12',
        'model-v12', 'template-v12', null, 'upgrade-user', 'upgrade-claimed-guest',
        'upgrade-claim', 'in_progress', 'zh-CN', '2026-09-19T09:30:00.000Z', null
      )
    `;
    await sql`
      insert into answers (
        id, attempt_id, question_id, option_id, answered_at, response, presentation_snapshot
      ) values (
        'upgrade-answer', 'upgrade-attempt', 'question-1', 'option-1',
        '2026-09-19T09:45:00.000Z', '{"kind":"single_choice"}'::jsonb,
        '{"prompt":"upgrade"}'::jsonb
      )
    `;
    await sql`
      update test_attempts
      set status = 'completed', completed_at = '2026-09-19T10:00:00.000Z'
      where id = 'upgrade-attempt'
    `;
    await sql`
      insert into result_snapshots (
        id, schema_version, attempt_id, test_version, model_version,
        result_template_version, answer_set_digest, raw_dimension_scores,
        normalized_dimension_scores, local_dimension_scores, top_matches,
        final_character_id, match_score, result_content_snapshot,
        supersedes_result_snapshot_id, created_at
      ) values (
        'upgrade-result', 1, 'upgrade-attempt', 'test-v12', 'model-v12', 'template-v12',
        'sha256:upgrade-answer-set', '{"strategy":80}'::jsonb,
        '{"strategy":0.8}'::jsonb, '{"vision":82}'::jsonb,
        '[{"characterId":"zhuge-liang","score":80}]'::jsonb,
        'zhuge-liang', 80, '{"headline":"upgrade-stable"}'::jsonb, null,
        '2026-09-19T10:00:00.000Z'
      )
    `;
    await sql`
      insert into profile_snapshots (
        id, owner_id, anonymous_owner_id, profile_version, source_fingerprint,
        data, generated_at
      ) values (
        'upgrade-profile', 'upgrade-user', null, 'STAGE_PROFILE_V2',
        'sha256:upgrade-profile',
        '{"profileVersion":"STAGE_PROFILE_V2","summary":"upgrade-stable"}'::jsonb,
        '2026-09-19T10:00:00.000Z'
      )
    `;
    await sql`
      insert into profile_sources (profile_id, result_id)
      values ('upgrade-profile', 'upgrade-result')
    `;
    await sql`
      insert into share_links (
        id, public_code, owner_id, anonymous_owner_id, request_id, fingerprint,
        snapshot, source_result_id, source_profile_id, created_at
      ) values (
        'upgrade-share', ${'U'.repeat(43)}, 'upgrade-user', null, 'upgrade-share-request',
        'sha256:upgrade-share', '{"kind":"RESULT","schemaVersion":1}'::jsonb,
        'upgrade-result', null, '2026-09-19T10:00:00.000Z'
      )
    `;
    await sql`
      insert into referral_attributions (
        id, source_share_id, inviter_id, invitee_anonymous_id, invitee_id,
        attributed_at, qualified_at, qualifying_attempt_id, status
      ) values (
        'upgrade-referral', 'upgrade-share', 'upgrade-user', 'upgrade-referral-guest', null,
        '2026-09-19T10:00:00.000Z', null, null, 'ATTRIBUTED'
      )
    `;
    await sql`
      insert into products (
        id, type, title, description, price_cents, currency, status, entitlements,
        availability, energy_cost, membership_included, local_test_only, revision,
        created_at, updated_at
      ) values (
        'upgrade-product', 'TEST_ACCESS', 'Upgrade fixture', 'pre-Gate-13', 0, 'CNY',
        'ACTIVE',
        '[{"type":"TEST_ACCESS","resourceId":"three-kingdoms-core","durationDays":null}]'::jsonb,
        'FREE', null, false, true, 1,
        '2026-09-19T10:00:00.000Z', '2026-09-19T10:00:00.000Z'
      )
    `;
    await sql`
      insert into orders (
        id, buyer_id, product_id, offer_id, request_id, fingerprint, product_snapshot,
        amount_cents, currency, status, created_at, expires_at, paid_at
      ) values (
        'upgrade-order', 'upgrade-user', 'upgrade-product', null, 'upgrade-order-request',
        'sha256:upgrade-order',
        '{"id":"upgrade-product","entitlements":[{"type":"TEST_ACCESS","resourceId":"three-kingdoms-core","durationDays":null}]}'::jsonb,
        0, 'CNY', 'CREATED', '2026-09-19T10:00:00.000Z',
        '2026-09-20T10:00:00.000Z', null
      )
    `;
    await sql`
      update orders set status = 'PENDING_PAYMENT' where id = 'upgrade-order'
    `;
    await sql`
      update orders
      set status = 'PAID', paid_at = '2026-09-19T10:00:00.000Z'
      where id = 'upgrade-order'
    `;
    await sql`
      insert into reward_ledger (
        id, owner_id, kind, amount, reason, source_type, source_id,
        idempotency_key, reverses_entry_id, created_at
      ) values (
        'upgrade-reward', 'upgrade-user', 'EARN', 10, 'upgrade account reward',
        'OFFICIAL_GIFT', 'upgrade-official-gift', 'upgrade-reward-request', null,
        '2026-09-19T10:00:00.000Z'
      )
    `;
  });
}

async function upgradeSnapshot(client) {
  const facts = await client`
    select
      (select count(*)::int from users) as users,
      (select count(*)::int from anonymous_identities) as guests,
      (select count(*)::int from auth_identities) as identities,
      (select count(*)::int from identity_claims) as claims,
      (select count(*)::int from test_attempts) as attempts,
      (select count(*)::int from answers) as answers,
      (select count(*)::int from result_snapshots) as results,
      (select count(*)::int from profile_snapshots) as profiles,
      (select count(*)::int from share_links) as shares,
      (select count(*)::int from referral_attributions) as referrals,
      (select count(*)::int from orders) as orders,
      (select count(*)::int from reward_ledger) as rewards
  `;
  const semantic = await client`
    select attempt.world_id as "worldId", attempt.test_version as "testVersion",
      attempt.model_version as "modelVersion",
      attempt.result_template_version as "resultTemplateVersion",
      result.raw_dimension_scores as "rawDimensionScores",
      result.normalized_dimension_scores as "normalizedDimensionScores",
      result.local_dimension_scores as "localDimensionScores",
      result.top_matches as "topMatches", result.final_character_id as "finalCharacterId",
      result.match_score as "matchScore", result.result_content_snapshot as "content",
      profile.profile_version as "profileVersion", profile.data as "profileData"
    from test_attempts attempt
    join result_snapshots result on result.attempt_id = attempt.id
    join profile_sources source on source.result_id = result.id
    join profile_snapshots profile on profile.id = source.profile_id
    order by attempt.id, result.id, profile.id
  `;
  const relationships = await client`
    select claim.id as "claimId", attempt.id as "attemptId", result.id as "resultId",
      profile.id as "profileId", share.id as "shareId", referral.id as "referralId",
      customer_order.id as "orderId", ledger.id as "rewardId",
      ledger.source_type as "rewardSourceType", ledger.source_id as "rewardSourceId"
    from identity_claims claim
    join test_attempts attempt on attempt.ownership_claim_id = claim.id
    join result_snapshots result on result.attempt_id = attempt.id
    join profile_sources source on source.result_id = result.id
    join profile_snapshots profile on profile.id = source.profile_id
    join share_links share on share.source_result_id = result.id
    join referral_attributions referral on referral.source_share_id = share.id
    join orders customer_order on customer_order.buyer_id = claim.target_user_id
    join reward_ledger ledger on ledger.owner_id = claim.target_user_id
    order by claim.id
  `;
  const snapshot = stableValue({ counts: facts[0], semantic, relationships });
  return { ...snapshot, fingerprint: fingerprint(snapshot) };
}

function spawnDatabaseScript(scriptName, databaseUrlValue, args = []) {
  const environment = { ...process.env, TEST_DATABASE_URL: databaseUrlValue };
  delete environment.DATABASE_URL;
  const result = spawnSync(
    process.execPath,
    [path.join(root, 'packages', 'database', 'scripts', scriptName), ...args],
    { cwd: root, env: environment, encoding: 'utf8', windowsHide: true },
  );
  return {
    exitCode: result.status,
    successMarkerPresent: result.stdout.includes('MIGRATIONS_APPLIED'),
    compatibilityFailureReported:
      result.stdout.includes('"compatible": false') || result.stderr.trim().length > 0,
  };
}

async function seedBackupFixture(client) {
  const worlds = [
    'three-kingdoms',
    'greek-myth',
    'journey-west',
    'shanhai',
    'honor-of-kings',
    'afterlight',
  ];
  await client.begin(async (sql) => {
    await sql`
      insert into users (id, status, created_at) values
        ('backup-user-web', 'active', '2026-09-20T08:00:00.000Z'),
        ('backup-user-wechat', 'active', '2026-09-20T08:05:00.000Z'),
        ('backup-user-deleted', 'deleted', '2026-09-01T08:00:00.000Z')
    `;
    await sql`
      insert into auth_identities (
        id, user_id, provider, provider_subject, verified_at, created_at, disabled_at
      ) values
        ('backup-identity-web', 'backup-user-web', 'web_credentials', 'backup-web-subject',
          '2026-09-20T08:00:00.000Z', '2026-09-20T08:00:00.000Z', null),
        ('backup-identity-wechat', 'backup-user-wechat', 'wechat', 'backup-wechat-openid',
          '2026-09-20T08:05:00.000Z', '2026-09-20T08:05:00.000Z', null),
        ('backup-identity-deleted', 'backup-user-deleted', 'web_credentials',
          'deleted-backup-subject', '2026-09-01T08:00:00.000Z',
          '2026-09-01T08:00:00.000Z', '2026-09-10T08:00:00.000Z')
    `;
    await sql`
      insert into web_credentials (
        id, auth_identity_id, login_name_normalized, display_name,
        password_hash, password_salt, password_hash_algorithm,
        recovery_hash, recovery_salt, recovery_hash_algorithm, created_at, updated_at
      ) values (
        'backup-web-credential', 'backup-identity-web', 'backup.web.user', '备份演练用户',
        ${'a'.repeat(64)}, ${'b'.repeat(32)}, 'scrypt-v2-hmac-sha256',
        ${'c'.repeat(64)}, ${'d'.repeat(32)}, 'scrypt-v2-hmac-sha256',
        '2026-09-20T08:00:00.000Z', '2026-09-20T08:00:00.000Z'
      )
    `;
    await sql`
      insert into auth_session_credentials (
        id, user_id, auth_identity_id, token_hash, token_hash_key_version,
        created_at, expires_at, revoked_at
      ) values (
        'backup-auth-session', 'backup-user-web', 'backup-identity-web',
        'sha256:backup-session-digest', 'backup-auth-v1', '2026-09-20T08:00:00.000Z',
        '2026-10-20T08:00:00.000Z', null
      )
    `;
    await sql`
      insert into anonymous_identities (id, status, created_at, last_seen_at, expires_at) values
        ('backup-guest-claimed', 'claimed', '2026-09-20T07:00:00.000Z',
          '2026-09-20T08:00:00.000Z', '2026-10-20T07:00:00.000Z'),
        ('backup-guest-active', 'active', '2026-09-20T08:00:00.000Z',
          '2026-09-20T09:00:00.000Z', '2026-10-20T08:00:00.000Z')
    `;
    await sql`
      insert into guest_session_credentials (
        id, anonymous_identity_id, token_hash, token_hash_key_version,
        created_at, last_used_at, expires_at, revoked_at
      ) values (
        'backup-guest-session', 'backup-guest-active', 'sha256:backup-guest-session-digest',
        'backup-guest-v1', '2026-09-20T08:00:00.000Z', '2026-09-20T09:00:00.000Z',
        '2026-10-20T08:00:00.000Z', null
      )
    `;
    await sql`
      insert into identity_claims (
        id, anonymous_identity_id, target_user_id, idempotency_key,
        request_fingerprint, claimed_attempt_count, completed_at
      ) values (
        'backup-claim', 'backup-guest-claimed', 'backup-user-web', 'backup-claim-request',
        'sha256:backup-claim', 1, '2026-09-20T08:00:00.000Z'
      )
    `;
    await sql`
      insert into identity_claim_requests (
        target_user_id, idempotency_key, claim_id, anonymous_identity_id,
        request_fingerprint, created_at
      ) values (
        'backup-user-web', 'backup-claim-request', 'backup-claim',
        'backup-guest-claimed', 'sha256:backup-claim', '2026-09-20T08:00:00.000Z'
      )
    `;

    for (const [index, worldId] of worlds.entries()) {
      const number = index + 1;
      const attemptId = `backup-attempt-${number}`;
      const userId = number <= 3 ? 'backup-user-web' : number <= 5 ? 'backup-user-wechat' : null;
      const anonymousId = number === 6 ? 'backup-guest-active' : null;
      const originAnonymousId =
        number === 1 ? 'backup-guest-claimed' : number === 6 ? 'backup-guest-active' : null;
      const claimId = number === 1 ? 'backup-claim' : null;
      await sql`
        insert into test_attempts (
          id, world_id, test_id, test_version, model_version, result_template_version,
          anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
          status, locale, started_at, completed_at
        ) values (
          ${attemptId}, ${worldId}, ${`test-${worldId}`}, ${`test-v${number}`},
          ${`model-v${number}`}, ${`template-v${number}`}, ${anonymousId}, ${userId},
          ${originAnonymousId}, ${claimId}, 'in_progress', 'zh-CN',
          ${`2026-09-20T0${number}:00:00.000Z`}, null
        )
      `;
      await sql`
        insert into answers (
          id, attempt_id, question_id, option_id, answered_at, response, presentation_snapshot
        ) values (
          ${`backup-answer-${number}`}, ${attemptId}, ${`question-${number}`},
          ${`option-${number}`}, ${`2026-09-20T0${number}:15:00.000Z`},
          ${JSON.stringify({ kind: 'single_choice', optionId: `option-${number}` })}::jsonb,
          ${JSON.stringify({ prompt: `world-${worldId}` })}::jsonb
        )
      `;
      await sql`
        update test_attempts set status = 'completed',
          completed_at = ${`2026-09-20T0${number}:30:00.000Z`}
        where id = ${attemptId}
      `;
      await sql`
        insert into result_snapshots (
          id, schema_version, attempt_id, test_version, model_version,
          result_template_version, answer_set_digest, raw_dimension_scores,
          normalized_dimension_scores, local_dimension_scores, top_matches,
          final_character_id, match_score, result_content_snapshot,
          supersedes_result_snapshot_id, created_at
        ) values (
          ${`backup-result-${number}`}, 1, ${attemptId}, ${`test-v${number}`},
          ${`model-v${number}`}, ${`template-v${number}`},
          ${`sha256:backup-answer-set-${number}`},
          ${JSON.stringify({ strategy: 60 + number })}::jsonb,
          ${JSON.stringify({ strategy: (60 + number) / 100 })}::jsonb,
          ${JSON.stringify({ local: 70 + number })}::jsonb,
          ${JSON.stringify([{ characterId: `character-${worldId}`, score: 70 + number }])}::jsonb,
          ${`character-${worldId}`}, ${70 + number},
          ${JSON.stringify({ headline: `semantic-${worldId}` })}::jsonb, null,
          ${`2026-09-20T0${number}:30:00.000Z`}
        )
      `;
    }
    await sql`
      insert into result_snapshots (
        id, schema_version, attempt_id, test_version, model_version,
        result_template_version, answer_set_digest, raw_dimension_scores,
        normalized_dimension_scores, local_dimension_scores, top_matches,
        final_character_id, match_score, result_content_snapshot,
        supersedes_result_snapshot_id, created_at
      ) values (
        'backup-result-1-correction', 1, 'backup-attempt-1', 'test-v1', 'model-v1',
        'template-v1', 'sha256:backup-answer-set-1-correction', '{"strategy":62}'::jsonb,
        '{"strategy":0.62}'::jsonb, '{"local":72}'::jsonb,
        '[{"characterId":"character-three-kingdoms","score":72}]'::jsonb,
        'character-three-kingdoms', 72,
        '{"headline":"semantic-three-kingdoms-corrected"}'::jsonb,
        'backup-result-1', '2026-09-20T07:00:00.000Z'
      )
    `;
    await sql`
      insert into profile_snapshots (
        id, owner_id, anonymous_owner_id, profile_version, source_fingerprint,
        data, generated_at
      ) values
        ('backup-profile-web', 'backup-user-web', null, 'STAGE_PROFILE_V2',
          'sha256:backup-profile-web',
          '{"profileVersion":"STAGE_PROFILE_V2","summary":"six-world-backup-semantic"}'::jsonb,
          '2026-09-20T10:00:00.000Z'),
        ('backup-profile-guest', null, 'backup-guest-active', 'STAGE_PROFILE_V2',
          'sha256:backup-profile-guest',
          '{"profileVersion":"STAGE_PROFILE_V2","summary":"guest-backup-semantic"}'::jsonb,
          '2026-09-20T10:05:00.000Z')
    `;
    await sql`
      insert into profile_sources (profile_id, result_id) values
        ('backup-profile-web', 'backup-result-1'),
        ('backup-profile-web', 'backup-result-2'),
        ('backup-profile-web', 'backup-result-3'),
        ('backup-profile-guest', 'backup-result-6')
    `;
    await sql`
      insert into share_links (
        id, public_code, owner_id, anonymous_owner_id, request_id, fingerprint,
        snapshot, source_result_id, source_profile_id, created_at
      ) values (
        'backup-share', ${'B'.repeat(43)}, 'backup-user-web', null,
        'backup-share-request', 'sha256:backup-share',
        '{"kind":"RESULT","schemaVersion":1}'::jsonb,
        'backup-result-1', null, '2026-09-20T10:00:00.000Z'
      )
    `;
    await sql`
      insert into referral_attributions (
        id, source_share_id, inviter_id, invitee_anonymous_id, invitee_id,
        attributed_at, qualified_at, qualifying_attempt_id, status
      ) values (
        'backup-referral', 'backup-share', 'backup-user-web', 'backup-guest-active', null,
        '2026-09-20T10:00:00.000Z', null, null, 'ATTRIBUTED'
      )
    `;
    await sql`
      insert into products (
        id, type, title, description, price_cents, currency, status, entitlements,
        availability, energy_cost, membership_included, local_test_only, revision,
        created_at, updated_at
      ) values (
        'backup-product', 'TEST_ACCESS', 'Backup fixture', 'isolated only', 100, 'CNY',
        'ACTIVE',
        '[{"type":"TEST_ACCESS","resourceId":"three-kingdoms-core","durationDays":null}]'::jsonb,
        'PAID', null, false, true, 1,
        '2026-09-20T10:00:00.000Z', '2026-09-20T10:00:00.000Z'
      )
    `;
    await sql`
      insert into orders (
        id, buyer_id, product_id, offer_id, request_id, fingerprint, product_snapshot,
        amount_cents, currency, status, created_at, expires_at, paid_at
      ) values
        ('backup-order-paid', 'backup-user-web', 'backup-product', null,
          'backup-order-request', 'sha256:backup-order',
          '{"id":"backup-product","title":"Backup fixture","entitlements":[{"type":"TEST_ACCESS","resourceId":"three-kingdoms-core","durationDays":null}]}'::jsonb,
          100, 'CNY', 'CREATED', '2026-09-20T10:00:00.000Z',
          '2026-09-21T10:00:00.000Z', null),
        ('backup-order-open', 'backup-user-wechat', 'backup-product', null,
          'backup-order-open-request', 'sha256:backup-order-open',
          '{"id":"backup-product","title":"Backup fixture","entitlements":[{"type":"TEST_ACCESS","resourceId":"three-kingdoms-core","durationDays":null}]}'::jsonb,
          100, 'CNY', 'CREATED', '2026-09-20T10:05:00.000Z',
          '2026-09-21T10:05:00.000Z', null)
    `;
    await sql`
      update orders set status = 'PENDING_PAYMENT' where id = 'backup-order-paid'
    `;
    await sql`
      update orders
      set status = 'PAID', paid_at = '2026-09-20T10:00:00.000Z'
      where id = 'backup-order-paid'
    `;
    await sql`
      insert into payment_attempts (
        id, order_id, provider, provider_transaction_id, status, created_at, completed_at
      ) values (
        'backup-payment', 'backup-order-paid', 'mock', 'backup-provider-transaction',
        'PENDING', '2026-09-20T10:00:00.000Z', null
      )
    `;
    await sql`
      update payment_attempts
      set status = 'COMPLETED', completed_at = '2026-09-20T10:00:00.000Z'
      where id = 'backup-payment'
    `;
    await sql`
      insert into reward_ledger (
        id, owner_id, kind, amount, reason, source_type, source_id,
        idempotency_key, reverses_entry_id, created_at
      ) values (
        'backup-reward', 'backup-user-web', 'EARN', 10, 'backup account reward',
        'OFFICIAL_GIFT', 'backup-official-gift', 'backup-reward-request', null,
        '2026-09-20T10:00:00.000Z'
      )
    `;
    await sql`
      insert into entitlements (
        id, owner_id, product_id, type, resource_id, starts_at, expires_at,
        source_type, source_id, revoked_at, created_at
      ) values (
        'backup-entitlement', 'backup-user-web', 'backup-product', 'TEST_ACCESS',
        'three-kingdoms-core', '2026-09-20T10:00:00.000Z', null,
        'ORDER', 'backup-order-paid', null, '2026-09-20T10:00:00.000Z'
      )
    `;
    await sql`
      insert into analytics_events (
        id, name, user_id, anonymous_id, world_id, test_id, version,
        share_id, dedupe_key, occurred_at
      ) values
        ('backup-analytics-user', 'result_viewed', 'backup-user-web', null,
          'three-kingdoms', 'test-three-kingdoms', 'test-v1', null,
          'backup-analytics-user-dedupe', '2026-09-20T10:00:00.000Z'),
        ('backup-analytics-guest', 'test_completed', null, 'backup-guest-active',
          'afterlight', 'test-afterlight', 'test-v6', null,
          'backup-analytics-guest-dedupe', '2026-09-20T10:05:00.000Z'),
        ('backup-analytics-share', 'share_opened', null, null,
          'three-kingdoms', 'test-three-kingdoms', 'test-v1', 'backup-share',
          'backup-analytics-share-dedupe', '2026-09-20T10:10:00.000Z')
    `;
    await sql`
      insert into account_deletion_requests (
        id, user_id, idempotency_key, authority_token_hash, request_fingerprint,
        status, requested_at, completed_at, deleted_attempt_count,
        deleted_result_snapshot_count, revoked_session_count
      ) values (
        'backup-deletion-audit', 'backup-user-deleted', 'backup-delete-request',
        'sha256:backup-deleted-authority', 'sha256:backup-deletion-fingerprint',
        'completed', '2026-09-10T08:00:00.000Z', '2026-09-10T08:00:00.000Z', 2, 2, 1
      )
    `;
  });
}

async function backupSnapshot(client) {
  const counts = await client`
    select
      (select count(*)::int from users) as users,
      (select count(*)::int from auth_identities) as "authIdentities",
      (select count(*)::int from web_credentials) as "webCredentials",
      (select count(*)::int from auth_session_credentials) as "authSessions",
      (select count(*)::int from anonymous_identities) as guests,
      (select count(*)::int from guest_session_credentials) as "guestSessions",
      (select count(*)::int from identity_claims) as claims,
      (select count(*)::int from test_attempts) as attempts,
      (select count(*)::int from answers) as answers,
      (select count(*)::int from result_snapshots) as "resultSnapshots",
      (select count(*)::int from profile_snapshots) as "profileSnapshots",
      (select count(*)::int from profile_sources) as "profileSources",
      (select count(*)::int from share_links) as shares,
      (select count(*)::int from referral_attributions) as referrals,
      (select count(*)::int from orders) as orders,
      (select count(*)::int from payment_attempts) as payments,
      (select count(*)::int from reward_ledger) as rewards,
      (select count(*)::int from entitlements) as entitlements,
      (select count(*)::int from analytics_events) as analytics,
      (select count(*)::int from account_deletion_requests) as "accountLifecycleRecords"
  `;
  const semanticRows = await client`
    select attempt.id as "attemptId", attempt.world_id as "worldId",
      attempt.test_version as "testVersion", attempt.model_version as "modelVersion",
      attempt.result_template_version as "resultTemplateVersion",
      result.id as "resultId", result.answer_set_digest as "answerSetDigest",
      result.raw_dimension_scores as "rawDimensionScores",
      result.normalized_dimension_scores as "normalizedDimensionScores",
      result.local_dimension_scores as "localDimensionScores",
      result.top_matches as "topMatches", result.final_character_id as "finalCharacterId",
      result.match_score as "matchScore", result.result_content_snapshot as "content",
      result.supersedes_result_snapshot_id as "supersedesResultSnapshotId"
    from test_attempts attempt
    join result_snapshots result on result.attempt_id = attempt.id
    order by attempt.id, result.created_at, result.id
  `;
  const profileRows = await client`
    select profile.id, profile.owner_id as "ownerId",
      profile.anonymous_owner_id as "anonymousOwnerId",
      profile.profile_version as "profileVersion", profile.data,
      array_agg(source.result_id order by source.result_id) as "resultIds"
    from profile_snapshots profile
    join profile_sources source on source.profile_id = profile.id
    group by profile.id
    order by profile.id
  `;
  const relationshipRows = await client`
    select
      (select jsonb_agg(jsonb_build_object('claim', id, 'guest', anonymous_identity_id,
        'user', target_user_id) order by id) from identity_claims) as claims,
      (select jsonb_agg(jsonb_build_object('share', id, 'owner', owner_id,
        'result', source_result_id) order by id) from share_links) as shares,
      (select jsonb_agg(jsonb_build_object('referral', id, 'share', source_share_id,
        'inviter', inviter_id, 'guest', invitee_anonymous_id) order by id)
        from referral_attributions) as referrals,
      (select jsonb_agg(jsonb_build_object('order', id, 'buyer', buyer_id,
        'status', status) order by id) from orders) as orders,
      (select jsonb_agg(jsonb_build_object('reward', id, 'owner', owner_id,
        'sourceType', source_type, 'sourceId', source_id) order by id)
        from reward_ledger) as rewards,
      (select jsonb_agg(jsonb_build_object('audit', id, 'user', user_id,
        'status', status) order by id) from account_deletion_requests) as lifecycle
  `;
  const orphanRows = await client`
    select
      (select count(*) from web_credentials row
        left join auth_identities parent on parent.id = row.auth_identity_id
        where parent.id is null) +
      (select count(*) from auth_session_credentials row
        left join users parent on parent.id = row.user_id where parent.id is null) +
      (select count(*) from identity_claims row
        left join users parent on parent.id = row.target_user_id where parent.id is null) +
      (select count(*) from test_attempts row
        left join users parent on parent.id = row.user_id
        where row.user_id is not null and parent.id is null) +
      (select count(*) from result_snapshots row
        left join test_attempts parent on parent.id = row.attempt_id where parent.id is null) +
      (select count(*) from profile_sources row
        left join profile_snapshots parent on parent.id = row.profile_id where parent.id is null) +
      (select count(*) from share_links row
        left join result_snapshots parent on parent.id = row.source_result_id
        where row.source_result_id is not null and parent.id is null) +
      (select count(*) from referral_attributions row
        left join share_links parent on parent.id = row.source_share_id where parent.id is null) +
      (select count(*) from orders row
        left join users parent on parent.id = row.buyer_id where parent.id is null) +
      (select count(*) from payment_attempts row
        left join orders parent on parent.id = row.order_id where parent.id is null) +
      (select count(*) from reward_ledger row
        left join users parent on parent.id = row.owner_id where parent.id is null) +
      (select count(*) from account_deletion_requests row
        left join users parent on parent.id = row.user_id where parent.id is null)
      as "orphanCount"
  `;
  const worldIds = [...new Set(semanticRows.map((row) => row.worldId))].sort();
  const semantic = stableValue({ semanticRows, profileRows });
  const relationships = stableValue(relationshipRows[0]);
  return {
    counts: stableValue(counts[0]),
    worldIds,
    semanticFingerprint: fingerprint(semantic),
    relationshipFingerprint: fingerprint(relationships),
    fullFingerprint: fingerprint({ counts: counts[0], semantic, relationships }),
    historyVersions: semanticRows.map((row) => ({
      attemptId: row.attemptId,
      testVersion: row.testVersion,
      modelVersion: row.modelVersion,
      resultTemplateVersion: row.resultTemplateVersion,
      supersedesResultSnapshotId: row.supersedesResultSnapshotId,
    })),
    orphanCount: Number(orphanRows[0]?.orphanCount ?? -1),
  };
}

function requirePass(condition, message, details) {
  if (!condition) throw new Error(`${message}: ${JSON.stringify(details)}`);
}

prepareGate12Migrations();
const admin = postgres(adminUrl.toString(), {
  max: 1,
  connect_timeout: 5,
  onnotice: () => {},
});
const openClients = new Set();
let dumpRemoved = false;
let evidence;

try {
  await createDatabase(admin, databaseNames.clean);
  const clean = connect(databaseNames.clean);
  openClients.add(clean);
  await applyMigrations(clean, fullMigrationsFolder);
  await applyMigrations(clean, fullMigrationsFolder);
  const cleanInspection = await gate13SchemaInspection(clean);
  requirePass(cleanInspection.valid, 'Fresh migration inspection failed', cleanInspection);
  await clean.end({ timeout: 5 });
  openClients.delete(clean);
  await dropDatabase(admin, databaseNames.clean);

  await createDatabase(admin, databaseNames.upgrade);
  const upgrade = connect(databaseNames.upgrade);
  openClients.add(upgrade);
  await applyMigrations(upgrade, gate12MigrationsFolder);
  const upgradeStatusBefore = await readMigrationStatus(upgrade);
  requirePass(
    !upgradeStatusBefore.compatible &&
      upgradeStatusBefore.pendingMigrations.includes('0014_gate_13_web_credentials'),
    'Gate 12 upgrade source was not classified as pending 0014',
    upgradeStatusBefore,
  );
  const frozenTables = ['test_attempts', 'result_snapshots', 'profile_snapshots'];
  const frozenShapeBefore = await tableShape(upgrade, frozenTables);
  await seedUpgradeFixture(upgrade);
  const upgradeDataBefore = await upgradeSnapshot(upgrade);
  await applyMigrations(upgrade, fullMigrationsFolder);
  const upgradeInspection = await gate13SchemaInspection(upgrade);
  const frozenShapeAfter = await tableShape(upgrade, frozenTables);
  const upgradeDataAfter = await upgradeSnapshot(upgrade);
  const webCredentialCountAfterUpgrade = await upgrade`
    select count(*)::int as count from web_credentials
  `;
  const upgradeVerification = {
    schemaValid: upgradeInspection.valid,
    dataFingerprintMatches: upgradeDataBefore.fingerprint === upgradeDataAfter.fingerprint,
    frozenSchemaShapeMatches: fingerprint(frozenShapeBefore) === fingerprint(frozenShapeAfter),
    preExistingWebCredentialCount: Number(webCredentialCountAfterUpgrade[0]?.count ?? -1),
    representativeRelationshipRows: upgradeDataAfter.relationships.length,
  };
  requirePass(
    upgradeVerification.schemaValid &&
      upgradeVerification.dataFingerprintMatches &&
      upgradeVerification.frozenSchemaShapeMatches &&
      upgradeVerification.preExistingWebCredentialCount === 0 &&
      upgradeVerification.representativeRelationshipRows === 1,
    'Gate 12 to Gate 13 upgrade verification failed',
    upgradeVerification,
  );
  await upgrade.end({ timeout: 5 });
  openClients.delete(upgrade);
  await dropDatabase(admin, databaseNames.upgrade);

  await createDatabase(admin, databaseNames.partialFailure);
  const partial = connect(databaseNames.partialFailure);
  openClients.add(partial);
  await applyMigrations(partial, gate12MigrationsFolder);
  await partial`
    insert into users (id, status, created_at)
    values ('failure-fixture-user', 'active', '2026-09-20T10:00:00.000Z')
  `;
  await partial`create table web_credentials (id integer primary key)`;
  const partialMarkerBefore = await partial`
    select id, status, created_at as "createdAt" from users where id = 'failure-fixture-user'
  `;
  const partialStatusBefore = await readMigrationStatus(partial);
  const partialCli = spawnDatabaseScript(
    'migration-status.mjs',
    databaseUrl(databaseNames.partialFailure),
    ['--require-current'],
  );
  const incompatibleMigration = spawnDatabaseScript(
    'migrate.mjs',
    databaseUrl(databaseNames.partialFailure),
  );
  const partialStatusAfter = await readMigrationStatus(partial);
  const partialMarkerAfter = await partial`
    select id, status, created_at as "createdAt" from users where id = 'failure-fixture-user'
  `;
  const partialFailureVerification = {
    statusBeforeCompatible: partialStatusBefore.compatible,
    statusAfterCompatible: partialStatusAfter.compatible,
    pendingMigrations: partialStatusAfter.pendingMigrations,
    statusCommand: partialCli,
    migrationCommand: incompatibleMigration,
    sourceFixtureUnchanged: fingerprint(partialMarkerBefore) === fingerprint(partialMarkerAfter),
  };
  requirePass(
    !partialFailureVerification.statusBeforeCompatible &&
      !partialFailureVerification.statusAfterCompatible &&
      partialCli.exitCode === 2 &&
      partialCli.compatibilityFailureReported &&
      !partialCli.successMarkerPresent &&
      incompatibleMigration.exitCode !== 0 &&
      !incompatibleMigration.successMarkerPresent &&
      partialFailureVerification.sourceFixtureUnchanged,
    'Partially applied/incompatible migration did not fail closed',
    partialFailureVerification,
  );
  await partial.end({ timeout: 5 });
  openClients.delete(partial);
  await dropDatabase(admin, databaseNames.partialFailure);

  await createDatabase(admin, databaseNames.wrongVersion);
  const wrongVersion = connect(databaseNames.wrongVersion);
  openClients.add(wrongVersion);
  await applyMigrations(wrongVersion, fullMigrationsFolder);
  await wrongVersion`
    insert into users (id, status, created_at)
    values ('wrong-version-fixture-user', 'active', '2026-09-20T10:00:00.000Z')
  `;
  const wrongMarkerBefore = await wrongVersion`
    select id, status, created_at as "createdAt"
    from users where id = 'wrong-version-fixture-user'
  `;
  await wrongVersion`
    update drizzle.__drizzle_migrations
    set hash = ${'0'.repeat(64)}
    where created_at = ${plan.required.requiredMigrationTimestamp}
  `;
  const wrongStatus = await readMigrationStatus(wrongVersion);
  const wrongCli = spawnDatabaseScript(
    'migration-status.mjs',
    databaseUrl(databaseNames.wrongVersion),
    ['--require-current'],
  );
  const wrongMarkerAfter = await wrongVersion`
    select id, status, created_at as "createdAt"
    from users where id = 'wrong-version-fixture-user'
  `;
  const wrongVersionVerification = {
    compatible: wrongStatus.compatible,
    hashMismatches: wrongStatus.hashMismatches,
    statusCommand: wrongCli,
    sourceFixtureUnchanged: fingerprint(wrongMarkerBefore) === fingerprint(wrongMarkerAfter),
  };
  requirePass(
    !wrongVersionVerification.compatible &&
      wrongVersionVerification.hashMismatches.some(
        (entry) => entry.tag === plan.required.requiredMigrationTag,
      ) &&
      wrongCli.exitCode === 2 &&
      wrongCli.compatibilityFailureReported &&
      !wrongCli.successMarkerPresent &&
      wrongVersionVerification.sourceFixtureUnchanged,
    'Wrong migration receipt did not fail closed',
    wrongVersionVerification,
  );
  await wrongVersion.end({ timeout: 5 });
  openClients.delete(wrongVersion);
  await dropDatabase(admin, databaseNames.wrongVersion);

  const unavailableUrl = new URL(rootUrl);
  unavailableUrl.port = '1';
  unavailableUrl.pathname = '/answer_mystery_gate13_f2_unavailable_test';
  const unavailable = spawnDatabaseScript('migration-status.mjs', unavailableUrl.toString(), [
    '--require-current',
  ]);
  const invalidCredentialUrl = new URL(rootUrl);
  invalidCredentialUrl.password = 'intentionally-invalid-gate13-f2-password';
  const invalidCredentials = spawnDatabaseScript(
    'migration-status.mjs',
    invalidCredentialUrl.toString(),
    ['--require-current'],
  );
  const connectionFailureVerification = { unavailable, invalidCredentials };
  requirePass(
    unavailable.exitCode !== 0 &&
      unavailable.compatibilityFailureReported &&
      !unavailable.successMarkerPresent &&
      invalidCredentials.exitCode !== 0 &&
      invalidCredentials.compatibilityFailureReported &&
      !invalidCredentials.successMarkerPresent,
    'Database connection failures did not fail closed',
    connectionFailureVerification,
  );

  await createDatabase(admin, databaseNames.backupSource);
  let source = connect(databaseNames.backupSource);
  openClients.add(source);
  await applyMigrations(source, fullMigrationsFolder);
  await seedBackupFixture(source);
  const sourceSchema = await readMigrationStatus(source);
  const sourceSnapshot = await backupSnapshot(source);
  const expectedWorlds = [
    'afterlight',
    'greek-myth',
    'honor-of-kings',
    'journey-west',
    'shanhai',
    'three-kingdoms',
  ];
  requirePass(
    sourceSchema.compatible &&
      sourceSnapshot.orphanCount === 0 &&
      JSON.stringify(sourceSnapshot.worldIds) === JSON.stringify(expectedWorlds),
    'Backup source fixture is incomplete',
    { sourceSchema, sourceSnapshot },
  );

  const postgresVersion = dockerExec('postgres', '--version');
  const pgDumpVersion = dockerExec('pg_dump', '--version');
  const pgRestoreVersion = dockerExec('pg_restore', '--version');
  const backupStartedAt = new Date().toISOString();
  dockerExec(
    'pg_dump',
    '-U',
    rootUrl.username,
    '-d',
    databaseNames.backupSource,
    '-Fc',
    '-f',
    dumpPath,
  );
  const backupSizeBytes = Number(dockerExec('stat', '-c', '%s', dumpPath));
  const backupChecksum = dockerExec('sha256sum', dumpPath).split(/\s+/)[0];
  requirePass(
    Number.isSafeInteger(backupSizeBytes) &&
      backupSizeBytes > 0 &&
      /^[a-f0-9]{64}$/.test(backupChecksum),
    'Backup artifact metadata is invalid',
    { backupSizeBytes, backupChecksum },
  );
  await source.end({ timeout: 5 });
  openClients.delete(source);
  source = undefined;
  await dropDatabase(admin, databaseNames.backupSource);
  const sourceExistsRows = await admin`
    select count(*)::int as count from pg_database where datname = ${databaseNames.backupSource}
  `;
  const sourceDestroyedBeforeRestore = Number(sourceExistsRows[0]?.count ?? -1) === 0;
  requirePass(sourceDestroyedBeforeRestore, 'Backup source still exists before restore', {
    sourceExistsRows,
  });

  await createDatabase(admin, databaseNames.restoreTarget);
  dockerExec(
    'pg_restore',
    '-U',
    rootUrl.username,
    '-d',
    databaseNames.restoreTarget,
    '--exit-on-error',
    dumpPath,
  );
  const restored = connect(databaseNames.restoreTarget);
  openClients.add(restored);
  const restoredSchema = await readMigrationStatus(restored);
  const restoredSnapshot = await backupSnapshot(restored);
  const restoreVerification = {
    schemaCompatible: restoredSchema.compatible,
    countsMatch: JSON.stringify(sourceSnapshot.counts) === JSON.stringify(restoredSnapshot.counts),
    worldsMatch:
      JSON.stringify(sourceSnapshot.worldIds) === JSON.stringify(restoredSnapshot.worldIds),
    relationshipFingerprintMatches:
      sourceSnapshot.relationshipFingerprint === restoredSnapshot.relationshipFingerprint,
    semanticFingerprintMatches:
      sourceSnapshot.semanticFingerprint === restoredSnapshot.semanticFingerprint,
    fullFingerprintMatches: sourceSnapshot.fullFingerprint === restoredSnapshot.fullFingerprint,
    historyVersionsMatch:
      JSON.stringify(sourceSnapshot.historyVersions) ===
      JSON.stringify(restoredSnapshot.historyVersions),
    sourceOrphanCount: sourceSnapshot.orphanCount,
    restoredOrphanCount: restoredSnapshot.orphanCount,
    frozenSemanticDiff:
      sourceSnapshot.semanticFingerprint === restoredSnapshot.semanticFingerprint ? 0 : 1,
    reconnectedWith: 'postgres-js plus application migration-status layer',
  };
  requirePass(
    restoreVerification.schemaCompatible &&
      restoreVerification.countsMatch &&
      restoreVerification.worldsMatch &&
      restoreVerification.relationshipFingerprintMatches &&
      restoreVerification.semanticFingerprintMatches &&
      restoreVerification.fullFingerprintMatches &&
      restoreVerification.historyVersionsMatch &&
      restoreVerification.sourceOrphanCount === 0 &&
      restoreVerification.restoredOrphanCount === 0 &&
      restoreVerification.frozenSemanticDiff === 0,
    'Clean restore verification failed',
    restoreVerification,
  );
  await restored.end({ timeout: 5 });
  openClients.delete(restored);
  await dropDatabase(admin, databaseNames.restoreTarget);
  dockerExec('rm', '-f', dumpPath);
  dockerExec('test', '!', '-e', dumpPath);
  dumpRemoved = true;

  evidence = {
    gate: 'GATE13_F2_DATA_PRIVACY_MIGRATION_BACKUP_RECOVERY',
    status: 'PASS_ISOLATED_LOCAL_POSTGRESQL',
    generatedAt: new Date().toISOString(),
    scope: 'DISPOSABLE_LOOPBACK_TEST_DATABASES_ONLY',
    container: {
      image: containerMetadata.Config.Image,
      scopeLabel: containerMetadata.Config.Labels['answer-mystery.scope'],
      loopbackOnly: loopbackBindingsOnly,
    },
    cleanMigration: {
      status: 'PASS',
      migrationRerunNoOp: cleanInspection.status.pendingMigrations.length === 0,
      inspection: cleanInspection,
    },
    upgradeMigration: {
      status: 'PASS',
      seededBefore0014: true,
      before: upgradeDataBefore,
      after: upgradeDataAfter,
      verification: upgradeVerification,
    },
    migrationFailureBehavior: {
      status: 'PASS_FAIL_CLOSED',
      partialOrIncompatible: partialFailureVerification,
      wrongVersionOrHash: wrongVersionVerification,
      connectionFailures: connectionFailureVerification,
      destructiveAutoRepairAdded: false,
    },
    backup: {
      status: 'PASS_ACTUAL_PG_DUMP',
      postgresVersion,
      pgDumpVersion,
      pgRestoreVersion,
      format: 'PostgreSQL custom archive (-Fc)',
      commandShape:
        'docker exec <gate13-f2-container> pg_dump -U <redacted-user> -d <temporary-source> -Fc -f <temporary-dump>',
      startedAt: backupStartedAt,
      sizeBytes: backupSizeBytes,
      sha256: backupChecksum,
      dumpRetained: false,
      source: sourceSnapshot,
    },
    restore: {
      status: 'PASS_ACTUAL_CLEAN_RESTORE',
      commandShape:
        'docker exec <gate13-f2-container> pg_restore -U <redacted-user> -d <clean-target> --exit-on-error <temporary-dump>',
      sourceDestroyedBeforeRestore,
      targetCreatedAfterSourceDestroy: true,
      restored: restoredSnapshot,
      verification: restoreVerification,
    },
    productionDataAccessed: false,
    productionDatabaseTouched: false,
    productionInfrastructureConfigured: false,
    targetRpo: 'HUMAN_BLOCKED',
    targetRto: 'HUMAN_BLOCKED',
  };

  mkdirSync(evidenceRoot, { recursive: true });
  const jsonPath = path.join(evidenceRoot, 'f2-data-lifecycle.json');
  writeFileSync(jsonPath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
  const markdown = `# Gate 13 F2 PostgreSQL Rehearsal Evidence

- Status: \`${evidence.status}\`
- Scope: disposable loopback-only PostgreSQL; no production data or database access
- Clean migration: \`PASS\` through \`0015_gate_13_data_lifecycle\` (including accepted \`0014_gate_13_web_credentials\`)
- Upgrade migration: \`PASS\` with representative Gate 12 data seeded before 0014
- Controlled migration failures: \`PASS_FAIL_CLOSED\`
- Actual backup: \`pg_dump -Fc\`, ${backupSizeBytes} bytes, SHA-256 \`${backupChecksum}\`
- Source destroyed before restore: \`YES\`
- Actual independent restore: \`PASS\`
- Restored relationship fingerprint: \`${restoredSnapshot.relationshipFingerprint}\`
- Restored semantic fingerprint: \`${restoredSnapshot.semanticFingerprint}\`
- Frozen semantic diff: \`0\`
- Temporary dump retained: \`NO\`
- TARGET_RPO: \`HUMAN_BLOCKED\`
- TARGET_RTO: \`HUMAN_BLOCKED\`

Commands are recorded only as redacted shapes in the JSON receipt. The actual rehearsal used the
PostgreSQL tools inside the dedicated container and reconnected to the restored target through
postgres-js plus the application migration-status layer.
`;
  writeFileSync(path.join(evidenceRoot, 'f2-data-lifecycle.md'), markdown, 'utf8');
  process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
} finally {
  for (const client of openClients) {
    await client.end({ timeout: 5 }).catch(() => {});
  }
  for (const name of Object.values(databaseNames)) {
    await dropDatabase(admin, name).catch(() => {});
  }
  if (!dumpRemoved) {
    try {
      dockerExec('rm', '-f', dumpPath);
    } catch {
      // Best-effort cleanup after a failed rehearsal; no dump is written into the repository.
    }
  }
  await admin.end({ timeout: 5 }).catch(() => {});
  rmSync(temporaryMigrationRoot, { recursive: true, force: true });
}

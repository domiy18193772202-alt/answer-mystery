import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { requireLocalDatabaseUrl } from '../../packages/database/scripts/database-url-guard.mjs';
import {
  readMigrationStatus,
  withMigrationLock,
} from '../../packages/database/scripts/migration-support.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migrationsFolder = path.join(root, 'packages', 'database', 'drizzle');
const evidenceRoot = path.join(
  root,
  'review',
  'GATE12_PRODUCTION_RELEASE_CANDIDATE_MEGA',
  'evidence',
);
const container = process.env.GATE12_POSTGRES_CONTAINER ?? '';
if (!/^answer-mystery-[a-z0-9-]*postgres[a-z0-9-]*$/.test(container)) {
  throw new Error('GATE12_POSTGRES_CONTAINER must name an Answer Mystery PostgreSQL container');
}
const { raw } = requireLocalDatabaseUrl({ requireTestName: true });
const rootUrl = new URL(raw);
const adminUrl = new URL(rootUrl);
adminUrl.pathname = '/postgres';
const inspection = spawnSync('docker', ['inspect', container], {
  encoding: 'utf8',
  windowsHide: true,
});
if (inspection.status !== 0) throw new Error('Gate 12 restore container is unavailable');
const containerMetadata = JSON.parse(inspection.stdout)[0];
const portBindings = containerMetadata?.HostConfig?.PortBindings?.['5432/tcp'] ?? [];
const loopbackBindingsOnly =
  portBindings.length > 0 &&
  portBindings.every((binding) => ['127.0.0.1', '::1'].includes(binding.HostIp));
const databasePortMatches = portBindings.some(
  (binding) => binding.HostPort === (rootUrl.port || '5432'),
);
if (
  containerMetadata?.State?.Running !== true ||
  containerMetadata?.Config?.Labels?.['answer-mystery.scope']?.endsWith('-local-test') !== true ||
  !containerMetadata?.Config?.Image?.startsWith('postgres:') ||
  !loopbackBindingsOnly ||
  !databasePortMatches
) {
  throw new Error('Gate 12 restore drill requires a running, loopback-only local-test container');
}
const suffix = randomUUID().replaceAll('-', '');
const sourceName = `answer_mystery_gate12_restore_source_${suffix}`;
const restoredName = `answer_mystery_gate12_restore_target_${suffix}`;
const dumpPath = `/tmp/answer-mystery-gate12-${suffix}.dump`;
const safeDatabaseName = /^answer_mystery_gate12_restore_(?:source|target)_[a-f0-9]{32}$/;
if (!safeDatabaseName.test(sourceName) || !safeDatabaseName.test(restoredName)) {
  throw new Error('Unsafe restore-drill database name');
}

function databaseUrl(name) {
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

function fingerprint(row) {
  return `sha256:${createHash('sha256').update(JSON.stringify(row)).digest('hex')}`;
}

async function createDatabase(admin, name) {
  if (!safeDatabaseName.test(name)) throw new Error('Unsafe create database target');
  await admin.unsafe(`create database "${name}"`);
}

async function dropDatabase(admin, name) {
  if (!safeDatabaseName.test(name)) throw new Error('Unsafe drop database target');
  await admin.unsafe(`drop database if exists "${name}" with (force)`);
}

async function integritySnapshot(client) {
  const counts = await client`
    select
      (select count(*)::int from result_snapshots) as "resultSnapshotCount",
      (select count(*)::int from auth_identities) as "identityMappingCount",
      (select count(*)::int from profile_snapshots) as "profileCheckpointCount",
      (select count(*)::int from identity_claims) as "claimHistoryCount",
      (select count(*)::int from share_links) as "shareLinkCount",
      (select count(*)::int from referral_attributions) as "referralAttributionCount",
      (select count(*)::int from rate_limit_buckets) as "rateLimitBucketCount"
  `;
  const facts = await client`
    select
      u.id as "userId",
      u.status as "userStatus",
      ai.provider,
      ai.provider_subject as "providerSubject",
      ta.test_version as "testVersion",
      ta.model_version as "modelVersion",
      ta.result_template_version as "resultTemplateVersion",
      rs.answer_set_digest as "answerSetDigest",
      rs.final_character_id as "finalCharacterId",
      ps.profile_version as "profileVersion",
      ps.source_fingerprint as "profileFingerprint",
      ic.request_fingerprint as "claimFingerprint"
    from users u
    join auth_identities ai on ai.user_id = u.id
    join identity_claims ic on ic.target_user_id = u.id
    join test_attempts ta on ta.user_id = u.id and ta.ownership_claim_id = ic.id
    join result_snapshots rs on rs.attempt_id = ta.id
    join profile_sources psrc on psrc.result_id = rs.id
    join profile_snapshots ps on ps.id = psrc.profile_id and ps.owner_id = u.id
    order by u.id, rs.id, ps.id
  `;
  const referralFacts = await client`
    select
      r.id,
      r.source_share_id as "sourceShareId",
      r.inviter_id as "inviterId",
      r.invitee_anonymous_id as "inviteeAnonymousId",
      r.invitee_id as "inviteeId",
      r.status,
      r.qualifying_attempt_id as "qualifyingAttemptId",
      s.owner_id as "shareOwnerId",
      s.source_result_id as "sourceResultId"
    from referral_attributions r
    join share_links s on s.id = r.source_share_id
    order by r.id
  `;
  const rateLimitFacts = await client`
    select
      namespace,
      key_hash as "keyHash",
      window_started_at as "windowStartedAt",
      expires_at as "expiresAt",
      request_count as "requestCount"
    from rate_limit_buckets
    order by namespace, key_hash
  `;
  const orphanRows = await client`
    select
      (select count(*) from auth_identities x left join users u on u.id = x.user_id where u.id is null) +
      (select count(*) from identity_claims x left join users u on u.id = x.target_user_id where u.id is null) +
      (select count(*) from identity_claims x left join anonymous_identities a on a.id = x.anonymous_identity_id where a.id is null) +
      (select count(*) from result_snapshots x left join test_attempts a on a.id = x.attempt_id where a.id is null) +
      (select count(*) from profile_sources x left join profile_snapshots p on p.id = x.profile_id where p.id is null) +
      (select count(*) from profile_sources x left join result_snapshots r on r.id = x.result_id where r.id is null) +
      (select count(*) from share_links x left join users u on u.id = x.owner_id where x.owner_id is not null and u.id is null) +
      (select count(*) from share_links x left join result_snapshots r on r.id = x.source_result_id where x.source_result_id is not null and r.id is null) +
      (select count(*) from referral_attributions x left join share_links s on s.id = x.source_share_id where s.id is null) +
      (select count(*) from referral_attributions x left join users u on u.id = x.inviter_id where x.inviter_id is not null and u.id is null) +
      (select count(*) from referral_attributions x left join anonymous_identities a on a.id = x.invitee_anonymous_id where x.invitee_anonymous_id is not null and a.id is null) +
      (select count(*) from referral_attributions x left join users u on u.id = x.invitee_id where x.invitee_id is not null and u.id is null)
      as "orphanCount"
  `;
  const canonicalFacts = facts.map((row) => ({ ...row }));
  const canonicalReferrals = referralFacts.map((row) => ({ ...row }));
  const canonicalRateLimits = rateLimitFacts.map((row) => ({
    ...row,
    windowStartedAt: new Date(row.windowStartedAt).toISOString(),
    expiresAt: new Date(row.expiresAt).toISOString(),
  }));
  const componentFingerprints = {
    core: fingerprint(canonicalFacts),
    referrals: fingerprint(canonicalReferrals),
    rateLimits: fingerprint(canonicalRateLimits),
  };
  return {
    counts: counts[0],
    fingerprint: fingerprint({
      core: canonicalFacts,
      referrals: canonicalReferrals,
      rateLimits: canonicalRateLimits,
    }),
    referralFacts: canonicalReferrals,
    rateLimitFacts: canonicalRateLimits,
    componentFingerprints,
    historyVersions: canonicalFacts.map((row) => ({
      testVersion: row.testVersion,
      modelVersion: row.modelVersion,
      resultTemplateVersion: row.resultTemplateVersion,
      profileVersion: row.profileVersion,
    })),
    orphanCount: Number(orphanRows[0]?.orphanCount ?? -1),
  };
}

const admin = postgres(adminUrl.toString(), { max: 1, connect_timeout: 5, onnotice: () => {} });
let source;
let restored;
let contender;
let evidence;
try {
  await createDatabase(admin, sourceName);
  source = postgres(databaseUrl(sourceName), { max: 1, connect_timeout: 5, onnotice: () => {} });
  await withMigrationLock(source, () => migrate(drizzle(source), { migrationsFolder }));
  await withMigrationLock(source, () => migrate(drizzle(source), { migrationsFolder }));
  const sourceSchema = await readMigrationStatus(source);

  contender = postgres(databaseUrl(sourceName), {
    max: 1,
    connect_timeout: 5,
    onnotice: () => {},
  });
  let concurrencyGuard = false;
  await withMigrationLock(source, async () => {
    try {
      await withMigrationLock(contender, async () => {});
    } catch (error) {
      concurrencyGuard =
        error instanceof Error && error.message === 'MIGRATION_CONCURRENCY_GUARD_LOCKED';
    }
  });
  if (!concurrencyGuard) throw new Error('Migration concurrency guard did not reject a contender');

  await source.begin(async (sql) => {
    await sql`
      insert into users (id, status, created_at)
      values ('restore-user-001', 'active', '2026-09-09T10:00:00.000Z')
    `;
    await sql`
      insert into auth_identities (
        id, user_id, provider, provider_subject, verified_at, created_at, disabled_at
      ) values (
        'restore-identity-001', 'restore-user-001', 'wechat', 'restore-openid-001',
        '2026-09-09T10:00:00.000Z', '2026-09-09T10:00:00.000Z', null
      )
    `;
    await sql`
      insert into auth_session_credentials (
        id, user_id, auth_identity_id, token_hash, token_hash_key_version,
        created_at, expires_at, revoked_at
      ) values (
        'restore-session-001', 'restore-user-001', 'restore-identity-001',
        'restore-token-hash-001', 'restore-key-v1', '2026-09-09T10:00:00.000Z',
        '2026-10-09T10:00:00.000Z', null
      )
    `;
    await sql`
      insert into anonymous_identities (id, status, created_at, last_seen_at, expires_at)
      values (
        'restore-anonymous-001', 'claimed', '2026-09-09T09:00:00.000Z',
        '2026-09-09T10:00:00.000Z', '2026-10-09T09:00:00.000Z'
      )
    `;
    await sql`
      insert into identity_claims (
        id, anonymous_identity_id, target_user_id, idempotency_key,
        request_fingerprint, claimed_attempt_count, completed_at
      ) values (
        'restore-claim-001', 'restore-anonymous-001', 'restore-user-001',
        'restore-claim-request-001', 'sha256:restore-claim-fingerprint-001', 1,
        '2026-09-09T10:00:00.000Z'
      )
    `;
    await sql`
      insert into identity_claim_requests (
        target_user_id, idempotency_key, claim_id, anonymous_identity_id,
        request_fingerprint, created_at
      ) values (
        'restore-user-001', 'restore-claim-request-001', 'restore-claim-001',
        'restore-anonymous-001', 'sha256:restore-claim-fingerprint-001',
        '2026-09-09T10:00:00.000Z'
      )
    `;
    await sql`
      insert into test_attempts (
        id, world_id, test_id, test_version, model_version, result_template_version,
        anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
        status, locale, started_at, completed_at
      ) values (
        'restore-attempt-001', 'restore-world-001', 'restore-test-001', 'test-version-7',
        'model-version-3', 'template-version-5', null, 'restore-user-001',
        'restore-anonymous-001', 'restore-claim-001', 'completed', 'zh-CN',
        '2026-09-09T09:30:00.000Z', '2026-09-09T10:00:00.000Z'
      )
    `;
    await sql`
      insert into result_snapshots (
        id, schema_version, attempt_id, test_version, model_version,
        result_template_version, answer_set_digest, raw_dimension_scores,
        normalized_dimension_scores, local_dimension_scores, top_matches,
        final_character_id, match_score, result_content_snapshot,
        supersedes_result_snapshot_id, created_at
      ) values (
        'restore-result-001', 1, 'restore-attempt-001', 'test-version-7',
        'model-version-3', 'template-version-5', 'sha256:restore-answer-set-001',
        '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '[]'::jsonb,
        'restore-character-001', 88.5, '{}'::jsonb, null,
        '2026-09-09T10:00:00.000Z'
      )
    `;
    await sql`
      insert into profile_snapshots (
        id, owner_id, anonymous_owner_id, profile_version, source_fingerprint,
        data, generated_at
      ) values (
        'restore-profile-001', 'restore-user-001', null, 'STAGE_PROFILE_V2',
        'sha256:restore-profile-source-001', '{"profileVersion":"STAGE_PROFILE_V2"}'::jsonb,
        '2026-09-09T10:00:00.000Z'
      )
    `;
    await sql`
      insert into profile_sources (profile_id, result_id)
      values ('restore-profile-001', 'restore-result-001')
    `;
    await sql`
      insert into anonymous_identities (id, status, created_at, last_seen_at, expires_at)
      values (
        'restore-referral-guest-002', 'active', '2026-09-09T10:00:00.000Z',
        '2026-09-09T10:00:00.000Z', '2026-10-09T10:00:00.000Z'
      )
    `;
    await sql`
      insert into share_links (
        id, public_code, owner_id, anonymous_owner_id, request_id, fingerprint,
        snapshot, source_result_id, source_profile_id, created_at
      ) values (
        'restore-share-001', ${'R'.repeat(43)}, 'restore-user-001', null,
        'restore-share-request-001', 'sha256:restore-share-fingerprint-001',
        '{"kind":"RESULT","schemaVersion":1}'::jsonb, 'restore-result-001', null,
        '2026-09-09T10:00:00.000Z'
      )
    `;
    await sql`
      insert into referral_attributions (
        id, source_share_id, inviter_id, invitee_anonymous_id, invitee_id,
        attributed_at, qualified_at, qualifying_attempt_id, status
      ) values (
        'restore-referral-001', 'restore-share-001', 'restore-user-001',
        'restore-referral-guest-002', null, '2026-09-09T10:01:00.000Z',
        null, null, 'ATTRIBUTED'
      )
    `;
    await sql`
      insert into rate_limit_buckets (
        namespace, key_hash, window_started_at, expires_at, request_count
      ) values (
        'gate12:restore-drill', ${'a'.repeat(64)}, '2026-09-09T10:00:00.000Z',
        '2026-09-09T11:00:00.000Z', 3
      )
    `;
  });

  const before = await integritySnapshot(source);
  const pgDumpVersion = dockerExec('pg_dump', '--version');
  const pgRestoreVersion = dockerExec('pg_restore', '--version');
  dockerExec('pg_dump', '-U', rootUrl.username, '-d', sourceName, '-Fc', '-f', dumpPath);
  await source.end({ timeout: 5 });
  source = undefined;
  await contender.end({ timeout: 5 });
  contender = undefined;
  await dropDatabase(admin, sourceName);

  await createDatabase(admin, restoredName);
  dockerExec('pg_restore', '-U', rootUrl.username, '-d', restoredName, '--exit-on-error', dumpPath);
  restored = postgres(databaseUrl(restoredName), {
    max: 1,
    connect_timeout: 5,
    onnotice: () => {},
  });
  const after = await integritySnapshot(restored);
  const restoredSchema = await readMigrationStatus(restored);
  const verification = {
    countsMatch: JSON.stringify(before.counts) === JSON.stringify(after.counts),
    fingerprintMatches: before.fingerprint === after.fingerprint,
    componentFingerprints: {
      before: before.componentFingerprints,
      after: after.componentFingerprints,
    },
    rateLimitFacts: {
      before: before.rateLimitFacts,
      after: after.rateLimitFacts,
    },
    historyVersionsMatch:
      JSON.stringify(before.historyVersions) === JSON.stringify(after.historyVersions),
    beforeOrphanCount: before.orphanCount,
    afterOrphanCount: after.orphanCount,
    sourceSchemaCompatible: sourceSchema.compatible,
    restoredSchemaCompatible: restoredSchema.compatible,
    sourceSchemaIsGate12:
      sourceSchema.requiredMigrationTag === '0013_gate_12_production_release_candidate',
    restoredSchemaIsGate12:
      restoredSchema.requiredMigrationTag === '0013_gate_12_production_release_candidate',
    referralAttributionCount: before.counts.referralAttributionCount,
    rateLimitBucketCount: before.counts.rateLimitBucketCount,
  };
  if (
    !verification.countsMatch ||
    !verification.fingerprintMatches ||
    !verification.historyVersionsMatch ||
    verification.beforeOrphanCount !== 0 ||
    verification.afterOrphanCount !== 0 ||
    !verification.sourceSchemaCompatible ||
    !verification.restoredSchemaCompatible ||
    !verification.sourceSchemaIsGate12 ||
    !verification.restoredSchemaIsGate12 ||
    verification.referralAttributionCount !== 1 ||
    verification.rateLimitBucketCount !== 1
  ) {
    throw new Error(`Restore integrity verification failed: ${JSON.stringify(verification)}`);
  }

  dockerExec('rm', '-f', dumpPath);
  dockerExec('test', '!', '-e', dumpPath);

  evidence = {
    gate: 'GATE12_PRODUCTION_RELEASE_CANDIDATE',
    status: 'PASS_ISOLATED_LOCAL_POSTGRESQL',
    containerScope: containerMetadata.Config.Labels['answer-mystery.scope'],
    scope: 'DISPOSABLE_LOOPBACK_TEST_DATABASES_ONLY',
    sourceDatabaseDestroyedBeforeRestore: true,
    migrationRerunNoOp: sourceSchema.pendingMigrations.length === 0,
    migrationConcurrencyGuard: concurrencyGuard,
    verification,
    schemaCompatibility: {
      before: sourceSchema,
      after: restoredSchema,
    },
    backupTools: { pgDumpVersion, pgRestoreVersion },
    before,
    after,
    dumpRetained: false,
    productionDataAccessed: false,
  };
  const evidencePath =
    process.env.GATE12_RESTORE_EVIDENCE_PATH ?? path.join(evidenceRoot, 'restore-drill.json');
  const absolute = path.resolve(root, evidencePath);
  const relative = path.relative(evidenceRoot, absolute);
  if (
    relative.startsWith('..') ||
    path.isAbsolute(relative) ||
    path.extname(absolute) !== '.json'
  ) {
    throw new Error('Restore evidence path must stay inside the Gate 12 evidence folder');
  }
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  await source?.end({ timeout: 5 }).catch(() => {});
  await contender?.end({ timeout: 5 }).catch(() => {});
  await restored?.end({ timeout: 5 }).catch(() => {});
  await dropDatabase(admin, sourceName).catch(() => {});
  await dropDatabase(admin, restoredName).catch(() => {});
  try {
    dockerExec('rm', '-f', dumpPath);
  } catch {
    // Best-effort final cleanup after the verified dump-removal step.
  }
  await admin.end({ timeout: 5 });
}

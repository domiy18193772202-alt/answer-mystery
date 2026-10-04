import { createHash, X509Certificate } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { isIP } from 'node:net';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIGRATION_LOCK_NAME = 'answer-mystery-production-migrations-v1';

function isPrivateDatabaseIp(hostname) {
  if (isIP(hostname) === 4) {
    const [first, second] = hostname.split('.').map(Number);
    return (
      first === 10 ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168)
    );
  }
  if (isIP(hostname) === 6) return /^(fc|fd)[0-9a-f:]+$/i.test(hostname);
  return true; // DNS names require separate VPC/private-resolution evidence.
}

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function assertMigrationSqlFileSet(tags, files) {
  const expected = tags.map((tag) => `${tag}.sql`).sort();
  const actual = files.filter((file) => file.endsWith('.sql')).sort();
  if (new Set(tags).size !== tags.length || JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('Migration journal/filesystem mismatch');
  }
}

export function assertNoDestructiveMigrationSql(filename, sql) {
  if (/\b(?:DROP\s+(?:TABLE|SCHEMA|DATABASE|COLUMN)|TRUNCATE|DELETE\s+FROM)\b/i.test(sql)) {
    throw new Error(`Destructive SQL requires separate Human review: ${filename}`);
  }
}

export function normalizedSqlSha256(bytes) {
  return createHash('sha256').update(bytes.toString('utf8').replaceAll('\r\n', '\n')).digest('hex');
}

export function validateHistoricalProvenance(manifest, entries) {
  const hash = /^[a-f0-9]{64}$/;
  if (
    manifest?.schemaVersion !== 1 ||
    manifest.policy !== 'EXPLICIT_APPLIED_HISTORY_ONLY' ||
    manifest.historicalMaxIndex !== 16 ||
    manifest.normalization !== 'CRLF_TO_LF_ONLY' ||
    manifest.pendingPolicy !== 'EXACT_CURRENT_RELEASE_BYTES' ||
    !Array.isArray(manifest.entries) ||
    new Set(manifest.entries.map((entry) => entry.migrationId)).size !== manifest.entries.length
  )
    throw new Error('INVALID_HISTORICAL_PROVENANCE');
  for (const historical of manifest.entries) {
    const entry = entries.find((item) => item.tag === historical.migrationId);
    if (
      !entry ||
      entry.index > 16 ||
      entry.index !== historical.index ||
      entry.timestamp !== historical.timestamp ||
      historical.acceptanceStatus !== 'EVIDENCE_VERIFIED_CANDIDATE_REVIEW_PENDING' ||
      ![
        historical.productionHistoricalRawSha256,
        historical.lockedSourceRawSha256,
        historical.normalizedContentSha256,
        historical.provenance?.retainedArtifactSha256,
        historical.provenance?.savedEvidenceSha256,
      ].every((value) => hash.test(value ?? '')) ||
      !/^[a-f0-9]{40}$/.test(historical.provenance?.sourceCommit ?? '') ||
      !historical.provenance?.retainedArtifact ||
      !historical.reason ||
      !Array.isArray(historical.acceptedSourceRawSha256) ||
      historical.acceptedSourceRawSha256.length === 0 ||
      historical.acceptedSourceRawSha256.some((value) => !hash.test(value))
    )
      throw new Error('INVALID_HISTORICAL_PROVENANCE');
    if (entry.normalizedContentSha256 !== historical.normalizedContentSha256)
      throw new Error('HISTORICAL_MIGRATION_CONTENT_DIVERGENCE');
    if (!historical.acceptedSourceRawSha256.includes(entry.sha256))
      throw new Error('UNREVIEWED_HISTORICAL_SOURCE_BYTES');
  }
  return manifest;
}

export function appliedMigrationHashAccepted(entry, rawHash, historicalProvenance) {
  if (entry.sha256 === rawHash) return true;
  const historical = historicalProvenance?.entries.find((item) => item.migrationId === entry.tag);
  return (
    !!historical &&
    entry.index <= 16 &&
    historical.timestamp === entry.timestamp &&
    historical.normalizedContentSha256 === entry.normalizedContentSha256 &&
    historical.acceptedSourceRawSha256.includes(entry.sha256) &&
    [historical.productionHistoricalRawSha256, historical.lockedSourceRawSha256].includes(rawHash)
  );
}

export function migrationPlan(packageRoot = PACKAGE_ROOT) {
  const migrationsFolder = join(packageRoot, 'drizzle');
  const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8'));
  const required = JSON.parse(readFileSync(join(packageRoot, 'schema-version.json'), 'utf8'));
  if (!Array.isArray(journal.entries) || journal.entries.length === 0) {
    throw new Error('Migration journal is empty');
  }
  const entries = journal.entries.map((entry, position) => {
    if (
      entry.idx !== position ||
      !Number.isSafeInteger(entry.when) ||
      typeof entry.tag !== 'string' ||
      !/^[0-9]{4}_[a-z0-9_]+$/.test(entry.tag) ||
      Number(entry.tag.slice(0, 4)) !== position
    ) {
      throw new Error(`Migration journal entry ${position} is invalid or out of order`);
    }
    const filename = `${entry.tag}.sql`;
    const absolutePath = join(migrationsFolder, filename);
    if (!existsSync(absolutePath)) throw new Error(`Migration file is missing: ${filename}`);
    const bytes = readFileSync(absolutePath);
    assertNoDestructiveMigrationSql(filename, bytes.toString('utf8'));
    return {
      index: entry.idx,
      tag: entry.tag,
      timestamp: entry.when,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      normalizedContentSha256: normalizedSqlSha256(bytes),
    };
  });
  assertMigrationSqlFileSet(
    entries.map((entry) => entry.tag),
    readdirSync(migrationsFolder),
  );
  for (let index = 1; index < entries.length; index += 1) {
    if (entries[index].timestamp <= entries[index - 1].timestamp) {
      throw new Error('Migration timestamps must be strictly increasing');
    }
  }
  const latest = entries.at(-1);
  if (
    latest.tag !== required.requiredMigrationTag ||
    latest.timestamp !== required.requiredMigrationTimestamp ||
    required.requiredMigrationCount !== entries.length ||
    !Array.isArray(required.requiredMigrationTimestamps) ||
    required.requiredMigrationTimestamps.length !== entries.length ||
    entries.some((entry, index) => required.requiredMigrationTimestamps[index] !== entry.timestamp)
  ) {
    throw new Error('Required schema version does not match the migration journal');
  }
  const provenancePath = join(packageRoot, 'historical-migration-provenance.json');
  const historicalProvenance = existsSync(provenancePath)
    ? validateHistoricalProvenance(JSON.parse(readFileSync(provenancePath, 'utf8')), entries)
    : null;
  return { migrationsFolder, required, entries, historicalProvenance };
}

export async function readMigrationStatus(client, plan = migrationPlan()) {
  const relation = await client`
    select to_regclass('drizzle.__drizzle_migrations')::text as relation
  `;
  if (!relation[0]?.relation) {
    return {
      compatible: false,
      requiredMigrationTag: plan.required.requiredMigrationTag,
      requiredMigrationTimestamp: plan.required.requiredMigrationTimestamp,
      currentMigrationTimestamp: null,
      appliedMigrationCount: 0,
      pendingMigrations: plan.entries.map((entry) => entry.tag),
      unexpectedMigrationTimestamps: [],
      duplicateMigrationTimestamps: [],
      hashMismatches: [],
      invalidMigrationRowCount: 0,
      appliedPrefixValid: true,
    };
  }
  const rows = await client`
    select id, hash, created_at as "createdAt"
    from drizzle.__drizzle_migrations
    order by id
  `;
  return evaluateMigrationRows(rows, plan);
}

export function evaluateMigrationRows(rows, plan) {
  const normalizedRows = rows.map((row) => ({
    id: Number(row.id),
    hash: typeof row.hash === 'string' ? row.hash : '',
    timestamp: Number(row.createdAt),
  }));
  const validRows = normalizedRows.filter(
    (row) => Number.isSafeInteger(row.id) && Number.isSafeInteger(row.timestamp) && row.hash !== '',
  );
  const invalidMigrationRowCount = normalizedRows.length - validRows.length;
  const expectedByTimestamp = new Map(plan.entries.map((entry) => [entry.timestamp, entry]));
  const timestampCounts = new Map();
  for (const row of validRows) {
    timestampCounts.set(row.timestamp, (timestampCounts.get(row.timestamp) ?? 0) + 1);
  }
  const appliedTimestamps = new Set(validRows.map((row) => row.timestamp));
  const unexpectedMigrationTimestamps = [...appliedTimestamps]
    .filter((timestamp) => !expectedByTimestamp.has(timestamp))
    .sort((left, right) => left - right);
  const duplicateMigrationTimestamps = [...timestampCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([timestamp]) => timestamp)
    .sort((left, right) => left - right);
  const hashMismatches = validRows
    .map((row) => {
      const expected = expectedByTimestamp.get(row.timestamp);
      return expected &&
        !appliedMigrationHashAccepted(expected, row.hash, plan.historicalProvenance)
        ? { tag: expected.tag, timestamp: row.timestamp }
        : null;
    })
    .filter(Boolean);
  const pendingMigrations = plan.entries
    .filter((entry) => !appliedTimestamps.has(entry.timestamp))
    .map((entry) => entry.tag);
  const appliedPrefixValid = validRows.every((row, index) => {
    const expected = plan.entries[index];
    return (
      expected?.timestamp === row.timestamp &&
      appliedMigrationHashAccepted(expected, row.hash, plan.historicalProvenance)
    );
  });
  const currentMigrationTimestamp = validRows.length
    ? Math.max(...validRows.map((row) => row.timestamp))
    : null;
  const compatible =
    invalidMigrationRowCount === 0 &&
    validRows.length === plan.entries.length &&
    pendingMigrations.length === 0 &&
    unexpectedMigrationTimestamps.length === 0 &&
    duplicateMigrationTimestamps.length === 0 &&
    hashMismatches.length === 0 &&
    appliedPrefixValid &&
    currentMigrationTimestamp === plan.required.requiredMigrationTimestamp;
  return {
    compatible,
    requiredMigrationTag: plan.required.requiredMigrationTag,
    requiredMigrationTimestamp: plan.required.requiredMigrationTimestamp,
    currentMigrationTimestamp,
    appliedMigrationCount: rows.length,
    pendingMigrations,
    unexpectedMigrationTimestamps,
    duplicateMigrationTimestamps,
    hashMismatches,
    invalidMigrationRowCount,
    appliedPrefixValid,
  };
}

export async function withMigrationLock(client, work) {
  const lock = await client`
    select pg_try_advisory_lock(hashtext(${MIGRATION_LOCK_NAME})::bigint) as acquired
  `;
  if (lock[0]?.acquired !== true) {
    throw new Error('MIGRATION_CONCURRENCY_GUARD_LOCKED');
  }
  try {
    return await work();
  } finally {
    await client`
      select pg_advisory_unlock(hashtext(${MIGRATION_LOCK_NAME})::bigint)
    `.catch(() => {});
  }
}

export function requireProductionStatusUrl(values = process.env) {
  if (values.ANSWER_MYSTERY_ENV !== 'PRODUCTION') {
    throw new Error('Production database preflight requires ANSWER_MYSTERY_ENV=PRODUCTION');
  }
  const hosting = values.ANSWER_MYSTERY_DATABASE_HOSTING;
  if (hosting !== 'SELF_HOSTED_SAME_HOST' && hosting !== 'MANAGED_REMOTE') {
    throw new Error(
      'Production database preflight requires explicit ANSWER_MYSTERY_DATABASE_HOSTING',
    );
  }
  if (!values.DATABASE_URL) throw new Error('Production migration requires DATABASE_URL');
  let url;
  try {
    url = new URL(values.DATABASE_URL);
  } catch {
    throw new Error('Production DATABASE_URL must be a valid PostgreSQL URL');
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('Production migration accepts only PostgreSQL');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const selfHosted = hosting === 'SELF_HOSTED_SAME_HOST';
  if (
    !selfHosted &&
    (hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      /^127\./.test(hostname) ||
      hostname === '::1')
  ) {
    throw new Error(
      'Production migration refuses loopback; use db:migrate for isolated local data',
    );
  }
  if (
    (selfHosted
      ? hostname !== '127.0.0.1' || (url.port !== '' && url.port !== '5432')
      : !isPrivateDatabaseIp(hostname)) ||
    !hostname ||
    hostname.includes(',') ||
    ['db', 'postgres', 'host.docker.internal', '0.0.0.0'].includes(hostname) ||
    /example|placeholder|replace|changeme|docker|\.invalid$|\.test$/i.test(hostname) ||
    /example|placeholder|replace|changeme|test-secret|synthetic|password|^(?:secret|test|postgres)$/i.test(
      decodeURIComponent(url.password),
    ) ||
    url.username !== 'answer_mystery_migrator' ||
    !url.password ||
    decodeURIComponent(url.pathname.slice(1)) !== 'answer_mystery' ||
    url.hash
  ) {
    throw new Error(
      selfHosted
        ? 'SELF_HOSTED_SAME_HOST migration URL requires 127.0.0.1:5432, migrator role, and database'
        : 'Production migration URL must use the migrator role, database, and a non-local host',
    );
  }
  const sslModes = url.searchParams.getAll('sslmode');
  const requiredSslMode = selfHosted ? 'disable' : 'verify-full';
  if (sslModes.length !== 1 || sslModes[0] !== requiredSslMode) {
    throw new Error(`Production migration requires DATABASE_URL sslmode=${requiredSslMode}`);
  }
  if ([...url.searchParams.keys()].some((key) => key !== 'sslmode')) {
    throw new Error(
      `Production migration URL permits only sslmode=${requiredSslMode} as a query parameter`,
    );
  }
  if (values.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    throw new Error('Production migration must verify TLS certificates');
  }
  if (!selfHosted && (!values.NODE_EXTRA_CA_CERTS || !isAbsolute(values.NODE_EXTRA_CA_CERTS))) {
    throw new Error('Production migration requires an absolute NODE_EXTRA_CA_CERTS path');
  }
  if (!selfHosted) {
    try {
      const pem = readFileSync(values.NODE_EXTRA_CA_CERTS, 'utf8');
      const certificates = pem.match(
        /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g,
      );
      if (
        !certificates?.length ||
        pem.replaceAll(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g, '').trim()
      ) {
        throw new Error('invalid PEM');
      }
      for (const certificate of certificates) {
        const parsed = new X509Certificate(certificate);
        if (!parsed.ca || Date.parse(parsed.validTo) <= Date.now()) throw new Error('invalid CA');
      }
    } catch {
      throw new Error('Production NODE_EXTRA_CA_CERTS must be a readable, valid CA PEM file');
    }
  }
  return values.DATABASE_URL;
}

export function productionDatabaseSslOption(values = process.env) {
  requireProductionStatusUrl(values);
  return values.ANSWER_MYSTERY_DATABASE_HOSTING === 'SELF_HOSTED_SAME_HOST' ? false : 'verify-full';
}

export function requireProductionMigrationUrl(values = process.env) {
  const url = requireProductionStatusUrl(values);
  if (values.ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM !== 'APPLY_ORDERED_MIGRATIONS') {
    throw new Error(
      'Production migration requires ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM=APPLY_ORDERED_MIGRATIONS',
    );
  }
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._-]{5,63}$/.test(
      values.ANSWER_MYSTERY_PRODUCTION_MIGRATION_CHANGE_ID ?? '',
    )
  ) {
    throw new Error(
      'Production migration requires an approved CHANGE_ID for this migration window',
    );
  }
  return url;
}

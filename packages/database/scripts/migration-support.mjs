import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIGRATION_LOCK_NAME = 'answer-mystery-production-migrations-v1';

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS_FOLDER = join(PACKAGE_ROOT, 'drizzle');

export function migrationPlan() {
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
  );
  const required = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'schema-version.json'), 'utf8'));
  if (!Array.isArray(journal.entries) || journal.entries.length === 0) {
    throw new Error('Migration journal is empty');
  }
  const entries = journal.entries.map((entry, position) => {
    if (
      entry.idx !== position ||
      !Number.isSafeInteger(entry.when) ||
      typeof entry.tag !== 'string' ||
      !/^[0-9]{4}_[a-z0-9_]+$/.test(entry.tag)
    ) {
      throw new Error(`Migration journal entry ${position} is invalid or out of order`);
    }
    const filename = `${entry.tag}.sql`;
    const absolutePath = join(MIGRATIONS_FOLDER, filename);
    if (!existsSync(absolutePath)) throw new Error(`Migration file is missing: ${filename}`);
    const bytes = readFileSync(absolutePath);
    return {
      index: entry.idx,
      tag: entry.tag,
      timestamp: entry.when,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  });
  for (let index = 1; index < entries.length; index += 1) {
    if (entries[index].timestamp <= entries[index - 1].timestamp) {
      throw new Error('Migration timestamps must be strictly increasing');
    }
  }
  const latest = entries.at(-1);
  if (
    latest.tag !== required.requiredMigrationTag ||
    latest.timestamp !== required.requiredMigrationTimestamp
  ) {
    throw new Error('Required schema version does not match the migration journal');
  }
  return { migrationsFolder: MIGRATIONS_FOLDER, required, entries };
}

export async function readMigrationStatus(client) {
  const plan = migrationPlan();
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
    };
  }
  const rows = await client`
    select created_at as "createdAt"
    from drizzle.__drizzle_migrations
    order by created_at
  `;
  const applied = new Set(rows.map((row) => Number(row.createdAt)));
  const currentMigrationTimestamp = rows.length
    ? Math.max(...rows.map((row) => Number(row.createdAt)))
    : null;
  return {
    compatible:
      currentMigrationTimestamp !== null &&
      currentMigrationTimestamp >= plan.required.requiredMigrationTimestamp,
    requiredMigrationTag: plan.required.requiredMigrationTag,
    requiredMigrationTimestamp: plan.required.requiredMigrationTimestamp,
    currentMigrationTimestamp,
    appliedMigrationCount: rows.length,
    pendingMigrations: plan.entries
      .filter((entry) => !applied.has(entry.timestamp))
      .map((entry) => entry.tag),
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

export function requireProductionMigrationUrl(values = process.env) {
  if (values.ANSWER_MYSTERY_ENV !== 'PRODUCTION') {
    throw new Error('Production migration requires ANSWER_MYSTERY_ENV=PRODUCTION');
  }
  if (values.ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM !== 'APPLY_ORDERED_MIGRATIONS') {
    throw new Error(
      'Production migration requires ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM=APPLY_ORDERED_MIGRATIONS',
    );
  }
  if (!values.DATABASE_URL) throw new Error('Production migration requires DATABASE_URL');
  const url = new URL(values.DATABASE_URL);
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('Production migration accepts only PostgreSQL');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (['localhost', '127.0.0.1', '::1'].includes(hostname)) {
    throw new Error(
      'Production migration refuses loopback; use db:migrate for isolated local data',
    );
  }
  if (!url.pathname || url.pathname === '/')
    throw new Error('Production database name is required');
  const sslModes = url.searchParams.getAll('sslmode');
  if (sslModes.length !== 1 || sslModes[0] !== 'verify-full') {
    throw new Error('Production migration requires DATABASE_URL sslmode=verify-full');
  }
  return values.DATABASE_URL;
}

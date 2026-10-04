import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { migrationPlan, readMigrationStatus } from './migration-support.mjs';
import { evaluateProductionMigrationPreflight } from './migration-preflight.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function loadTargetRelease(filename, expectedSha256, target) {
  const bytes = readFileSync(filename);
  if (!/^[a-f0-9]{64}$/.test(expectedSha256 ?? '') || sha256(bytes) !== expectedSha256)
    throw new Error('MIGRATION_RELEASE_MANIFEST_HASH_MISMATCH');
  const release = JSON.parse(bytes);
  if (
    release.schemaVersion !== 1 ||
    !['0017', '0018'].includes(target) ||
    release.target !== target ||
    release.from !== (target === '0017' ? '0016' : '0017') ||
    release.catalogEnd !== '0018' ||
    !Array.isArray(release.migrations) ||
    !/^[a-f0-9]{40}$/.test(release.sourceCommit ?? '') ||
    !/^[a-f0-9]{64}$/.test(release.sourceSnapshotSha256 ?? '')
  )
    throw new Error('INVALID_TARGET_MIGRATION_RELEASE');
  const root = dirname(filename);
  if (
    sha256(readFileSync(join(root, 'historical-migration-provenance.json'))) !==
    release.historicalProvenanceSha256
  )
    throw new Error('HISTORICAL_PROVENANCE_RELEASE_HASH_MISMATCH');
  const plan = migrationPlan(root);
  if (
    JSON.stringify(
      plan.entries.map(({ index, tag, timestamp, sha256 }) => ({ index, tag, timestamp, sha256 })),
    ) !== JSON.stringify(release.migrations) ||
    plan.entries.at(-1)?.tag.slice(0, 4) !== release.catalogEnd
  )
    throw new Error('MIGRATION_RELEASE_BYTES_OR_ORDER_MISMATCH');
  return { plan, release };
}

export function targetMigrationState(status, plan, release) {
  const preflight = evaluateProductionMigrationPreflight(status, plan);
  if (preflight.status !== 'PASS') throw new Error('PRODUCTION_MIGRATION_PREFLIGHT_STOP');
  const targetIndex = plan.entries.findIndex((entry) => entry.tag.slice(0, 4) === release.target);
  const fromIndex = plan.entries.findIndex((entry) => entry.tag.slice(0, 4) === release.from);
  if (targetIndex < 0 || fromIndex !== targetIndex - 1)
    throw new Error('UNKNOWN_OR_NONCONTIGUOUS_TARGET');
  const currentIndex = status.appliedMigrationCount - 1;
  if (currentIndex > targetIndex) throw new Error('TARGET_BELOW_CURRENT');
  if (currentIndex !== fromIndex && currentIndex !== targetIndex)
    throw new Error('TARGET_START_VERSION_MISMATCH');
  return {
    CURRENT: plan.entries[currentIndex]?.tag.slice(0, 4) ?? null,
    TARGET: release.target,
    PENDING_AFTER_TARGET: plan.entries.slice(targetIndex + 1).map((entry) => entry.tag),
    state: currentIndex === targetIndex ? 'ALREADY_REACHED' : 'READY_TO_APPLY',
    entriesToApply: plan.entries.slice(currentIndex + 1, targetIndex + 1),
    preflight,
  };
}

export function migrationTimeoutContract(values = process.env) {
  const lock = values.MIGRATION_LOCK_TIMEOUT_MS;
  const statement = values.MIGRATION_STATEMENT_TIMEOUT_MS;
  if (!/^[1-9][0-9]*$/.test(lock ?? '') || !/^[1-9][0-9]*$/.test(statement ?? ''))
    throw new Error('MIGRATION_TIMEOUT_CONFIGURATION_REQUIRED');
  const lockTimeoutMs = Number(lock);
  const statementTimeoutMs = Number(statement);
  if (
    lockTimeoutMs < 100 ||
    lockTimeoutMs > 60000 ||
    statementTimeoutMs <= lockTimeoutMs ||
    statementTimeoutMs > 300000
  )
    throw new Error('MIGRATION_TIMEOUT_CONFIGURATION_INVALID');
  return { lockTimeoutMs, statementTimeoutMs };
}

export async function executeTargetMigration(client, plan, release, timeouts) {
  const before = await readMigrationStatus(client, plan);
  const target = targetMigrationState(before, plan, release);
  let effectiveTimeouts = null;
  if (target.state === 'READY_TO_APPLY') {
    await client.unsafe('BEGIN');
    try {
      const transaction = client;
      await transaction`select set_config('lock_timeout', ${`${timeouts.lockTimeoutMs}ms`}, true), set_config('statement_timeout', ${`${timeouts.statementTimeoutMs}ms`}, true)`;
      const values =
        await transaction`select name, setting::integer as milliseconds from pg_settings where name in ('lock_timeout', 'statement_timeout') order by name`;
      effectiveTimeouts = Object.fromEntries(values.map((row) => [row.name, row.milliseconds]));
      if (
        effectiveTimeouts.lock_timeout !== timeouts.lockTimeoutMs ||
        effectiveTimeouts.statement_timeout !== timeouts.statementTimeoutMs
      )
        throw new Error('MIGRATION_EFFECTIVE_TIMEOUT_MISMATCH');
      for (const entry of target.entriesToApply) {
        const bytes = readFileSync(join(plan.migrationsFolder, `${entry.tag}.sql`));
        if (sha256(bytes) !== entry.sha256)
          throw new Error('PENDING_MIGRATION_RELEASE_HASH_MISMATCH');
        for (const statement of bytes.toString('utf8').split('--> statement-breakpoint')) {
          if (statement.trim()) await transaction.unsafe(statement);
        }
        await transaction`insert into drizzle.__drizzle_migrations (hash, created_at) values (${entry.sha256}, ${entry.timestamp})`;
      }
      await client.unsafe('COMMIT');
    } catch (error) {
      await client.unsafe('ROLLBACK').catch(() => {});
      error.effectiveTimeouts = effectiveTimeouts;
      throw error;
    }
  }
  const after = await readMigrationStatus(client, plan);
  const finalState = targetMigrationState(after, plan, release);
  if (finalState.state !== 'ALREADY_REACHED') throw new Error('TARGET_MIGRATION_NOT_REACHED');
  return {
    before,
    after,
    CURRENT: finalState.CURRENT,
    TARGET: release.target,
    PENDING_AFTER_TARGET: finalState.PENDING_AFTER_TARGET,
    state: target.state === 'ALREADY_REACHED' ? 'ALREADY_REACHED' : 'TARGET_REACHED',
    effectiveTimeouts,
  };
}

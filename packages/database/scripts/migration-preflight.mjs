import { migrationPlan, readMigrationStatus } from './migration-support.mjs';

export function evaluateProductionMigrationPreflight(status, plan) {
  const reasons = [];
  if (
    status.requiredMigrationTag !== plan.required.requiredMigrationTag ||
    status.requiredMigrationTimestamp !== plan.required.requiredMigrationTimestamp
  ) {
    reasons.push('SCHEMA_VERSION_INCOMPATIBLE');
  }
  if (status.invalidMigrationRowCount !== 0) reasons.push('INVALID_MIGRATION_ROW');
  if (status.hashMismatches.length !== 0) reasons.push('APPLIED_HASH_MISMATCH');
  if (status.duplicateMigrationTimestamps.length !== 0) reasons.push('DUPLICATE_MIGRATION');
  if (status.unexpectedMigrationTimestamps.length !== 0) reasons.push('UNEXPECTED_MIGRATION');
  if (!status.appliedPrefixValid) reasons.push('INVALID_PREFIX_OR_MIGRATION_GAP');
  const expectedPending = plan.entries
    .slice(status.appliedMigrationCount)
    .map((entry) => entry.tag);
  if (
    status.appliedMigrationCount > plan.entries.length ||
    JSON.stringify(status.pendingMigrations) !== JSON.stringify(expectedPending)
  ) {
    reasons.push('MIGRATION_GAP');
  }
  if (status.pendingMigrations.length === 0 && !status.compatible) {
    reasons.push('SCHEMA_VERSION_INCOMPATIBLE');
  }
  return {
    status: reasons.length === 0 ? 'PASS' : 'STOP',
    reasons: [...new Set(reasons)],
    requiredMigrationTag: plan.required.requiredMigrationTag,
    appliedMigrationCount: status.appliedMigrationCount,
    pendingMigrations: status.pendingMigrations,
    current: status.compatible,
    CURRENT: plan.entries[status.appliedMigrationCount - 1]?.tag.slice(0, 4) ?? null,
    pendingCount: status.pendingMigrations.length,
  };
}

export async function productionMigrationPreflight(client) {
  const plan = migrationPlan();
  const migrationStatus = await readMigrationStatus(client);
  return evaluateProductionMigrationPreflight(migrationStatus, plan);
}

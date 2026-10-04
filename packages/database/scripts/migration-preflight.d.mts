import type { MigrationPlan, MigrationStatus } from './migration-support.mjs';

export interface ProductionMigrationPreflight {
  readonly status: 'PASS' | 'STOP';
  readonly reasons: readonly string[];
  readonly requiredMigrationTag: string;
  readonly appliedMigrationCount: number;
  readonly pendingMigrations: readonly string[];
  readonly current: boolean;
  readonly CURRENT: string | null;
  readonly pendingCount: number;
}

export function evaluateProductionMigrationPreflight(
  status: MigrationStatus,
  plan: MigrationPlan,
): ProductionMigrationPreflight;
export function productionMigrationPreflight(
  client: unknown,
): Promise<ProductionMigrationPreflight>;

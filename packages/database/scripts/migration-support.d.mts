export interface MigrationPlanEntry {
  readonly index: number;
  readonly tag: string;
  readonly timestamp: number;
  readonly sha256: string;
}

export interface MigrationPlan {
  readonly migrationsFolder: string;
  readonly required: {
    readonly requiredMigrationTag: string;
    readonly requiredMigrationTimestamp: number;
  };
  readonly entries: readonly MigrationPlanEntry[];
}

export interface MigrationStatus {
  readonly compatible: boolean;
  readonly requiredMigrationTag: string;
  readonly requiredMigrationTimestamp: number;
  readonly currentMigrationTimestamp: number | null;
  readonly appliedMigrationCount: number;
  readonly pendingMigrations: readonly string[];
}

export function migrationPlan(): MigrationPlan;
export function readMigrationStatus(client: unknown): Promise<MigrationStatus>;
export function withMigrationLock<T>(client: unknown, work: () => Promise<T>): Promise<T>;
export function requireProductionMigrationUrl(
  values?: Readonly<Record<string, string | undefined>>,
): string;

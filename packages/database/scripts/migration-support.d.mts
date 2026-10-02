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
    readonly requiredMigrationCount: number;
    readonly requiredMigrationTimestamps: readonly number[];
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
  readonly unexpectedMigrationTimestamps: readonly number[];
  readonly duplicateMigrationTimestamps: readonly number[];
  readonly hashMismatches: readonly {
    readonly tag: string;
    readonly timestamp: number;
  }[];
  readonly invalidMigrationRowCount: number;
  readonly appliedPrefixValid: boolean;
}

export function migrationPlan(): MigrationPlan;
export function assertMigrationSqlFileSet(tags: readonly string[], files: readonly string[]): void;
export function assertNoDestructiveMigrationSql(filename: string, sql: string): void;
export function readMigrationStatus(client: unknown): Promise<MigrationStatus>;
export function withMigrationLock<T>(client: unknown, work: () => Promise<T>): Promise<T>;
export function requireProductionMigrationUrl(
  values?: Readonly<Record<string, string | undefined>>,
): string;
export function requireProductionStatusUrl(
  values?: Readonly<Record<string, string | undefined>>,
): string;
export function productionDatabaseSslOption(
  values?: Readonly<Record<string, string | undefined>>,
): false | 'verify-full';

export interface MigrationPlanEntry {
  readonly index: number;
  readonly tag: string;
  readonly timestamp: number;
  readonly sha256: string;
  readonly normalizedContentSha256?: string;
}

export interface HistoricalProvenance {
  readonly schemaVersion: number;
  readonly policy: string;
  readonly historicalMaxIndex: number;
  readonly normalization: string;
  readonly pendingPolicy: string;
  readonly entries: readonly {
    readonly migrationId: string;
    readonly index: number;
    readonly timestamp: number;
    readonly productionHistoricalRawSha256: string;
    readonly lockedSourceRawSha256: string;
    readonly normalizedContentSha256: string;
    readonly acceptedSourceRawSha256: readonly string[];
  }[];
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
  readonly historicalProvenance?: HistoricalProvenance | null;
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

export function normalizedSqlSha256(bytes: Uint8Array): string;
export function validateHistoricalProvenance(
  manifest: HistoricalProvenance,
  entries: readonly MigrationPlanEntry[],
): HistoricalProvenance;
export function appliedMigrationHashAccepted(
  entry: MigrationPlanEntry,
  rawHash: string,
  historicalProvenance?: HistoricalProvenance | null,
): boolean;
export function migrationPlan(packageRoot?: string): MigrationPlan;
export function assertMigrationSqlFileSet(tags: readonly string[], files: readonly string[]): void;
export function assertNoDestructiveMigrationSql(filename: string, sql: string): void;
export function readMigrationStatus(
  client: unknown,
  plan?: MigrationPlan,
): Promise<MigrationStatus>;
export function evaluateMigrationRows(
  rows: readonly { id: number; hash: string; createdAt: number }[],
  plan: MigrationPlan,
): MigrationStatus;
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

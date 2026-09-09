import requiredSchema from '../../schema-version.json';

export interface SchemaCompatibilityStatus {
  readonly compatible: boolean;
  readonly requiredMigrationTag: string;
  readonly requiredMigrationTimestamp: number;
  readonly currentMigrationTimestamp: number | null;
  readonly appliedMigrationCount: number;
}

export const REQUIRED_SCHEMA_MIGRATION = Object.freeze(requiredSchema);

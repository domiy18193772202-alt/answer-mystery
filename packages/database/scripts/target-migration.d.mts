import type { MigrationPlan, MigrationStatus } from './migration-support.mjs';
export interface TargetRelease {
  readonly schemaVersion: number;
  readonly target: string;
  readonly from: string;
  readonly catalogEnd: string;
  readonly sourceCommit: string;
  readonly sourceSnapshotSha256: string;
  readonly historicalProvenanceSha256: string;
  readonly migrations: readonly { index: number; tag: string; timestamp: number; sha256: string }[];
}
export function loadTargetRelease(
  filename: string,
  expectedSha256: string,
  target: string,
): { plan: MigrationPlan; release: TargetRelease };
export function targetMigrationState(
  status: MigrationStatus,
  plan: MigrationPlan,
  release: TargetRelease,
): {
  CURRENT: string | null;
  TARGET: string;
  PENDING_AFTER_TARGET: readonly string[];
  state: string;
  entriesToApply: readonly unknown[];
};
export function migrationTimeoutContract(values?: Readonly<Record<string, string | undefined>>): {
  lockTimeoutMs: number;
  statementTimeoutMs: number;
};
export function executeTargetMigration(
  client: unknown,
  plan: MigrationPlan,
  release: TargetRelease,
  timeouts: { lockTimeoutMs: number; statementTimeoutMs: number },
): Promise<unknown>;

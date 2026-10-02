export interface ReleaseFileRecord {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

export interface SourceProvenance {
  readonly schemaVersion: 1;
  readonly sourceKind: 'WORKTREE_SNAPSHOT';
  readonly baselineCommit: string;
  readonly branch: string;
  readonly trackedDiffSha256: string;
  readonly untrackedProductionSourceManifest: readonly ReleaseFileRecord[];
  readonly sourceFiles: readonly ReleaseFileRecord[];
  readonly sourceSnapshotSha256: string;
  readonly packageLockSha256: string;
}

export function isProductionSourcePath(name: string): boolean;
export function isWindowsNativePath(name: string): boolean;
export function containsWindowsAbsolutePath(value: string): boolean;
export function captureSourceProvenance(root: string): SourceProvenance;
export function verifySourceProvenance(
  root: string,
  provenance: SourceProvenance,
): SourceProvenance;
export function requireLinuxBuild(): void;

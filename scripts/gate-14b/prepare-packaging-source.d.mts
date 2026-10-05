export type PackagingSchema = 'schema17' | 'schema18';
export interface PackagingFile {
  path: string;
  bytes: number;
  sha256: string;
}
export interface PackagingProvenance {
  schemaTarget: PackagingSchema;
  baselineCommit: string;
  sourceFileCount: number;
  sourceSnapshotSha256: string;
  sourceManifestIdentity: string;
  packagingContractSha256: string;
  sourceFiles: PackagingFile[];
}
export const LOCKED_GIT_BASES: Readonly<Record<PackagingSchema, string>>;
export function loadSourceContract(filename?: string): {
  overlays: (PackagingFile & { content: string })[];
  targets: Record<
    PackagingSchema,
    {
      gitBase: string;
      sourceManifestIdentity: string;
      baseFiles: (PackagingFile & { gitBlob: string; mode: string })[];
      baseManifestIdentity: string;
      builderSchema: string;
      sourceFileCount: number;
      sourceSnapshotSha256: string;
    }
  >;
};
export function preparePackagingSource(options: {
  repository: string;
  schema: string;
  output: string;
  gitBase?: string;
}): PackagingProvenance;
export function verifyPreparedSource(options: {
  root: string;
  schema: string;
  allowBuildOutputs?: boolean;
}): PackagingProvenance;

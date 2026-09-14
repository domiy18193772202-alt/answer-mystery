export interface CommercialAssetWorkflowIssue {
  readonly assetIndex: number;
  readonly field: string;
  readonly code: string;
}

export interface CommercialAssetWorkflowStatus {
  readonly ready: boolean;
  readonly registeredAssetCount: number;
  readonly approvedProductionAssetCount: number;
  readonly unapprovedProductionAssetCount: number;
  readonly pendingAssetCount: number;
  readonly revokedAssetCount: number;
  readonly manifestCurrent: boolean;
  readonly issues: readonly CommercialAssetWorkflowIssue[];
}

export function inspectCommercialAssetWorkflow(root: string): {
  readonly registryPath: string;
  readonly productionManifestPath: string;
  readonly webProductionManifestPath: string;
  readonly productionManifestPaths: readonly string[];
  readonly expectedManifest: string;
  readonly status: CommercialAssetWorkflowStatus;
};

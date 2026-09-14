import productionAssets from '../../config/production-assets.json';

interface ApprovedProductionAsset {
  readonly sourceReference: string;
  readonly remoteUrl: string;
  readonly reviewStatus: 'approved';
  readonly commercialUseApproved: true;
}

const approvedCharacterAssets = new Map(
  (productionAssets as readonly ApprovedProductionAsset[]).map((entry) => [
    entry.sourceReference,
    entry.remoteUrl,
  ]),
);

/**
 * Local review keeps the pinned Gate 7 art visible. A production build may use
 * only a reviewed manifest entry; every other character portrait falls back to
 * the existing non-character world presentation.
 */
export function productionSafeCharacterAsset(asset: string | null | undefined): string | null {
  if (!asset) return null;
  if (!asset.startsWith('/assets/gate-7/')) return asset;
  if (process.env.NODE_ENV !== 'production') return asset;
  return approvedCharacterAssets.get(asset) ?? null;
}

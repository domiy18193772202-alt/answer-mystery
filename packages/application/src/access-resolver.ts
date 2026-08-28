import type {
  AccessDecision,
  Entitlement,
  EntitlementType,
  GrowthOwner,
  GrowthRepositories,
  GrowthUnitOfWork,
  Product,
} from '@answer-mystery/domain/growth';
import { requireGrowthOwner } from './growth-support';

export function entitlementActive(entitlement: Entitlement, now: string): boolean {
  return (
    entitlement.revokedAt === null &&
    Date.parse(entitlement.startsAt) <= Date.parse(now) &&
    (entitlement.expiresAt === null || Date.parse(now) < Date.parse(entitlement.expiresAt))
  );
}
export function productVisible(product: Product, environment: string): boolean {
  return product.status === 'ACTIVE' && !(environment === 'production' && product.localTestOnly);
}
export async function resolveResourceAccess(
  tx: GrowthRepositories,
  owner: GrowthOwner | null,
  type: EntitlementType,
  resourceId: string,
  now: string,
  environment: string,
): Promise<AccessDecision> {
  const allProducts = await tx.commerce.products();
  const matching = allProducts.filter(
    (product) =>
      productVisible(product, environment) &&
      product.entitlements.some((spec) => spec.type === type && spec.resourceId === resourceId),
  );
  const free = matching.find((product) => product.availability === 'FREE');
  if (free || (matching.length === 0 && type === 'TEST_ACCESS'))
    return { allowed: true, reason: 'FREE', productId: free?.id ?? null };
  if (owner?.kind === 'user') {
    const grants = (await tx.commerce.entitlements(owner.id)).filter(
      (entry) =>
        entitlementActive(entry, now) &&
        (environment !== 'production' ||
          !allProducts.find((product) => product.id === entry.productId)?.localTestOnly),
    );
    const direct = grants.find((entry) => entry.type === type && entry.resourceId === resourceId);
    if (direct)
      return {
        allowed: true,
        reason: direct.sourceType === 'CAMPAIGN' ? 'CAMPAIGN' : 'ENTITLEMENT',
        productId: direct.productId,
      };
    const included = matching.find((product) => product.membershipIncluded);
    if (included && grants.some((entry) => entry.type === 'MEMBERSHIP'))
      return { allowed: true, reason: 'MEMBERSHIP', productId: included.id };
  }
  return { allowed: false, reason: 'ENTITLEMENT_REQUIRED', productId: matching[0]?.id ?? null };
}
export class AccessResolver {
  constructor(
    private readonly unitOfWork: GrowthUnitOfWork,
    private readonly environment: string,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  resolve(owner: GrowthOwner | null, type: EntitlementType, resourceId: string) {
    return this.unitOfWork.run(async (tx) => {
      if (owner) await requireGrowthOwner(tx, owner, this.now());
      return resolveResourceAccess(tx, owner, type, resourceId, this.now(), this.environment);
    });
  }
}

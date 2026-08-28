import type { ResultSnapshot, TestAttempt } from '../cloud-identity/contracts';

export type GrowthOwner = { readonly kind: 'user' | 'anonymous'; readonly id: string };
export type ProfileConfidence = 'LOW_OBSERVATION' | 'GROWING' | 'MULTI_WORLD' | 'ESTABLISHED';
export interface ProfileObservation {
  readonly attempt: TestAttempt;
  readonly snapshot: ResultSnapshot;
}
export interface ProfileDimension {
  readonly dimensionId: string;
  readonly value: number | null;
  readonly observationCount: number;
  readonly recentDelta: number | null;
}
export interface ProfileIdentity {
  readonly attemptId: string;
  readonly characterId: string;
  readonly displayName: string;
  readonly worldId: string;
  readonly worldSlug: string | null;
  readonly worldName: string;
  readonly testSlug: string | null;
  readonly completedAt: string;
  readonly oneLineResult: string;
  readonly portraitAsset: string | null;
}
export interface StageProfile {
  readonly profileId: string;
  readonly ownerId: string;
  readonly ownerKind: GrowthOwner['kind'];
  readonly profileVersion: 'STAGE_PROFILE_V1';
  readonly generatedAt: string;
  readonly sourceFingerprint: string;
  readonly sourceResultIds: readonly string[];
  readonly completedTestCount: number;
  readonly exploredWorldCount: number;
  readonly globalDimensions: readonly ProfileDimension[];
  readonly dimensionObservationCount: number;
  readonly recentIdentities: readonly ProfileIdentity[];
  readonly worldDistribution: readonly {
    worldId: string;
    worldName: string;
    worldSlug: string | null;
    count: number;
  }[];
  readonly profileConfidence: ProfileConfidence;
  readonly trendAvailability: 'AVAILABLE' | 'TREND_NOT_ENOUGH_DATA';
}

export const GROWTH_ERROR_CODES = [
  'AUTH_REQUIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION',
  'INSUFFICIENT_ENERGY',
  'ENTITLEMENT_REQUIRED',
  'ORDER_CONFLICT',
  'PAYMENT_PENDING',
  'PAYMENT_INVALID',
  'IDEMPOTENCY_CONFLICT',
  'REFERRAL_CONFLICT',
  'SELF_REFERRAL',
  'RATE_LIMITED',
  'PROVIDER_UNAVAILABLE',
  'PERSISTENCE_UNAVAILABLE',
  'INVARIANT_FAILURE',
] as const;
export type GrowthErrorCode = (typeof GROWTH_ERROR_CODES)[number];
export class GrowthApplicationError extends Error {
  constructor(readonly code: GrowthErrorCode) {
    super(code);
    this.name = 'GrowthApplicationError';
  }
}

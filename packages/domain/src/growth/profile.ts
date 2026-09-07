import type { ResultSnapshot, TestAttempt } from '../cloud-identity/contracts';

export type GrowthOwner = { readonly kind: 'user' | 'anonymous'; readonly id: string };
export type ProfileConfidence = 'LOW_OBSERVATION' | 'GROWING' | 'MULTI_WORLD' | 'ESTABLISHED';
export type StageProfileVersion = 'STAGE_PROFILE_V1' | 'STAGE_PROFILE_V2';
export type ProfileCheckpointReason =
  'RESULT_COMPLETED' | 'CLAIM_RECONCILIATION' | 'LEGACY_BASELINE' | 'RECONCILIATION';
export type ProfileChangeClassification = 'NO_MATERIAL_CHANGE' | 'SMALL_CHANGE' | 'NOTABLE_CHANGE';
export type CrossWorldConsistency = 'EVIDENCE_LOW' | 'CONSISTENT' | 'MIXED' | 'CONTEXT_VARIATION';
export type LongitudinalStability = 'EVIDENCE_LOW' | 'STABLE' | 'CHANGING' | 'VARIABLE';
export interface ProfileObservation {
  readonly attempt: TestAttempt;
  readonly snapshot: ResultSnapshot;
}
export interface ProfileDimensionV1 {
  readonly dimensionId: string;
  readonly value: number | null;
  readonly observationCount: number;
  readonly recentDelta: number | null;
}
export interface ProfileDimensionV2 extends ProfileDimensionV1 {
  readonly contributingWorldCount: number;
  readonly contributingTestFamilyCount: number;
  readonly canonicalResultCount: number;
  readonly coverageLevel: ProfileConfidence;
  readonly crossWorldConsistency: CrossWorldConsistency;
  /** Internal deterministic product metric, not a psychological probability. */
  readonly crossWorldConsistencyScore: number | null;
  readonly longitudinalStability: LongitudinalStability;
  /** Internal deterministic product metric, not a psychological probability. */
  readonly longitudinalStabilityScore: number | null;
}
export type ProfileDimension = ProfileDimensionV1 | ProfileDimensionV2;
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
interface StageProfileBase {
  readonly profileId: string;
  readonly ownerId: string;
  readonly ownerKind: GrowthOwner['kind'];
  readonly generatedAt: string;
  readonly sourceFingerprint: string;
  readonly sourceResultIds: readonly string[];
  readonly completedTestCount: number;
  readonly exploredWorldCount: number;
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

export interface StageProfileV1 extends StageProfileBase {
  readonly profileVersion: 'STAGE_PROFILE_V1';
  readonly globalDimensions: readonly ProfileDimensionV1[];
}

export type ProfileRecommendationReason =
  'UNEXPLORED_WORLD' | 'COVERAGE_GAIN' | 'RETAKE_FOR_CHANGE' | 'ALL_WORLDS_EXPLORED';
export interface ProfileRecommendation {
  readonly worldId: string;
  readonly worldSlug: string;
  readonly worldName: string;
  readonly testFamilyId: string;
  readonly testSlug: string;
  readonly reason: ProfileRecommendationReason;
}
export interface ProfileDimensionChange {
  readonly dimensionId: string;
  readonly before: number;
  readonly after: number;
  readonly delta: number;
  readonly classification: ProfileChangeClassification;
}
export interface StageProfileV2 extends StageProfileBase {
  readonly profileVersion: 'STAGE_PROFILE_V2';
  readonly checkpointReason: ProfileCheckpointReason;
  readonly triggerResultId: string | null;
  readonly previousProfileId: string | null;
  readonly legacyBaseline: boolean;
  readonly completedTestFamilyCount: number;
  readonly canonicalResultIds: readonly string[];
  readonly globalDimensions: readonly ProfileDimensionV2[];
  readonly overallChange: ProfileChangeClassification;
  readonly dimensionChanges: readonly ProfileDimensionChange[];
  readonly stableDimensionIds: readonly string[];
  readonly contextVariationDimensionIds: readonly string[];
  readonly recommendation: ProfileRecommendation | null;
}
export type StageProfile = StageProfileV1 | StageProfileV2;

export interface ProfileCatalogEntry {
  readonly worldId: string;
  readonly worldSlug: string;
  readonly worldName: string;
  readonly testFamilyId: string;
  readonly testSlug: string;
  readonly sortOrder: number;
}

export interface RetakeDimensionDelta {
  readonly dimensionId: string;
  readonly scope: 'global' | 'local';
  readonly before: number;
  readonly after: number;
  readonly delta: number;
  readonly classification: ProfileChangeClassification;
}
export interface RetakeComparison {
  readonly testFamilyId: string;
  readonly worldId: string;
  readonly currentAttemptId: string;
  readonly previousAttemptId: string;
  readonly currentCompletedAt: string;
  readonly previousCompletedAt: string;
  readonly currentTestVersion: string;
  readonly previousTestVersion: string;
  readonly currentCharacter: { readonly id: string; readonly displayName: string };
  readonly previousCharacter: { readonly id: string; readonly displayName: string };
  readonly dimensionDeltas: readonly RetakeDimensionDelta[];
}
export interface ResultProfileEvolution {
  readonly attemptId: string;
  readonly checkpointProfileId: string | null;
  readonly checkpointReason: ProfileCheckpointReason | null;
  readonly firstObservationForTestFamily: boolean;
  readonly retake: RetakeComparison | null;
  /** Null means no V2 checkpoint existed at this historical completion. */
  readonly longTermChange: ProfileChangeClassification | null;
  readonly longTermDimensionChanges: readonly ProfileDimensionChange[];
}

export type ProfileTimelineEvent =
  | {
      readonly type: 'TEST_COMPLETED' | 'RETAKE';
      readonly id: string;
      readonly occurredAt: string;
      readonly attemptId: string;
      readonly testFamilyId: string;
      readonly testVersion: string;
      readonly worldId: string;
      readonly worldName: string;
      readonly worldSlug: string | null;
      readonly testSlug: string | null;
      readonly identityName: string;
      readonly resultPath: string;
      readonly profileChange: ProfileChangeClassification | null;
    }
  | {
      readonly type: 'PROFILE_CHECKPOINT';
      readonly id: string;
      readonly occurredAt: string;
      readonly profileId: string;
      readonly reason: ProfileCheckpointReason;
      readonly overallChange: ProfileChangeClassification;
      readonly legacyBaseline: boolean;
    }
  | {
      readonly type: 'CLAIM_CONTINUITY';
      readonly id: string;
      readonly occurredAt: string;
      readonly claimedAttemptCount: number;
    };
export interface ProfileTimelinePage {
  readonly events: readonly ProfileTimelineEvent[];
  readonly nextCursor: string | null;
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

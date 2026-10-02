import type {
  GenderPreference,
  TypedResponse,
  QuestionPresentationSnapshot,
} from '../world-experience';
import type { ResultExperienceSnapshot } from '../character-profile';

export const ANONYMOUS_IDENTITY_STATUSES = ['active', 'claimed', 'expired', 'revoked'] as const;
export const USER_STATUSES = [
  'active',
  'disabled',
  'deletion_requested',
  'deletion_pending',
  'deleted',
] as const;
export const AUTH_PROVIDERS = ['mock', 'wechat', 'phone', 'web_credentials'] as const;
export const ATTEMPT_STATUSES = ['in_progress', 'completed', 'abandoned'] as const;
export const RESULT_SNAPSHOT_SCHEMA_VERSION = 1 as const;

export type AnonymousIdentityId = string;
export type UserId = string;
export type AuthIdentityId = string;
export type GuestSessionId = string;
export type AuthSessionId = string;
export type TestAttemptId = string;
export type AnswerId = string;
export type ResultSnapshotId = string;
export type IdentityClaimId = string;
export type Instant = string;

export type AnonymousIdentityStatus = (typeof ANONYMOUS_IDENTITY_STATUSES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

export interface AnonymousIdentity {
  readonly id: AnonymousIdentityId;
  readonly status: AnonymousIdentityStatus;
  readonly createdAt: Instant;
  readonly lastSeenAt: Instant;
  readonly expiresAt: Instant;
}

export interface User {
  readonly id: UserId;
  readonly status: UserStatus;
  readonly createdAt: Instant;
}

export interface AuthIdentity {
  readonly id: AuthIdentityId;
  readonly userId: UserId;
  readonly provider: AuthProvider;
  readonly providerSubject: string;
  readonly verifiedAt: Instant;
  readonly createdAt: Instant;
  readonly disabledAt: Instant | null;
}

/**
 * Development/test-only credential directory for the local mock provider.
 * The human-facing login name never becomes the provider subject; it resolves
 * to an existing server-generated mock AuthIdentity instead.
 */
export interface LocalMockCredential {
  readonly id: string;
  readonly authIdentityId: AuthIdentityId;
  readonly loginNameNormalized: string;
  readonly displayName: string;
  readonly passwordHash: string;
  readonly passwordSalt: string;
  readonly passwordHashAlgorithm: 'scrypt-v1';
  readonly createdAt: Instant;
}

/**
 * Production Web username/password credential. Password and recovery secrets
 * are represented only by salted, peppered memory-hard verifiers.
 */
export interface WebCredential {
  readonly id: string;
  readonly authIdentityId: AuthIdentityId;
  readonly loginNameNormalized: string;
  readonly displayName: string;
  readonly passwordHash: string;
  readonly passwordSalt: string;
  readonly passwordHashAlgorithm: 'scrypt-v2-hmac-sha256';
  readonly recoveryHash: string;
  readonly recoverySalt: string;
  readonly recoveryHashAlgorithm: 'scrypt-v2-hmac-sha256';
  readonly createdAt: Instant;
  readonly updatedAt: Instant;
}

export interface GuestSessionCredential {
  readonly id: GuestSessionId;
  readonly anonymousIdentityId: AnonymousIdentityId;
  readonly tokenHash: string;
  readonly tokenHashKeyVersion: string;
  readonly createdAt: Instant;
  readonly lastUsedAt: Instant;
  readonly expiresAt: Instant;
  readonly revokedAt: Instant | null;
}

export interface AuthSessionCredential {
  readonly id: AuthSessionId;
  readonly userId: UserId;
  readonly authIdentityId: AuthIdentityId;
  readonly tokenHash: string;
  readonly tokenHashKeyVersion: string;
  readonly createdAt: Instant;
  readonly expiresAt: Instant;
  readonly revokedAt: Instant | null;
}

export type AttemptOwnership =
  | {
      readonly anonymousIdentityId: AnonymousIdentityId;
      readonly userId: null;
    }
  | {
      readonly anonymousIdentityId: null;
      readonly userId: UserId;
    };

export type TestAttempt = AttemptOwnership & {
  readonly genderPreference?: GenderPreference;
  readonly id: TestAttemptId;
  readonly worldId: string;
  readonly testId: string;
  readonly testVersion: string;
  readonly modelVersion: string;
  readonly resultTemplateVersion: string;
  readonly originAnonymousIdentityId: AnonymousIdentityId | null;
  readonly ownershipClaimId: IdentityClaimId | null;
  readonly status: AttemptStatus;
  readonly locale: string;
  readonly startedAt: Instant;
  readonly completedAt: Instant | null;
};

export interface Answer {
  readonly response?: TypedResponse;
  readonly presentationSnapshot?: QuestionPresentationSnapshot;
  readonly id: AnswerId;
  readonly attemptId: TestAttemptId;
  readonly questionId: string;
  readonly optionId: string;
  readonly answeredAt: Instant;
}

/**
 * New generic-runtime attempts pin an immutable Studio publication tuple here.
 * Historical Gate 3C attempts deliberately have no row and keep their original
 * version strings unchanged.
 */
export interface AttemptPublicationBinding {
  readonly attemptId: TestAttemptId;
  readonly publicationId: string;
  readonly testVersionId: string;
  readonly modelVersionId: string;
  readonly resultTemplateVersionId: string;
  readonly createdAt: Instant;
}

export interface RawDimensionScoreV1 {
  readonly dimensionId: string;
  readonly raw: number;
  readonly possibleMin: number;
  readonly possibleMax: number;
  readonly coverage: number;
  readonly measured: boolean;
}

export interface RawDimensionScoresV1 {
  readonly schemaVersion: typeof RESULT_SNAPSHOT_SCHEMA_VERSION;
  readonly entries: readonly RawDimensionScoreV1[];
}

export interface NormalizedDimensionScoreV1 {
  readonly dimensionId: string;
  readonly normalized: number;
  readonly coverage: number;
  readonly measured: boolean;
}

export interface NormalizedDimensionScoresV1 {
  readonly schemaVersion: typeof RESULT_SNAPSHOT_SCHEMA_VERSION;
  readonly entries: readonly NormalizedDimensionScoreV1[];
}

export interface LocalDimensionScoreV1 extends RawDimensionScoreV1 {
  readonly normalized: number;
}

export interface LocalDimensionScoresV1 {
  readonly schemaVersion: typeof RESULT_SNAPSHOT_SCHEMA_VERSION;
  readonly entries: readonly LocalDimensionScoreV1[];
}

export interface MatchDimensionContributionV1 {
  readonly dimensionId: string;
  readonly scope: 'global' | 'local';
  readonly userValue: number;
  readonly characterValue: number;
  readonly absoluteDifference: number;
  readonly weight: number;
  readonly weightedContribution: number;
}

export interface TopMatchV1 {
  readonly rank: number;
  readonly characterId: string;
  readonly distance: number;
  readonly similarity: number;
  readonly participatingDimensions: readonly string[];
  readonly closestDimensions: readonly string[];
  readonly largestGaps: readonly string[];
  readonly dimensionContributions: readonly MatchDimensionContributionV1[];
}

export interface TopMatchesV1 {
  readonly schemaVersion: typeof RESULT_SNAPSHOT_SCHEMA_VERSION;
  readonly entries: readonly TopMatchV1[];
}

export interface ResultContentSnapshotV1 {
  readonly experience?: ResultExperienceSnapshot;
  readonly schemaVersion: typeof RESULT_SNAPSHOT_SCHEMA_VERSION;
  readonly locale: string;
  readonly characterId: string;
  readonly displayName: string;
  readonly fourKeywords: readonly [string, string, string, string];
  readonly oneLineResult: string;
  readonly threeReasons: readonly [string, string, string];
  readonly worldId?: string;
  readonly worldSlug?: string;
  readonly worldName?: string;
  readonly testId?: string;
  readonly testSlug?: string;
  readonly testName?: string;
  readonly publicationId?: string | null;
  readonly publicationVersion?: number;
  readonly characterTitle?: string;
  readonly shareLine?: string;
  readonly portraitAsset?: string | null;
}

export interface ResultSnapshot {
  readonly schemaVersion: typeof RESULT_SNAPSHOT_SCHEMA_VERSION;
  readonly id: ResultSnapshotId;
  readonly attemptId: TestAttemptId;
  readonly testVersion: string;
  readonly modelVersion: string;
  readonly resultTemplateVersion: string;
  readonly answerSetDigest: string;
  readonly rawDimensionScores: RawDimensionScoresV1;
  readonly normalizedDimensionScores: NormalizedDimensionScoresV1;
  readonly localDimensionScores: LocalDimensionScoresV1;
  readonly topMatches: TopMatchesV1;
  readonly finalCharacterId: string;
  readonly matchScore: number;
  readonly resultContentSnapshot: ResultContentSnapshotV1;
  readonly supersedesResultSnapshotId: ResultSnapshotId | null;
  readonly createdAt: Instant;
}

export interface IdentityClaim {
  readonly id: IdentityClaimId;
  readonly anonymousIdentityId: AnonymousIdentityId;
  readonly targetUserId: UserId;
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
  readonly claimedAttemptCount: number;
  readonly completedAt: Instant;
}

export type CloudIdentityContractErrorCode =
  | 'ATTEMPT_OWNER_XOR'
  | 'ANONYMOUS_ORIGIN_MISMATCH'
  | 'CLAIM_PROVENANCE_INVALID'
  | 'ATTEMPT_COMPLETION_INVALID'
  | 'DUPLICATE_ENTITY_ID'
  | 'DUPLICATE_AUTH_SUBJECT'
  | 'DUPLICATE_LOCAL_LOGIN'
  | 'DUPLICATE_WEB_LOGIN'
  | 'DUPLICATE_TOKEN_HASH'
  | 'DUPLICATE_AUTH_SESSION_TOKEN_HASH'
  | 'REFERENCE_NOT_FOUND'
  | 'IMMUTABLE_ATTEMPT_FIELD'
  | 'ATTEMPT_NOT_IN_PROGRESS'
  | 'ATTEMPT_NOT_COMPLETED'
  | 'DUPLICATE_ANSWER'
  | 'RESULT_VERSION_MISMATCH'
  | 'RESULT_SUPERSEDES_INVALID'
  | 'PUBLICATION_NOT_CURRENT'
  | 'CLAIM_CONFLICT'
  | 'IDEMPOTENCY_KEY_REUSED';

export class CloudIdentityContractError extends Error {
  readonly code: CloudIdentityContractErrorCode;

  constructor(code: CloudIdentityContractErrorCode, message: string) {
    super(message);
    this.name = 'CloudIdentityContractError';
    this.code = code;
  }
}

export function assertValidTestAttempt(attempt: TestAttempt): void {
  const hasAnonymousOwner = attempt.anonymousIdentityId !== null;
  const hasUserOwner = attempt.userId !== null;

  if (hasAnonymousOwner === hasUserOwner) {
    throw new CloudIdentityContractError(
      'ATTEMPT_OWNER_XOR',
      'TestAttempt must have exactly one current owner',
    );
  }

  if (hasAnonymousOwner) {
    if (attempt.originAnonymousIdentityId !== attempt.anonymousIdentityId) {
      throw new CloudIdentityContractError(
        'ANONYMOUS_ORIGIN_MISMATCH',
        'An anonymous-owned TestAttempt must preserve the same anonymous origin',
      );
    }
    if (attempt.ownershipClaimId !== null) {
      throw new CloudIdentityContractError(
        'CLAIM_PROVENANCE_INVALID',
        'An anonymous-owned TestAttempt cannot have an ownership claim',
      );
    }
  } else {
    const hasAnonymousOrigin = attempt.originAnonymousIdentityId !== null;
    const hasOwnershipClaim = attempt.ownershipClaimId !== null;
    if (hasAnonymousOrigin !== hasOwnershipClaim) {
      throw new CloudIdentityContractError(
        'CLAIM_PROVENANCE_INVALID',
        'A claimed TestAttempt requires both anonymous origin and ownership claim provenance',
      );
    }
  }

  const isCompleted = attempt.status === 'completed';
  if (isCompleted !== (attempt.completedAt !== null)) {
    throw new CloudIdentityContractError(
      'ATTEMPT_COMPLETION_INVALID',
      'Only a completed TestAttempt may have completedAt, and every completed attempt requires it',
    );
  }
}

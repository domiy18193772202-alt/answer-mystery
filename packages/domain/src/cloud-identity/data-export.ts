import type {
  Answer,
  AuthProvider,
  AttemptStatus,
  Instant,
  ResultSnapshot,
  UserStatus,
} from './contracts';
import type { GenderPreference } from '../world-experience';

export const USER_DATA_EXPORT_SCHEMA_VERSION = 2 as const;

export interface ExportedAccountMetadata {
  readonly status: UserStatus;
  readonly createdAt: Instant;
}

export interface ExportedAuthIdentityMetadata {
  readonly provider: AuthProvider;
  readonly verifiedAt: Instant;
  readonly createdAt: Instant;
  readonly disabledAt: Instant | null;
}

export interface ExportedAuthSessionMetadata {
  readonly createdAt: Instant;
  readonly expiresAt: Instant;
  readonly revokedAt: Instant | null;
}

export interface ExportedWebCredentialProfile {
  readonly loginName: string;
  readonly displayName: string;
  readonly createdAt: Instant;
  readonly updatedAt: Instant;
}

export interface ExportedClaimMetadata {
  readonly claimedAttemptCount: number;
  readonly completedAt: Instant;
}

export interface ExportedAttempt {
  readonly id: string;
  readonly worldId: string;
  readonly testId: string;
  readonly testVersion: string;
  readonly modelVersion: string;
  readonly resultTemplateVersion: string;
  readonly genderPreference?: GenderPreference;
  readonly status: AttemptStatus;
  readonly locale: string;
  readonly startedAt: Instant;
  readonly completedAt: Instant | null;
}

export type ExportedAnswer = Pick<
  Answer,
  | 'id'
  | 'attemptId'
  | 'questionId'
  | 'optionId'
  | 'response'
  | 'presentationSnapshot'
  | 'answeredAt'
>;

/** The server-only answer-set integrity digest is deliberately not exportable. */
export type ExportedResultSnapshot = Omit<ResultSnapshot, 'answerSetDigest'>;

export interface ExportedProfileSnapshot {
  readonly id: string;
  readonly profileVersion: string;
  readonly data: unknown;
  readonly generatedAt: Instant;
}

export interface ExportedProfileSource {
  readonly profileId: string;
  readonly resultId: string;
}

export interface ExportedShare {
  readonly id: string;
  readonly publicCode: string;
  readonly snapshot: unknown;
  readonly sourceResultId: string | null;
  readonly sourceProfileId: string | null;
  readonly createdAt: Instant;
}

export interface ExportedReferral {
  readonly id: string;
  readonly relationship: 'INVITER' | 'INVITEE' | 'BOTH';
  /** Present only when the source share belongs to the account being exported. */
  readonly sourceShareId: string | null;
  readonly status: string;
  readonly attributedAt: Instant;
  readonly qualifiedAt: Instant | null;
  /** Present only when the qualifying attempt belongs to the account being exported. */
  readonly qualifyingAttemptId: string | null;
}

export interface ExportedOrder {
  readonly id: string;
  readonly productId: string;
  readonly offerId: string | null;
  readonly productSnapshot: unknown;
  readonly amountCents: number;
  readonly currency: string;
  readonly status: string;
  readonly createdAt: Instant;
  readonly expiresAt: Instant;
  readonly paidAt: Instant | null;
}

export interface ExportedEntitlement {
  readonly id: string;
  readonly productId: string;
  readonly type: string;
  readonly resourceId: string;
  readonly startsAt: Instant;
  readonly expiresAt: Instant | null;
  readonly sourceType: string;
  readonly revokedAt: Instant | null;
  readonly createdAt: Instant;
}

export interface ExportedAnalyticsEvent {
  readonly id: string;
  readonly name: string;
  readonly worldId: string | null;
  readonly testId: string | null;
  readonly version: string | null;
  readonly occurredAt: Instant;
}

export interface ExportedPaymentMetadata {
  readonly orderId: string;
  readonly provider: string;
  readonly status: string;
  readonly createdAt: Instant;
  readonly completedAt: Instant | null;
}

export interface ExportedRewardLedgerEntry {
  readonly id: string;
  readonly kind: string;
  readonly amount: number;
  readonly reason: string;
  readonly sourceType: string;
  readonly sourceId: string;
  readonly reversesEntryId: string | null;
  readonly createdAt: Instant;
}

export interface ExportedAccountLifecycleMetadata {
  readonly status: string;
  readonly requestedAt: Instant;
  readonly completedAt: Instant | null;
  readonly deletedAttemptCount: number;
  readonly deletedResultSnapshotCount: number;
  readonly revokedSessionCount: number;
}

export interface UserDataExportRecords {
  readonly account: ExportedAccountMetadata;
  readonly authIdentities: readonly ExportedAuthIdentityMetadata[];
  readonly authSessions: readonly ExportedAuthSessionMetadata[];
  readonly webCredentialProfiles: readonly ExportedWebCredentialProfile[];
  readonly claims: readonly ExportedClaimMetadata[];
  readonly attempts: readonly ExportedAttempt[];
  readonly answers: readonly ExportedAnswer[];
  readonly resultSnapshots: readonly ExportedResultSnapshot[];
  readonly profileSnapshots: readonly ExportedProfileSnapshot[];
  readonly profileSources: readonly ExportedProfileSource[];
  readonly shares: readonly ExportedShare[];
  readonly referrals: readonly ExportedReferral[];
  readonly analyticsEvents: readonly ExportedAnalyticsEvent[];
  readonly orders: readonly ExportedOrder[];
  readonly paymentMetadata: readonly ExportedPaymentMetadata[];
  readonly rewardLedger: readonly ExportedRewardLedgerEntry[];
  readonly entitlements: readonly ExportedEntitlement[];
  readonly accountLifecycle: readonly ExportedAccountLifecycleMetadata[];
}

export interface UserDataExportReadOptions {
  /** Readers return at most this value plus one so the application can fail closed on overflow. */
  readonly maximumRecordsPerCollection: number;
}

export interface UserDataExportReader {
  readUserData(
    userId: string,
    options: UserDataExportReadOptions,
  ): Promise<UserDataExportRecords | undefined>;
}

export interface UserDataExportDocument {
  readonly schemaVersion: typeof USER_DATA_EXPORT_SCHEMA_VERSION;
  readonly kind: 'ANSWER_MYSTERY_USER_DATA';
  readonly generatedAt: Instant;
  readonly data: UserDataExportRecords;
}

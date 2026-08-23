import type {
  AnonymousIdentity,
  AnonymousIdentityId,
  AnonymousIdentityStatus,
  Answer,
  AuthIdentity,
  AuthProvider,
  GuestSessionCredential,
  IdentityClaim,
  IdentityClaimId,
  Instant,
  ResultSnapshot,
  TestAttempt,
  TestAttemptId,
  User,
  UserId,
} from './contracts';

export interface AnonymousIdentityRepository {
  create(identity: AnonymousIdentity): Promise<AnonymousIdentity>;
  findById(id: AnonymousIdentityId): Promise<AnonymousIdentity | undefined>;
  setStatus(id: AnonymousIdentityId, status: AnonymousIdentityStatus): Promise<AnonymousIdentity>;
}

export interface UserRepository {
  create(user: User): Promise<User>;
  findById(id: UserId): Promise<User | undefined>;
}

export interface AuthIdentityRepository {
  create(identity: AuthIdentity): Promise<AuthIdentity>;
  findById(id: string): Promise<AuthIdentity | undefined>;
  findByProviderSubject(
    provider: AuthProvider,
    providerSubject: string,
  ): Promise<AuthIdentity | undefined>;
}

export interface GuestSessionCredentialRepository {
  create(credential: GuestSessionCredential): Promise<GuestSessionCredential>;
  findByTokenHash(tokenHash: string): Promise<GuestSessionCredential | undefined>;
  revokeByAnonymousIdentity(
    anonymousIdentityId: AnonymousIdentityId,
    revokedAt: Instant,
  ): Promise<readonly GuestSessionCredential[]>;
}

export interface TransferAttemptOwnershipInput {
  readonly attemptId: TestAttemptId;
  readonly expectedAnonymousIdentityId: AnonymousIdentityId;
  readonly targetUserId: UserId;
  readonly ownershipClaimId: IdentityClaimId;
}

export interface TestAttemptRepository {
  create(attempt: TestAttempt): Promise<TestAttempt>;
  findById(id: TestAttemptId): Promise<TestAttempt | undefined>;
  updateInProgress(attempt: TestAttempt): Promise<TestAttempt>;
  complete(id: TestAttemptId, completedAt: Instant): Promise<TestAttempt>;
  findByAnonymousOwner(id: AnonymousIdentityId): Promise<readonly TestAttempt[]>;
  findByUserOwner(id: UserId): Promise<readonly TestAttempt[]>;
  transferAnonymousOwnership(input: TransferAttemptOwnershipInput): Promise<TestAttempt>;
}

export interface AnswerRepository {
  create(answer: Answer): Promise<Answer>;
  replaceInProgress(
    attemptId: TestAttemptId,
    questionId: string,
    optionId: string,
    answeredAt: Instant,
  ): Promise<Answer>;
  findByAttemptId(attemptId: TestAttemptId): Promise<readonly Answer[]>;
}

export interface ResultSnapshotRepository {
  append(snapshot: ResultSnapshot): Promise<ResultSnapshot>;
  findByAttemptId(attemptId: TestAttemptId): Promise<readonly ResultSnapshot[]>;
}

export interface CanonicalIdentityClaimResult {
  readonly claim: IdentityClaim;
  readonly outcome: 'claimed' | 'already_claimed';
}

export interface IdentityClaimRepository {
  createCanonical(claim: IdentityClaim): Promise<CanonicalIdentityClaimResult>;
  findByAnonymousIdentity(
    anonymousIdentityId: AnonymousIdentityId,
  ): Promise<IdentityClaim | undefined>;
  findByUserAndIdempotencyKey(
    targetUserId: UserId,
    idempotencyKey: string,
  ): Promise<IdentityClaim | undefined>;
}

export interface CloudIdentityRepositories {
  readonly anonymousIdentities: AnonymousIdentityRepository;
  readonly users: UserRepository;
  readonly authIdentities: AuthIdentityRepository;
  readonly guestSessionCredentials: GuestSessionCredentialRepository;
  readonly testAttempts: TestAttemptRepository;
  readonly answers: AnswerRepository;
  readonly resultSnapshots: ResultSnapshotRepository;
  readonly identityClaims: IdentityClaimRepository;
}

export interface ClaimTransactionRepositories {
  readonly anonymousIdentities: AnonymousIdentityRepository;
  readonly users: UserRepository;
  readonly guestSessionCredentials: GuestSessionCredentialRepository;
  readonly testAttempts: TestAttemptRepository;
  readonly identityClaims: IdentityClaimRepository;
}

export interface ClaimTransactionBoundary {
  run<T>(work: (repositories: ClaimTransactionRepositories) => Promise<T>): Promise<T>;
}

export interface ResolvedIdentityClaimCommand {
  readonly authenticatedUserId: UserId;
  readonly anonymousIdentityId: AnonymousIdentityId;
  readonly guestSessionCredentialId: string;
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
}

export interface ClaimGuestHistoryResult {
  readonly claimId: IdentityClaimId;
  readonly outcome: 'claimed' | 'already_claimed';
  readonly claimedAttemptCount: number;
}

export type ClaimGuestHistoryErrorCode =
  | 'AUTH_REQUIRED'
  | 'GUEST_CREDENTIAL_INVALID'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'CLAIM_CONFLICT'
  | 'TRANSIENT_FAILURE';

export interface ClaimGuestHistoryError {
  readonly code: ClaimGuestHistoryErrorCode;
  readonly retryable: boolean;
}

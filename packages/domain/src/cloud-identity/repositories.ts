import type {
  AnonymousIdentity,
  AnonymousIdentityId,
  AnonymousIdentityStatus,
  Answer,
  AttemptPublicationBinding,
  AuthIdentity,
  AuthSessionCredential,
  AuthProvider,
  LocalMockCredential,
  GuestSessionCredential,
  IdentityClaim,
  IdentityClaimId,
  Instant,
  ResultSnapshot,
  TestAttempt,
  TestAttemptId,
  User,
  UserId,
  WebCredential,
} from './contracts';

export interface AnonymousIdentityRepository {
  create(identity: AnonymousIdentity): Promise<AnonymousIdentity>;
  findById(id: AnonymousIdentityId): Promise<AnonymousIdentity | undefined>;
  findByIdForUpdate(id: AnonymousIdentityId): Promise<AnonymousIdentity | undefined>;
  findByStatus(status: AnonymousIdentityStatus): Promise<readonly AnonymousIdentity[]>;
  setStatus(id: AnonymousIdentityId, status: AnonymousIdentityStatus): Promise<AnonymousIdentity>;
}

export interface UserRepository {
  create(user: User): Promise<User>;
  findById(id: UserId): Promise<User | undefined>;
  findByIdForUpdate(id: UserId): Promise<User | undefined>;
}

export interface AuthIdentityRepository {
  create(identity: AuthIdentity): Promise<AuthIdentity>;
  findById(id: string): Promise<AuthIdentity | undefined>;
  findByProviderSubject(
    provider: AuthProvider,
    providerSubject: string,
  ): Promise<AuthIdentity | undefined>;
}

export interface LocalMockCredentialRepository {
  create(credential: LocalMockCredential): Promise<LocalMockCredential>;
  findByLoginName(loginNameNormalized: string): Promise<LocalMockCredential | undefined>;
  findByAuthIdentityId(authIdentityId: string): Promise<LocalMockCredential | undefined>;
}

export interface RotateWebCredentialSecretsInput {
  readonly id: string;
  readonly expectedRecoveryHash: string;
  readonly passwordHash: string;
  readonly passwordSalt: string;
  readonly recoveryHash: string;
  readonly recoverySalt: string;
  readonly updatedAt: Instant;
}

export interface WebCredentialRepository {
  create(credential: WebCredential): Promise<WebCredential>;
  findByLoginName(loginNameNormalized: string): Promise<WebCredential | undefined>;
  findByAuthIdentityId(authIdentityId: string): Promise<WebCredential | undefined>;
  rotateSecrets(input: RotateWebCredentialSecretsInput): Promise<WebCredential | undefined>;
}

export interface GuestSessionCredentialRepository {
  create(credential: GuestSessionCredential): Promise<GuestSessionCredential>;
  findById(id: string): Promise<GuestSessionCredential | undefined>;
  findByIdForUpdate(id: string): Promise<GuestSessionCredential | undefined>;
  findByTokenHash(tokenHash: string): Promise<GuestSessionCredential | undefined>;
  findByAnonymousIdentity(
    anonymousIdentityId: AnonymousIdentityId,
  ): Promise<readonly GuestSessionCredential[]>;
  findExpiredBefore(before: Instant): Promise<readonly GuestSessionCredential[]>;
  findRevokedBefore(before: Instant): Promise<readonly GuestSessionCredential[]>;
  markUsed(id: string, lastUsedAt: Instant): Promise<GuestSessionCredential>;
  revoke(id: string, revokedAt: Instant): Promise<GuestSessionCredential>;
  revokeByAnonymousIdentity(
    anonymousIdentityId: AnonymousIdentityId,
    revokedAt: Instant,
  ): Promise<readonly GuestSessionCredential[]>;
  deleteRevoked(id: string): Promise<GuestSessionCredential>;
}

export interface AuthSessionCredentialRepository {
  create(credential: AuthSessionCredential): Promise<AuthSessionCredential>;
  findById(id: string): Promise<AuthSessionCredential | undefined>;
  findByTokenHash(tokenHash: string): Promise<AuthSessionCredential | undefined>;
  revoke(id: string, revokedAt: Instant): Promise<AuthSessionCredential>;
  revokeByUser(userId: UserId, revokedAt: Instant): Promise<readonly AuthSessionCredential[]>;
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
  findByIdForUpdate(id: TestAttemptId): Promise<TestAttempt | undefined>;
  updateInProgress(attempt: TestAttempt): Promise<TestAttempt>;
  complete(id: TestAttemptId, completedAt: Instant): Promise<TestAttempt>;
  findByAnonymousOwner(id: AnonymousIdentityId): Promise<readonly TestAttempt[]>;
  findByAnonymousOwnerForUpdate(id: AnonymousIdentityId): Promise<readonly TestAttempt[]>;
  findByUserOwner(id: UserId): Promise<readonly TestAttempt[]>;
  findStaleAnonymousInProgress(before: Instant): Promise<readonly TestAttempt[]>;
  findCompletedAnonymousBefore(before: Instant): Promise<readonly TestAttempt[]>;
  deleteAnonymousInProgress(id: TestAttemptId): Promise<TestAttempt>;
  transferAnonymousOwnership(input: TransferAttemptOwnershipInput): Promise<TestAttempt>;
}

export interface AnswerRepository {
  create(answer: Answer): Promise<Answer>;
  replaceInProgress(
    attemptId: TestAttemptId,
    questionId: string,
    optionId: string,
    answeredAt: Instant,
    extension?: Pick<Answer, 'response' | 'presentationSnapshot'>,
  ): Promise<Answer>;
  findByAttemptId(attemptId: TestAttemptId): Promise<readonly Answer[]>;
}

export interface AttemptPublicationBindingRepository {
  create(binding: AttemptPublicationBinding): Promise<AttemptPublicationBinding>;
  findByAttemptId(attemptId: TestAttemptId): Promise<AttemptPublicationBinding | undefined>;
}

export interface ResultSnapshotRepository {
  append(snapshot: ResultSnapshot): Promise<ResultSnapshot>;
  findByAttemptId(attemptId: TestAttemptId): Promise<readonly ResultSnapshot[]>;
  findByAttemptIds(attemptIds: readonly TestAttemptId[]): Promise<readonly ResultSnapshot[]>;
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
  readonly localMockCredentials: LocalMockCredentialRepository;
  readonly webCredentials: WebCredentialRepository;
  readonly guestSessionCredentials: GuestSessionCredentialRepository;
  readonly authSessionCredentials: AuthSessionCredentialRepository;
  readonly testAttempts: TestAttemptRepository;
  readonly attemptPublicationBindings: AttemptPublicationBindingRepository;
  readonly answers: AnswerRepository;
  readonly resultSnapshots: ResultSnapshotRepository;
  readonly identityClaims: IdentityClaimRepository;
}

/**
 * Application-facing transaction boundary. The current in-memory adapter provides
 * deterministic, serialized single-process rollback semantics. A future database
 * adapter must map this boundary to a real database transaction.
 */
export interface CloudIdentityUnitOfWork {
  run<T>(work: (repositories: CloudIdentityRepositories) => Promise<T>): Promise<T>;
}

export interface ClaimTransactionRepositories {
  readonly anonymousIdentities: AnonymousIdentityRepository;
  readonly users: UserRepository;
  readonly guestSessionCredentials: GuestSessionCredentialRepository;
  readonly authSessionCredentials: AuthSessionCredentialRepository;
  readonly testAttempts: TestAttemptRepository;
  readonly identityClaims: IdentityClaimRepository;
}

export type CloudIdentityRepositoryErrorCode = 'PERSISTENCE_UNAVAILABLE' | 'TRANSACTION_RETRYABLE';

export class CloudIdentityRepositoryError extends Error {
  readonly code: CloudIdentityRepositoryErrorCode;
  readonly retryable: boolean;

  constructor(code: CloudIdentityRepositoryErrorCode, message: string) {
    super(message);
    this.name = 'CloudIdentityRepositoryError';
    this.code = code;
    this.retryable = code === 'TRANSACTION_RETRYABLE';
  }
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

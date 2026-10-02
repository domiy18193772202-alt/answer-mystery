import type { AuthIdentityId, AuthProvider, Instant, UserId } from './contracts';

export const ACCOUNT_LIFECYCLE_STATES = [
  'ACCOUNT_ACTIVE',
  'ACCOUNT_DELETION_REQUESTED',
  'ACCOUNT_DELETION_PENDING',
  'ACCOUNT_DELETED',
] as const;

export type AccountLifecycleState = (typeof ACCOUNT_LIFECYCLE_STATES)[number];

export interface AccountDeletionAuthority {
  readonly userId: UserId;
  readonly authIdentityId: AuthIdentityId;
  readonly provider: AuthProvider;
  /** Server-derived HMAC digest of the opaque session token. */
  readonly authorityTokenHash: string;
}

export interface AccountDeletionCommand extends AccountDeletionAuthority {
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
  readonly requestedAt: Instant;
}

export interface CompletedAccountDeletionLookup {
  readonly authorityTokenHashes: readonly string[];
  readonly idempotencyKey: string;
}

export interface AccountDeletionReceipt {
  readonly requestId: string;
  readonly state: 'ACCOUNT_DELETED';
  readonly outcome: 'deleted' | 'already_deleted';
  readonly completedAt: Instant;
  readonly deletedAttemptCount: number;
  readonly deletedResultSnapshotCount: number;
  readonly revokedSessionCount: number;
}

export interface AccountLifecyclePersistence {
  findCompletedDeletion(
    lookup: CompletedAccountDeletionLookup,
  ): Promise<AccountDeletionReceipt | undefined>;
  deleteAccount(command: AccountDeletionCommand): Promise<AccountDeletionReceipt>;
}

export type AccountLifecyclePersistenceErrorCode =
  'AUTHORITY_INVALID' | 'IDEMPOTENCY_CONFLICT' | 'PERSISTENCE_UNAVAILABLE';

export class AccountLifecyclePersistenceError extends Error {
  readonly retryable: boolean;

  constructor(readonly code: AccountLifecyclePersistenceErrorCode) {
    super('Account lifecycle persistence is unavailable');
    this.name = 'AccountLifecyclePersistenceError';
    this.retryable = code === 'PERSISTENCE_UNAVAILABLE';
  }
}

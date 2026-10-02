import { createHash } from 'node:crypto';
import type {
  AccountDeletionAuthority,
  AccountDeletionReceipt,
  AccountLifecyclePersistence,
} from '@answer-mystery/domain/cloud-identity';
import { AccountLifecyclePersistenceError } from '@answer-mystery/domain/cloud-identity';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

export type AccountLifecycleApplicationErrorCode =
  | 'AUTH_REQUIRED'
  | 'IDEMPOTENCY_KEY_INVALID'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'UNLINK_REQUIRES_ACCOUNT_DELETION'
  | 'TRANSIENT_FAILURE';

export class AccountLifecycleApplicationError extends Error {
  readonly retryable: boolean;

  constructor(readonly code: AccountLifecycleApplicationErrorCode) {
    super(
      code === 'UNLINK_REQUIRES_ACCOUNT_DELETION'
        ? 'Independent WeChat unlink is unavailable; account deletion is required'
        : 'Account operation is unavailable',
    );
    this.name = 'AccountLifecycleApplicationError';
    this.retryable = code === 'TRANSIENT_FAILURE';
  }
}

export interface AccountAuthorityResolver {
  candidateAuthorityTokenHashes(rawSessionToken: string | undefined): readonly string[];
  resolveAccountAuthority(
    rawSessionToken: string | undefined,
  ): Promise<AccountDeletionAuthority | null>;
}

export interface AccountLifecycleServiceDependencies {
  readonly persistence: AccountLifecyclePersistence;
  readonly authority: AccountAuthorityResolver;
  readonly now: () => string;
}

export interface AccountDeletionRequest {
  readonly rawSessionToken: string | undefined;
  readonly idempotencyKey: string;
}

export interface WeChatUnlinkRequest {
  readonly rawSessionToken: string | undefined;
  readonly idempotencyKey: string;
}

export interface AccountLifecycleService {
  requestDeletion(request: AccountDeletionRequest): Promise<AccountDeletionReceipt>;
  requestWeChatUnlink(request: WeChatUnlinkRequest): Promise<never>;
}

function fail(code: AccountLifecycleApplicationErrorCode): never {
  throw new AccountLifecycleApplicationError(code);
}

function fingerprint(authority: AccountDeletionAuthority): string {
  return `sha256:${createHash('sha256')
    .update(
      JSON.stringify({
        operation: 'account-deletion-v1',
        userId: authority.userId,
        authIdentityId: authority.authIdentityId,
        provider: authority.provider,
      }),
    )
    .digest('hex')}`;
}

function mapPersistenceError(error: unknown): never {
  if (error instanceof AccountLifecyclePersistenceError) {
    if (error.code === 'AUTHORITY_INVALID') fail('AUTH_REQUIRED');
    if (error.code === 'IDEMPOTENCY_CONFLICT') fail('IDEMPOTENCY_KEY_REUSED');
    fail('TRANSIENT_FAILURE');
  }
  fail('TRANSIENT_FAILURE');
}

export function createAccountLifecycleService(
  dependencies: AccountLifecycleServiceDependencies,
): AccountLifecycleService {
  return {
    async requestDeletion(request) {
      if (!IDEMPOTENCY_KEY_PATTERN.test(request.idempotencyKey)) {
        fail('IDEMPOTENCY_KEY_INVALID');
      }
      const authorityTokenHashes = dependencies.authority.candidateAuthorityTokenHashes(
        request.rawSessionToken,
      );
      if (authorityTokenHashes.length === 0) fail('AUTH_REQUIRED');

      try {
        const completed = await dependencies.persistence.findCompletedDeletion({
          authorityTokenHashes,
          idempotencyKey: request.idempotencyKey,
        });
        if (completed) return { ...completed, outcome: 'already_deleted' };

        const authority = await dependencies.authority.resolveAccountAuthority(
          request.rawSessionToken,
        );
        if (!authority) fail('AUTH_REQUIRED');
        return await dependencies.persistence.deleteAccount({
          ...authority,
          idempotencyKey: request.idempotencyKey,
          requestFingerprint: fingerprint(authority),
          requestedAt: dependencies.now(),
        });
      } catch (error) {
        if (error instanceof AccountLifecycleApplicationError) throw error;
        return mapPersistenceError(error);
      }
    },

    async requestWeChatUnlink(request) {
      if (!IDEMPOTENCY_KEY_PATTERN.test(request.idempotencyKey)) {
        fail('IDEMPOTENCY_KEY_INVALID');
      }
      const authority = await dependencies.authority.resolveAccountAuthority(
        request.rawSessionToken,
      );
      if (!authority) fail('AUTH_REQUIRED');
      // Product policy: a WeChat-only account has no alternate login factor. A partial unlink
      // would strand data or make rebinding ambiguous, so this boundary deliberately fails closed.
      fail('UNLINK_REQUIRES_ACCOUNT_DELETION');
    },
  };
}

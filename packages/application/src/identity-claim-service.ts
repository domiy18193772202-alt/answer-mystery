import { createHash } from 'node:crypto';
import type { AuthPrincipal } from '@answer-mystery/auth';
import {
  CloudIdentityContractError,
  CloudIdentityRepositoryError,
  type CloudIdentityUnitOfWork,
  type IdentityClaim,
  type Instant,
} from '@answer-mystery/domain/cloud-identity';
import { GuestSessionError, type GuestSessionService } from './guest-session-service';
import { NO_OP_SECURITY_EVENT_SINK, type SecurityEventSink } from './security-event';

export type IdentityClaimIdKind = 'identityClaim';
export type IdentityClaimCheckpoint =
  'claim_created' | 'attempt_transferred' | 'identity_claimed' | 'credentials_revoked';

export type IdentityClaimApplicationErrorCode =
  | 'AUTH_REQUIRED'
  | 'GUEST_CREDENTIAL_INVALID'
  | 'IDEMPOTENCY_KEY_INVALID'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'CLAIM_CONFLICT'
  | 'TRANSIENT_FAILURE';

export class IdentityClaimApplicationError extends Error {
  readonly code: IdentityClaimApplicationErrorCode;
  readonly retryable: boolean;

  constructor(code: IdentityClaimApplicationErrorCode, retryable = false) {
    super(
      code === 'TRANSIENT_FAILURE'
        ? 'Claim could not be completed; retry is safe'
        : 'Claim is unavailable',
    );
    this.name = 'IdentityClaimApplicationError';
    this.code = code;
    this.retryable = retryable;
  }
}

export interface IdentityClaimServiceDependencies {
  readonly unitOfWork: CloudIdentityUnitOfWork;
  readonly guestSessions: GuestSessionService;
  readonly now: () => Instant;
  readonly nextId: (kind: IdentityClaimIdKind) => string;
  readonly onCheckpoint?: (checkpoint: IdentityClaimCheckpoint) => void;
  readonly securityEvents?: SecurityEventSink;
}

export interface ClaimGuestHistoryCommand {
  readonly principal: AuthPrincipal | null;
  readonly rawGuestToken: string | undefined;
  readonly idempotencyKey: string;
}

export interface ClaimGuestHistoryResult {
  readonly claimId: string;
  readonly outcome: 'claimed' | 'already_claimed';
  readonly claimedAttemptCount: number;
}

export interface IdentityClaimService {
  claimGuestHistory(command: ClaimGuestHistoryCommand): Promise<ClaimGuestHistoryResult>;
}

function fingerprint(anonymousIdentityId: string, targetUserId: string): string {
  return `sha256:${createHash('sha256')
    .update(
      JSON.stringify({
        operation: 'claim-guest-history-v1',
        anonymousIdentityId,
        targetUserId,
      }),
    )
    .digest('hex')}`;
}

function result(
  claim: IdentityClaim,
  outcome: 'claimed' | 'already_claimed',
): ClaimGuestHistoryResult {
  return {
    claimId: claim.id,
    outcome,
    claimedAttemptCount: claim.claimedAttemptCount,
  };
}

function claimFailure(code: IdentityClaimApplicationErrorCode, retryable = false): never {
  throw new IdentityClaimApplicationError(code, retryable);
}

export function createIdentityClaimService(
  dependencies: IdentityClaimServiceDependencies,
): IdentityClaimService {
  const securityEvents = dependencies.securityEvents ?? NO_OP_SECURITY_EVENT_SINK;
  return {
    async claimGuestHistory(command) {
      if (!command.principal) claimFailure('AUTH_REQUIRED');
      if (!/^[A-Za-z0-9._:-]{16,128}$/.test(command.idempotencyKey)) {
        claimFailure('IDEMPOTENCY_KEY_INVALID');
      }

      let resolvedGuest;
      try {
        resolvedGuest = await dependencies.guestSessions.resolveForClaim(command.rawGuestToken);
      } catch (error) {
        if (
          error instanceof GuestSessionError &&
          error.code === 'GUEST_SESSION_REPOSITORY_FAILURE'
        ) {
          claimFailure('TRANSIENT_FAILURE', true);
        }
        claimFailure('GUEST_CREDENTIAL_INVALID');
      }

      const principal = command.principal;
      const anonymousIdentityId = resolvedGuest.anonymousIdentity.id;
      const requestFingerprint = fingerprint(anonymousIdentityId, principal.userId);

      try {
        return await dependencies.unitOfWork.run(async (repositories) => {
          // Lock in owner-first order. Attempt completion follows anonymous owner -> attempt too,
          // preventing a claim/completion race from transferring a partially completed attempt.
          const identity =
            await repositories.anonymousIdentities.findByIdForUpdate(anonymousIdentityId);
          const user = await repositories.users.findByIdForUpdate(principal.userId);
          const credential = await repositories.guestSessionCredentials.findByIdForUpdate(
            resolvedGuest.credential.id,
          );
          if (user?.status !== 'active') claimFailure('AUTH_REQUIRED');
          if (!credential || !identity || credential.anonymousIdentityId !== identity.id) {
            claimFailure('GUEST_CREDENTIAL_INVALID');
          }

          const priorRequest = await repositories.identityClaims.findByUserAndIdempotencyKey(
            principal.userId,
            command.idempotencyKey,
          );
          if (priorRequest) {
            if (
              priorRequest.anonymousIdentityId !== anonymousIdentityId ||
              priorRequest.requestFingerprint !== requestFingerprint
            ) {
              claimFailure('IDEMPOTENCY_KEY_REUSED');
            }
            return result(priorRequest, 'already_claimed');
          }

          const priorClaim =
            await repositories.identityClaims.findByAnonymousIdentity(anonymousIdentityId);
          if (priorClaim) {
            if (priorClaim.targetUserId !== principal.userId) {
              securityEvents.record({
                type: 'cross_user_claim',
                operation: 'claim_guest_history',
              });
              claimFailure('CLAIM_CONFLICT');
            }
            const canonical = await repositories.identityClaims.createCanonical({
              ...priorClaim,
              id: dependencies.nextId('identityClaim'),
              idempotencyKey: command.idempotencyKey,
              requestFingerprint,
            });
            return result(canonical.claim, 'already_claimed');
          }

          const now = dependencies.now();
          if (
            identity.status !== 'active' ||
            credential.revokedAt !== null ||
            Date.parse(credential.expiresAt) <= Date.parse(now) ||
            Date.parse(identity.expiresAt) <= Date.parse(now)
          ) {
            claimFailure('GUEST_CREDENTIAL_INVALID');
          }

          const attempts =
            await repositories.testAttempts.findByAnonymousOwnerForUpdate(anonymousIdentityId);
          const canonical = await repositories.identityClaims.createCanonical({
            id: dependencies.nextId('identityClaim'),
            anonymousIdentityId,
            targetUserId: principal.userId,
            idempotencyKey: command.idempotencyKey,
            requestFingerprint,
            claimedAttemptCount: attempts.length,
            completedAt: now,
          });
          dependencies.onCheckpoint?.('claim_created');

          for (const attempt of attempts) {
            await repositories.testAttempts.transferAnonymousOwnership({
              attemptId: attempt.id,
              expectedAnonymousIdentityId: anonymousIdentityId,
              targetUserId: principal.userId,
              ownershipClaimId: canonical.claim.id,
            });
            dependencies.onCheckpoint?.('attempt_transferred');
          }
          await repositories.anonymousIdentities.setStatus(anonymousIdentityId, 'claimed');
          dependencies.onCheckpoint?.('identity_claimed');
          await repositories.guestSessionCredentials.revokeByAnonymousIdentity(
            anonymousIdentityId,
            now,
          );
          dependencies.onCheckpoint?.('credentials_revoked');

          return result(canonical.claim, 'claimed');
        });
      } catch (error) {
        if (error instanceof IdentityClaimApplicationError) throw error;
        if (error instanceof CloudIdentityRepositoryError) {
          claimFailure('TRANSIENT_FAILURE', true);
        }
        if (error instanceof CloudIdentityContractError) {
          if (error.code === 'IDEMPOTENCY_KEY_REUSED') claimFailure('IDEMPOTENCY_KEY_REUSED');
          if (error.code === 'CLAIM_CONFLICT') claimFailure('CLAIM_CONFLICT');
        }
        claimFailure('TRANSIENT_FAILURE', true);
      }
    },
  };
}

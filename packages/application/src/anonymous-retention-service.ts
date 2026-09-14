import {
  CloudIdentityRepositoryError,
  type CloudIdentityUnitOfWork,
  type Instant,
} from '@answer-mystery/domain/cloud-identity';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface AnonymousRetentionPolicy {
  readonly label: 'NON-PRODUCTION DEFAULT' | string;
  readonly guestCredentialLifetimeMs: number;
  readonly unclaimedIdentityLifetimeMs: number;
  readonly inProgressAttemptLifetimeMs: number;
  readonly completedGuestAttemptLifetimeMs: number;
  readonly credentialTombstoneLifetimeMs: number;
}

export const NON_PRODUCTION_ANONYMOUS_RETENTION_POLICY: AnonymousRetentionPolicy = {
  label: 'NON-PRODUCTION DEFAULT',
  guestCredentialLifetimeMs: 30 * DAY_MS,
  unclaimedIdentityLifetimeMs: 30 * DAY_MS,
  inProgressAttemptLifetimeMs: 7 * DAY_MS,
  completedGuestAttemptLifetimeMs: 90 * DAY_MS,
  credentialTombstoneLifetimeMs: 30 * DAY_MS,
};

/** Gate 12 makes the production policy explicit without changing the accepted retention windows. */
export const GATE12_PRODUCTION_ANONYMOUS_RETENTION_POLICY: AnonymousRetentionPolicy = {
  ...NON_PRODUCTION_ANONYMOUS_RETENTION_POLICY,
  label: 'GATE 12 PRODUCTION',
};

export interface AnonymousRetentionCleanupResult {
  readonly dryRun: boolean;
  readonly credentialsToRevoke: number;
  readonly credentialTombstonesToDelete: number;
  readonly staleDraftAttemptsToDelete: number;
  readonly anonymousIdentitiesToExpire: number;
  /** Immutable completed guest audit rows are access-expired, not physically deleted in this Gate. */
  readonly completedGuestAttemptsRetainedForAudit: number;
  readonly credentialsRevoked: number;
  readonly credentialTombstonesDeleted: number;
  readonly staleDraftAttemptsDeleted: number;
  readonly anonymousIdentitiesExpired: number;
}

export interface AnonymousRetentionService {
  cleanupExpiredAnonymousData(options: {
    readonly dryRun: boolean;
  }): Promise<AnonymousRetentionCleanupResult>;
}

export interface AnonymousRetentionServiceDependencies {
  readonly unitOfWork: CloudIdentityUnitOfWork;
  readonly policy: AnonymousRetentionPolicy;
  readonly now: () => Instant;
}

export class AnonymousRetentionApplicationError extends Error {
  readonly code = 'RETENTION_PERSISTENCE_UNAVAILABLE' as const;
  readonly retryable = true;

  constructor() {
    super('Anonymous retention cleanup is temporarily unavailable');
    this.name = 'AnonymousRetentionApplicationError';
  }
}

function validatePolicy(policy: AnonymousRetentionPolicy): void {
  const durations = [
    policy.guestCredentialLifetimeMs,
    policy.unclaimedIdentityLifetimeMs,
    policy.inProgressAttemptLifetimeMs,
    policy.completedGuestAttemptLifetimeMs,
    policy.credentialTombstoneLifetimeMs,
  ];
  if (durations.some((duration) => !Number.isSafeInteger(duration) || duration <= 0)) {
    throw new Error('Anonymous retention durations must be positive integer milliseconds');
  }
}

function before(nowMs: number, durationMs: number): Instant {
  return new Date(nowMs - durationMs).toISOString();
}

export function createAnonymousRetentionService(
  dependencies: AnonymousRetentionServiceDependencies,
): AnonymousRetentionService {
  validatePolicy(dependencies.policy);

  return {
    async cleanupExpiredAnonymousData({ dryRun }) {
      const now = dependencies.now();
      const nowMs = Date.parse(now);
      if (!Number.isFinite(nowMs)) throw new Error('Retention clock must return a UTC instant');

      try {
        return await dependencies.unitOfWork.run(async (repositories) => {
          const [expiredCredentials, revokedTombstones, staleDrafts, activeIdentities, completed] =
            await Promise.all([
              repositories.guestSessionCredentials.findExpiredBefore(now),
              repositories.guestSessionCredentials.findRevokedBefore(
                before(nowMs, dependencies.policy.credentialTombstoneLifetimeMs),
              ),
              repositories.testAttempts.findStaleAnonymousInProgress(
                before(nowMs, dependencies.policy.inProgressAttemptLifetimeMs),
              ),
              repositories.anonymousIdentities.findByStatus('active'),
              repositories.testAttempts.findCompletedAnonymousBefore(
                before(nowMs, dependencies.policy.completedGuestAttemptLifetimeMs),
              ),
            ]);
          const credentialsToRevoke = expiredCredentials.filter(
            (credential) => credential.revokedAt === null,
          );
          const identitiesToExpire = activeIdentities.filter(
            (identity) =>
              identity.createdAt <=
                before(nowMs, dependencies.policy.unclaimedIdentityLifetimeMs) &&
              identity.expiresAt <= now,
          );
          const candidates = {
            credentialsToRevoke: credentialsToRevoke.length,
            credentialTombstonesToDelete: revokedTombstones.length,
            staleDraftAttemptsToDelete: staleDrafts.length,
            anonymousIdentitiesToExpire: identitiesToExpire.length,
            completedGuestAttemptsRetainedForAudit: completed.length,
          };
          if (dryRun) {
            return {
              dryRun: true,
              ...candidates,
              credentialsRevoked: 0,
              credentialTombstonesDeleted: 0,
              staleDraftAttemptsDeleted: 0,
              anonymousIdentitiesExpired: 0,
            };
          }

          // Match claim/completion lock order: anonymous owner first, then attempt/credential.
          const ownerIds = new Set<string>();
          for (const attempt of staleDrafts) {
            if (attempt.anonymousIdentityId) ownerIds.add(attempt.anonymousIdentityId);
          }
          for (const identity of identitiesToExpire) ownerIds.add(identity.id);
          for (const credential of [...credentialsToRevoke, ...revokedTombstones]) {
            ownerIds.add(credential.anonymousIdentityId);
          }
          for (const ownerId of [...ownerIds].sort()) {
            await repositories.anonymousIdentities.findByIdForUpdate(ownerId);
          }

          let staleDraftAttemptsDeleted = 0;
          for (const candidate of [...staleDrafts].sort((a, b) => a.id.localeCompare(b.id))) {
            const current = await repositories.testAttempts.findByIdForUpdate(candidate.id);
            if (
              current?.status === 'in_progress' &&
              current.anonymousIdentityId === candidate.anonymousIdentityId &&
              current.startedAt <= before(nowMs, dependencies.policy.inProgressAttemptLifetimeMs)
            ) {
              await repositories.testAttempts.deleteAnonymousInProgress(current.id);
              staleDraftAttemptsDeleted += 1;
            }
          }

          let anonymousIdentitiesExpired = 0;
          for (const candidate of identitiesToExpire) {
            const current = await repositories.anonymousIdentities.findById(candidate.id);
            if (current?.status === 'active' && current.expiresAt <= now) {
              await repositories.anonymousIdentities.setStatus(current.id, 'expired');
              anonymousIdentitiesExpired += 1;
            }
          }

          let credentialsRevoked = 0;
          for (const candidate of credentialsToRevoke) {
            const current = await repositories.guestSessionCredentials.findByIdForUpdate(
              candidate.id,
            );
            if (current?.revokedAt === null && current.expiresAt <= now) {
              await repositories.guestSessionCredentials.revoke(current.id, now);
              credentialsRevoked += 1;
            }
          }

          let credentialTombstonesDeleted = 0;
          const tombstoneBefore = before(nowMs, dependencies.policy.credentialTombstoneLifetimeMs);
          for (const candidate of revokedTombstones) {
            const current = await repositories.guestSessionCredentials.findByIdForUpdate(
              candidate.id,
            );
            if (current && current.revokedAt !== null && current.revokedAt <= tombstoneBefore) {
              await repositories.guestSessionCredentials.deleteRevoked(current.id);
              credentialTombstonesDeleted += 1;
            }
          }

          return {
            dryRun: false,
            ...candidates,
            credentialsRevoked,
            credentialTombstonesDeleted,
            staleDraftAttemptsDeleted,
            anonymousIdentitiesExpired,
          };
        });
      } catch (error) {
        if (error instanceof CloudIdentityRepositoryError) {
          throw new AnonymousRetentionApplicationError();
        }
        throw error;
      }
    },
  };
}

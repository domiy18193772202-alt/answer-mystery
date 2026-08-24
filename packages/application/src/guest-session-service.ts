import type { OpaqueTokenCodec } from '@answer-mystery/auth';
import type {
  AnonymousIdentity,
  CloudIdentityRepositories,
  CloudIdentityUnitOfWork,
  GuestSessionCredential,
  Instant,
} from '@answer-mystery/domain/cloud-identity';
import { NO_OP_SECURITY_EVENT_SINK, type SecurityEventSink } from './security-event';

export type GuestSessionIdKind = 'anonymousIdentity' | 'guestSession';

export type GuestSessionErrorCode =
  | 'GUEST_TOKEN_MISSING'
  | 'GUEST_TOKEN_MALFORMED'
  | 'GUEST_TOKEN_UNKNOWN'
  | 'GUEST_TOKEN_EXPIRED'
  | 'GUEST_TOKEN_REVOKED'
  | 'ANONYMOUS_IDENTITY_INACTIVE'
  | 'GUEST_SESSION_REPOSITORY_FAILURE';

export class GuestSessionError extends Error {
  readonly code: GuestSessionErrorCode;

  constructor(code: GuestSessionErrorCode, message: string) {
    super(message);
    this.name = 'GuestSessionError';
    this.code = code;
  }
}

export interface GuestSessionServiceDependencies {
  readonly unitOfWork: CloudIdentityUnitOfWork;
  readonly tokenCodec: OpaqueTokenCodec;
  readonly now: () => Instant;
  readonly anonymousIdentityExpiresAt: (createdAt: Instant) => Instant;
  readonly credentialExpiresAt: (createdAt: Instant) => Instant;
  readonly nextId: (kind: GuestSessionIdKind) => string;
  readonly securityEvents?: SecurityEventSink;
}

export interface IssuedGuestSession {
  readonly anonymousIdentity: AnonymousIdentity;
  readonly credential: GuestSessionCredential;
  readonly rawToken: string;
}

export interface ResolvedGuestSession {
  readonly anonymousIdentity: AnonymousIdentity;
  readonly credential: GuestSessionCredential;
}

export interface GuestSessionService {
  issue(): Promise<IssuedGuestSession>;
  resolve(rawToken: string | undefined): Promise<ResolvedGuestSession>;
  resolveForClaim(rawToken: string | undefined): Promise<ResolvedGuestSession>;
  rotate(rawToken: string | undefined): Promise<IssuedGuestSession>;
}

function failure(code: GuestSessionErrorCode, message = 'Guest session is unavailable'): never {
  throw new GuestSessionError(code, message);
}

function hasExpired(expiresAt: Instant, now: Instant): boolean {
  return Date.parse(expiresAt) <= Date.parse(now);
}

export function createGuestSessionService(
  dependencies: GuestSessionServiceDependencies,
): GuestSessionService {
  const securityEvents = dependencies.securityEvents ?? NO_OP_SECURITY_EVENT_SINK;

  function invalidCredential(reason: GuestSessionErrorCode): never {
    securityEvents.record({
      type: 'invalid_credential',
      credentialKind: 'guest',
      reason,
    });
    return failure(reason);
  }

  async function resolveStoredCredential(
    repositories: CloudIdentityRepositories,
    rawToken: string | undefined,
    allowRevoked: boolean,
  ): Promise<ResolvedGuestSession> {
    if (rawToken === undefined) invalidCredential('GUEST_TOKEN_MISSING');
    if (!dependencies.tokenCodec.isWellFormed(rawToken)) invalidCredential('GUEST_TOKEN_MALFORMED');

    let candidates: readonly GuestSessionCredential[];
    try {
      candidates = (
        await Promise.all(
          dependencies.tokenCodec
            .candidateDigests(rawToken)
            .map(({ tokenHash }) =>
              repositories.guestSessionCredentials.findByTokenHash(tokenHash),
            ),
        )
      ).filter((value): value is GuestSessionCredential => value !== undefined);
    } catch {
      failure('GUEST_SESSION_REPOSITORY_FAILURE');
    }

    const credential = candidates.find((candidate) => {
      const expected = dependencies.tokenCodec.digest(rawToken, candidate.tokenHashKeyVersion);
      return dependencies.tokenCodec.safelyMatches(candidate.tokenHash, expected.tokenHash);
    });
    if (!credential) invalidCredential('GUEST_TOKEN_UNKNOWN');

    const now = dependencies.now();
    if (hasExpired(credential.expiresAt, now)) invalidCredential('GUEST_TOKEN_EXPIRED');
    if (credential.revokedAt !== null && !allowRevoked) invalidCredential('GUEST_TOKEN_REVOKED');

    let anonymousIdentity: AnonymousIdentity | undefined;
    try {
      anonymousIdentity = await repositories.anonymousIdentities.findById(
        credential.anonymousIdentityId,
      );
    } catch {
      failure('GUEST_SESSION_REPOSITORY_FAILURE');
    }
    if (!anonymousIdentity) invalidCredential('GUEST_TOKEN_UNKNOWN');
    if (hasExpired(anonymousIdentity.expiresAt, now)) invalidCredential('GUEST_TOKEN_EXPIRED');
    if (
      anonymousIdentity.status !== 'active' &&
      !(allowRevoked && anonymousIdentity.status === 'claimed')
    ) {
      invalidCredential('ANONYMOUS_IDENTITY_INACTIVE');
    }

    if (!allowRevoked) {
      try {
        const usedCredential = await repositories.guestSessionCredentials.markUsed(
          credential.id,
          now,
        );
        return { anonymousIdentity, credential: usedCredential };
      } catch {
        failure('GUEST_SESSION_REPOSITORY_FAILURE');
      }
    }
    return { anonymousIdentity, credential };
  }

  return {
    async issue() {
      const rawToken = dependencies.tokenCodec.issue();
      const digest = dependencies.tokenCodec.digest(
        rawToken,
        dependencies.tokenCodec.activeKeyVersion,
      );
      return dependencies.unitOfWork.run(async (repositories) => {
        const createdAt = dependencies.now();
        const anonymousIdentity = await repositories.anonymousIdentities.create({
          id: dependencies.nextId('anonymousIdentity'),
          status: 'active',
          createdAt,
          lastSeenAt: createdAt,
          expiresAt: dependencies.anonymousIdentityExpiresAt(createdAt),
        });
        const credential = await repositories.guestSessionCredentials.create({
          id: dependencies.nextId('guestSession'),
          anonymousIdentityId: anonymousIdentity.id,
          tokenHash: digest.tokenHash,
          tokenHashKeyVersion: digest.keyVersion,
          createdAt,
          lastUsedAt: createdAt,
          expiresAt: dependencies.credentialExpiresAt(createdAt),
          revokedAt: null,
        });
        return { anonymousIdentity, credential, rawToken };
      });
    },

    async resolve(rawToken) {
      return dependencies.unitOfWork.run((repositories) =>
        resolveStoredCredential(repositories, rawToken, false),
      );
    },

    async resolveForClaim(rawToken) {
      return dependencies.unitOfWork.run((repositories) =>
        resolveStoredCredential(repositories, rawToken, true),
      );
    },

    async rotate(rawToken) {
      return dependencies.unitOfWork.run(async (repositories) => {
        const current = await resolveStoredCredential(repositories, rawToken, false);
        const nextRawToken = dependencies.tokenCodec.issue();
        const digest = dependencies.tokenCodec.digest(
          nextRawToken,
          dependencies.tokenCodec.activeKeyVersion,
        );
        const createdAt = dependencies.now();
        const credential = await repositories.guestSessionCredentials.create({
          id: dependencies.nextId('guestSession'),
          anonymousIdentityId: current.anonymousIdentity.id,
          tokenHash: digest.tokenHash,
          tokenHashKeyVersion: digest.keyVersion,
          createdAt,
          lastUsedAt: createdAt,
          expiresAt: dependencies.credentialExpiresAt(createdAt),
          revokedAt: null,
        });
        await repositories.guestSessionCredentials.revoke(current.credential.id, createdAt);
        return {
          anonymousIdentity: current.anonymousIdentity,
          credential,
          rawToken: nextRawToken,
        };
      });
    },
  };
}

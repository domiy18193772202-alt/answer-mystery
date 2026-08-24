import type {
  AuthProvider,
  AuthSessionCredential,
  CloudIdentityUnitOfWork,
  Instant,
} from '@answer-mystery/domain/cloud-identity';
import { CloudIdentityContractError } from '@answer-mystery/domain/cloud-identity';
import type { OpaqueTokenCodec } from './opaque-token';

export interface AuthPrincipal {
  readonly userId: string;
  readonly authIdentityId: string;
  readonly provider: AuthProvider;
}

export interface AuthRuntimeAdapter {
  resolve(rawSessionToken: string | undefined): Promise<AuthPrincipal | null>;
}

export type MockAuthIdKind = 'user' | 'authIdentity' | 'providerSubject' | 'authSession';

export interface MockAuthAdapterDependencies {
  readonly environment: 'development' | 'test' | 'production';
  readonly unitOfWork: CloudIdentityUnitOfWork;
  readonly tokenCodec: OpaqueTokenCodec;
  readonly now: () => Instant;
  readonly sessionExpiresAt: (createdAt: Instant) => Instant;
  readonly nextId: (kind: MockAuthIdKind) => string;
}

export interface MockAuthRegistration {
  readonly principal: AuthPrincipal;
  readonly rawSessionToken: string;
}

export interface MockAuthRegistrationOptions {
  /** Server-controlled deterministic subject for integration tests; never accept this from a route body. */
  readonly providerSubject?: string;
}

export interface MockAuthAdapter extends AuthRuntimeAdapter {
  register(options?: MockAuthRegistrationOptions): Promise<MockAuthRegistration>;
  revoke(rawSessionToken: string | undefined): Promise<void>;
  reset(): void;
}

export function createMockAuthAdapter(dependencies: MockAuthAdapterDependencies): MockAuthAdapter {
  if (dependencies.environment === 'production') {
    throw new Error('Mock Auth is unavailable in production');
  }

  return {
    async register(options = {}) {
      const createdAt = dependencies.now();
      const providerSubject = options.providerSubject ?? dependencies.nextId('providerSubject');
      const rawSessionToken = dependencies.tokenCodec.issue();
      const digest = dependencies.tokenCodec.digest(
        rawSessionToken,
        dependencies.tokenCodec.activeKeyVersion,
      );

      const persistRegistration = () =>
        dependencies.unitOfWork.run(async (repositories): Promise<AuthPrincipal> => {
          let identity = await repositories.authIdentities.findByProviderSubject(
            'mock',
            providerSubject,
          );
          if (!identity) {
            const userId = dependencies.nextId('user');
            await repositories.users.create({ id: userId, status: 'active', createdAt });
            identity = await repositories.authIdentities.create({
              id: dependencies.nextId('authIdentity'),
              userId,
              provider: 'mock',
              providerSubject,
              verifiedAt: createdAt,
              createdAt,
              disabledAt: null,
            });
          }

          const user = await repositories.users.findById(identity.userId);
          if (user?.status !== 'active' || identity.disabledAt !== null) {
            throw new Error('Mock Auth identity is unavailable');
          }

          await repositories.authSessionCredentials.create({
            id: dependencies.nextId('authSession'),
            userId: user.id,
            authIdentityId: identity.id,
            tokenHash: digest.tokenHash,
            tokenHashKeyVersion: digest.keyVersion,
            createdAt,
            expiresAt: dependencies.sessionExpiresAt(createdAt),
            revokedAt: null,
          });
          return { userId: user.id, authIdentityId: identity.id, provider: 'mock' };
        });

      let principal: AuthPrincipal;
      try {
        principal = await persistRegistration();
      } catch (error) {
        if (
          !(error instanceof CloudIdentityContractError) ||
          error.code !== 'DUPLICATE_AUTH_SUBJECT'
        ) {
          throw error;
        }
        // A concurrent registration may win the provider-subject unique constraint.
        // Retry resolves that canonical identity and creates only a fresh session.
        principal = await persistRegistration();
      }
      return { principal, rawSessionToken };
    },

    async resolve(rawSessionToken) {
      if (!dependencies.tokenCodec.isWellFormed(rawSessionToken)) return null;

      return dependencies.unitOfWork.run(async (repositories) => {
        const matches = (
          await Promise.all(
            dependencies.tokenCodec
              .candidateDigests(rawSessionToken)
              .map(({ tokenHash }) =>
                repositories.authSessionCredentials.findByTokenHash(tokenHash),
              ),
          )
        ).filter((session): session is AuthSessionCredential => session !== undefined);
        const session = matches.find((candidate) => {
          const expected = dependencies.tokenCodec.digest(
            rawSessionToken,
            candidate.tokenHashKeyVersion,
          );
          return dependencies.tokenCodec.safelyMatches(candidate.tokenHash, expected.tokenHash);
        });
        if (
          !session ||
          session.revokedAt !== null ||
          Date.parse(session.expiresAt) <= Date.parse(dependencies.now())
        ) {
          return null;
        }

        const [user, identity] = await Promise.all([
          repositories.users.findById(session.userId),
          repositories.authIdentities.findById(session.authIdentityId),
        ]);
        if (
          user?.status !== 'active' ||
          !identity ||
          identity.disabledAt !== null ||
          identity.userId !== user.id ||
          identity.provider !== 'mock'
        ) {
          return null;
        }
        return { userId: user.id, authIdentityId: identity.id, provider: 'mock' };
      });
    },

    async revoke(rawSessionToken) {
      if (!dependencies.tokenCodec.isWellFormed(rawSessionToken)) return;
      await dependencies.unitOfWork.run(async (repositories) => {
        const matches = (
          await Promise.all(
            dependencies.tokenCodec
              .candidateDigests(rawSessionToken)
              .map(({ tokenHash }) =>
                repositories.authSessionCredentials.findByTokenHash(tokenHash),
              ),
          )
        ).filter((session): session is AuthSessionCredential => session !== undefined);
        const session = matches.find((candidate) => {
          const expected = dependencies.tokenCodec.digest(
            rawSessionToken,
            candidate.tokenHashKeyVersion,
          );
          return dependencies.tokenCodec.safelyMatches(candidate.tokenHash, expected.tokenHash);
        });
        if (session && session.revokedAt === null) {
          await repositories.authSessionCredentials.revoke(session.id, dependencies.now());
        }
      });
    },

    reset() {
      // Durable auth sessions are cleared only through the owning persistence test reset.
    },
  };
}

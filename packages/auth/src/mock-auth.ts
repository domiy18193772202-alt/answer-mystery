import {
  randomBytes as secureRandomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual,
} from 'node:crypto';
import type {
  AuthProvider,
  AuthSessionCredential,
  CloudIdentityRepositories,
  CloudIdentityUnitOfWork,
  Instant,
  LocalMockCredential,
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

export type MockAuthIdKind =
  'user' | 'authIdentity' | 'providerSubject' | 'authSession' | 'localCredential';

export interface MockAuthAdapterDependencies {
  readonly environment: 'development' | 'test' | 'production';
  readonly unitOfWork: CloudIdentityUnitOfWork;
  readonly tokenCodec: OpaqueTokenCodec;
  readonly now: () => Instant;
  readonly sessionExpiresAt: (createdAt: Instant) => Instant;
  readonly nextId: (kind: MockAuthIdKind) => string;
  readonly passwordSaltBytes?: (size: number) => Uint8Array;
}

export interface MockAuthRegistration {
  readonly principal: AuthPrincipal;
  readonly rawSessionToken: string;
}

export interface MockAuthRegistrationOptions {
  /** Server-controlled deterministic subject for integration tests; never accept this from a route body. */
  readonly providerSubject?: string;
}

export interface LocalMockAccount {
  readonly displayName: string;
  readonly loginName: string;
}

export interface LocalMockRegistrationInput {
  readonly displayName: string;
  readonly loginName: string;
  readonly password: string;
}

export interface LocalMockLoginInput {
  readonly loginName: string;
  readonly password: string;
}

export type LocalMockAuthErrorCode =
  'INVALID_REGISTRATION' | 'LOGIN_UNAVAILABLE' | 'INVALID_CREDENTIALS';

export class LocalMockAuthError extends Error {
  constructor(readonly code: LocalMockAuthErrorCode) {
    super('The local account request could not be completed');
    this.name = 'LocalMockAuthError';
  }
}

export interface MockAuthAdapter extends AuthRuntimeAdapter {
  register(options?: MockAuthRegistrationOptions): Promise<MockAuthRegistration>;
  registerLocal(input: LocalMockRegistrationInput): Promise<MockAuthRegistration>;
  loginLocal(input: LocalMockLoginInput): Promise<MockAuthRegistration>;
  account(principal: AuthPrincipal): Promise<LocalMockAccount | null>;
  revoke(rawSessionToken: string | undefined): Promise<void>;
  reset(): void;
}

const SCRYPT_KEY_BYTES = 32;
const SCRYPT_OPTIONS = { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

function derivePassword(password: string, salt: Uint8Array): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(password, salt, SCRYPT_KEY_BYTES, SCRYPT_OPTIONS, (error, derived) => {
      if (error) reject(error);
      else resolve(derived as Buffer);
    });
  });
}

function normalizedLoginName(input: string): string | null {
  const value = input.normalize('NFKC').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value) ? value : null;
}

function normalizedDisplayName(input: string): string | null {
  const value = input.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const length = [...value].length;
  return length >= 1 && length <= 24 ? value : null;
}

function validPassword(input: string): boolean {
  const length = [...input].length;
  const bytes = Buffer.byteLength(input, 'utf8');
  return length >= 10 && length <= 72 && bytes <= 128;
}

export function createMockAuthAdapter(dependencies: MockAuthAdapterDependencies): MockAuthAdapter {
  if (dependencies.environment === 'production') {
    throw new Error('Mock Auth is unavailable in production');
  }

  const saltBytes = dependencies.passwordSaltBytes ?? secureRandomBytes;
  const dummySalt = Buffer.from(saltBytes(16));
  const dummyHash = Buffer.from(saltBytes(SCRYPT_KEY_BYTES));

  const sessionMaterial = (createdAt: Instant) => {
    const rawSessionToken = dependencies.tokenCodec.issue();
    const digest = dependencies.tokenCodec.digest(
      rawSessionToken,
      dependencies.tokenCodec.activeKeyVersion,
    );
    return { rawSessionToken, digest, createdAt };
  };

  const persistSession = async (
    repositories: CloudIdentityRepositories,
    principal: AuthPrincipal,
    material: ReturnType<typeof sessionMaterial>,
  ) => {
    await repositories.authSessionCredentials.create({
      id: dependencies.nextId('authSession'),
      userId: principal.userId,
      authIdentityId: principal.authIdentityId,
      tokenHash: material.digest.tokenHash,
      tokenHashKeyVersion: material.digest.keyVersion,
      createdAt: material.createdAt,
      expiresAt: dependencies.sessionExpiresAt(material.createdAt),
      revokedAt: null,
    });
  };

  return {
    async register(options = {}) {
      const createdAt = dependencies.now();
      const providerSubject = options.providerSubject ?? dependencies.nextId('providerSubject');
      const material = sessionMaterial(createdAt);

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

          const principal = {
            userId: user.id,
            authIdentityId: identity.id,
            provider: 'mock' as const,
          };
          await persistSession(repositories, principal, material);
          return principal;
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
      return { principal, rawSessionToken: material.rawSessionToken };
    },

    async registerLocal(input) {
      const loginNameNormalized = normalizedLoginName(input.loginName);
      const displayName = normalizedDisplayName(input.displayName);
      if (!loginNameNormalized || !displayName || !validPassword(input.password)) {
        throw new LocalMockAuthError('INVALID_REGISTRATION');
      }

      const createdAt = dependencies.now();
      const salt = Buffer.from(saltBytes(16));
      const passwordHash = await derivePassword(input.password, salt);
      const material = sessionMaterial(createdAt);
      try {
        const principal = await dependencies.unitOfWork.run(async (repositories) => {
          if (await repositories.localMockCredentials.findByLoginName(loginNameNormalized)) {
            throw new LocalMockAuthError('LOGIN_UNAVAILABLE');
          }
          const user = await repositories.users.create({
            id: dependencies.nextId('user'),
            status: 'active',
            createdAt,
          });
          const identity = await repositories.authIdentities.create({
            id: dependencies.nextId('authIdentity'),
            userId: user.id,
            provider: 'mock',
            providerSubject: dependencies.nextId('providerSubject'),
            verifiedAt: createdAt,
            createdAt,
            disabledAt: null,
          });
          const credential: LocalMockCredential = {
            id: dependencies.nextId('localCredential'),
            authIdentityId: identity.id,
            loginNameNormalized,
            displayName,
            passwordHash: passwordHash.toString('base64'),
            passwordSalt: salt.toString('base64'),
            passwordHashAlgorithm: 'scrypt-v1',
            createdAt,
          };
          await repositories.localMockCredentials.create(credential);
          const next = {
            userId: user.id,
            authIdentityId: identity.id,
            provider: 'mock' as const,
          };
          await persistSession(repositories, next, material);
          return next;
        });
        return { principal, rawSessionToken: material.rawSessionToken };
      } catch (error) {
        if (
          error instanceof LocalMockAuthError ||
          (error instanceof CloudIdentityContractError &&
            ['DUPLICATE_LOCAL_LOGIN', 'DUPLICATE_AUTH_SUBJECT'].includes(error.code))
        ) {
          throw new LocalMockAuthError('LOGIN_UNAVAILABLE');
        }
        throw error;
      }
    },

    async loginLocal(input) {
      const loginNameNormalized = normalizedLoginName(input.loginName);
      const credential = loginNameNormalized
        ? await dependencies.unitOfWork.run((repositories) =>
            repositories.localMockCredentials.findByLoginName(loginNameNormalized),
          )
        : undefined;
      const salt = credential ? Buffer.from(credential.passwordSalt, 'base64') : dummySalt;
      const expected = credential ? Buffer.from(credential.passwordHash, 'base64') : dummyHash;
      const actual = await derivePassword(input.password, salt);
      const matches =
        expected.length === actual.length && timingSafeEqual(new Uint8Array(expected), actual);
      if (!credential || !matches) throw new LocalMockAuthError('INVALID_CREDENTIALS');

      const createdAt = dependencies.now();
      const material = sessionMaterial(createdAt);
      const principal = await dependencies.unitOfWork.run(async (repositories) => {
        const [identity, currentCredential] = await Promise.all([
          repositories.authIdentities.findById(credential.authIdentityId),
          repositories.localMockCredentials.findByAuthIdentityId(credential.authIdentityId),
        ]);
        const user = identity ? await repositories.users.findById(identity.userId) : undefined;
        if (
          !identity ||
          identity.provider !== 'mock' ||
          identity.disabledAt !== null ||
          user?.status !== 'active' ||
          currentCredential?.id !== credential.id
        ) {
          throw new LocalMockAuthError('INVALID_CREDENTIALS');
        }
        const next = {
          userId: user.id,
          authIdentityId: identity.id,
          provider: 'mock' as const,
        };
        await persistSession(repositories, next, material);
        return next;
      });
      return { principal, rawSessionToken: material.rawSessionToken };
    },

    async account(principal) {
      return dependencies.unitOfWork.run(async (repositories) => {
        const credential = await repositories.localMockCredentials.findByAuthIdentityId(
          principal.authIdentityId,
        );
        if (!credential) return null;
        return {
          displayName: credential.displayName,
          loginName: credential.loginNameNormalized,
        };
      });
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

import {
  createHmac,
  randomBytes as secureRandomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual,
} from 'node:crypto';
import type {
  AccountDeletionAuthority,
  AuthSessionCredential,
  CloudIdentityRepositories,
  CloudIdentityUnitOfWork,
  Instant,
} from '@answer-mystery/domain/cloud-identity';
import { CloudIdentityContractError } from '@answer-mystery/domain/cloud-identity';
import type { AuthPrincipal, AuthRuntimeAdapter } from './mock-auth';
import type { OpaqueTokenCodec } from './opaque-token';

export type WebCredentialIdKind =
  'user' | 'authIdentity' | 'providerSubject' | 'authSession' | 'webCredential';

export interface WebCredentialAuthDependencies {
  readonly unitOfWork: CloudIdentityUnitOfWork;
  readonly tokenCodec: OpaqueTokenCodec;
  readonly credentialPepper: Uint8Array;
  readonly now: () => Instant;
  readonly sessionExpiresAt: (createdAt: Instant) => Instant;
  readonly nextId: (kind: WebCredentialIdKind) => string;
  readonly randomBytes?: (size: number) => Uint8Array;
}

export interface WebCredentialRegistrationInput {
  readonly displayName: string;
  readonly loginName: string;
  readonly password: string;
}

export interface WebCredentialLoginInput {
  readonly loginName: string;
  readonly password: string;
}

export interface WebCredentialRecoveryInput {
  readonly loginName: string;
  readonly recoveryKey: string;
  readonly newPassword: string;
}

export interface WebCredentialAccount {
  readonly displayName: string;
  readonly loginName: string;
}

export interface WebCredentialAuthentication {
  readonly principal: AuthPrincipal & { readonly provider: 'web_credentials' };
  readonly rawSessionToken: string;
}

export interface WebCredentialRegistration extends WebCredentialAuthentication {
  /** Returned once and never persisted in plaintext. */
  readonly recoveryKey: string;
}

export interface WebCredentialRecovery {
  /** Replacement recovery key returned once after all older sessions are revoked. */
  readonly recoveryKey: string;
}

export type WebCredentialAuthErrorCode =
  'INVALID_REGISTRATION' | 'USERNAME_UNAVAILABLE' | 'INVALID_CREDENTIALS' | 'INVALID_RECOVERY';

export class WebCredentialAuthError extends Error {
  constructor(readonly code: WebCredentialAuthErrorCode) {
    super('The Web credential request could not be completed');
    this.name = 'WebCredentialAuthError';
  }
}

export interface WebCredentialAuthAdapter extends AuthRuntimeAdapter {
  register(input: WebCredentialRegistrationInput): Promise<WebCredentialRegistration>;
  login(input: WebCredentialLoginInput): Promise<WebCredentialAuthentication>;
  recover(input: WebCredentialRecoveryInput): Promise<WebCredentialRecovery>;
  account(principal: AuthPrincipal): Promise<WebCredentialAccount | null>;
  revoke(rawSessionToken: string | undefined): Promise<void>;
  candidateAuthorityTokenHashes(rawSessionToken: string | undefined): readonly string[];
  resolveAccountAuthority(
    rawSessionToken: string | undefined,
  ): Promise<AccountDeletionAuthority | null>;
}

const HASH_BYTES = 32;
const SALT_BYTES = 16;
const RECOVERY_BYTES = 32;
const SCRYPT_OPTIONS = { N: 65_536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 } as const;

function normalizeLoginName(input: string): string | null {
  const value = input.normalize('NFKC').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value) ? value : null;
}

function normalizeDisplayName(input: string): string | null {
  const value = input.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const length = [...value].length;
  return length >= 1 && length <= 24 ? value : null;
}

function validPassword(input: string): boolean {
  const length = [...input].length;
  return length >= 10 && length <= 72 && Buffer.byteLength(input, 'utf8') <= 128;
}

function validRecoveryKey(input: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(input);
}

function deriveVerifier(secret: string, salt: Uint8Array, pepper: Uint8Array): Promise<Buffer> {
  const prepared = createHmac('sha256', pepper).update(secret, 'utf8').digest();
  return new Promise((resolve, reject) => {
    nodeScrypt(prepared, salt, HASH_BYTES, SCRYPT_OPTIONS, (error, derived) => {
      prepared.fill(0);
      if (error) reject(error);
      else resolve(derived as Buffer);
    });
  });
}

function safelyMatches(left: Buffer, right: Buffer): boolean {
  return left.length === right.length && timingSafeEqual(left, right);
}

export function createWebCredentialAuthAdapter(
  dependencies: WebCredentialAuthDependencies,
): WebCredentialAuthAdapter {
  if (dependencies.credentialPepper.byteLength < 32) {
    throw new Error('Web credential pepper must contain at least 256 bits');
  }
  const randomBytes = dependencies.randomBytes ?? secureRandomBytes;
  const dummySalt = Buffer.from(randomBytes(SALT_BYTES));
  const dummyHash = Buffer.from(randomBytes(HASH_BYTES));

  const issueRecoveryKey = () => Buffer.from(randomBytes(RECOVERY_BYTES)).toString('base64url');
  const newVerifier = async (secret: string) => {
    const salt = Buffer.from(randomBytes(SALT_BYTES));
    const hash = await deriveVerifier(secret, salt, dependencies.credentialPepper);
    return { hash: hash.toString('base64'), salt: salt.toString('base64') };
  };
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

  const resolveStoredSession = async (rawSessionToken: string | undefined) => {
    if (!dependencies.tokenCodec.isWellFormed(rawSessionToken)) return null;
    return dependencies.unitOfWork.run(async (repositories) => {
      const candidates = await Promise.all(
        dependencies.tokenCodec
          .candidateDigests(rawSessionToken)
          .map(({ tokenHash }) => repositories.authSessionCredentials.findByTokenHash(tokenHash)),
      );
      const session = candidates
        .filter((candidate): candidate is AuthSessionCredential => candidate !== undefined)
        .find((candidate) => {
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
        identity.provider !== 'web_credentials' ||
        identity.disabledAt !== null ||
        identity.userId !== user.id
      ) {
        return null;
      }
      const principal = {
        userId: user.id,
        authIdentityId: identity.id,
        provider: 'web_credentials' as const,
      };
      return { principal, authorityTokenHash: session.tokenHash };
    });
  };

  return {
    async register(input) {
      const loginNameNormalized = normalizeLoginName(input.loginName);
      const displayName = normalizeDisplayName(input.displayName);
      if (!loginNameNormalized || !displayName || !validPassword(input.password)) {
        throw new WebCredentialAuthError('INVALID_REGISTRATION');
      }
      const createdAt = dependencies.now();
      const password = await newVerifier(input.password);
      const recoveryKey = issueRecoveryKey();
      const recovery = await newVerifier(recoveryKey);
      const material = sessionMaterial(createdAt);
      try {
        const principal = await dependencies.unitOfWork.run(async (repositories) => {
          if (await repositories.webCredentials.findByLoginName(loginNameNormalized)) {
            throw new WebCredentialAuthError('USERNAME_UNAVAILABLE');
          }
          const user = await repositories.users.create({
            id: dependencies.nextId('user'),
            status: 'active',
            createdAt,
          });
          const identity = await repositories.authIdentities.create({
            id: dependencies.nextId('authIdentity'),
            userId: user.id,
            provider: 'web_credentials',
            providerSubject: dependencies.nextId('providerSubject'),
            verifiedAt: createdAt,
            createdAt,
            disabledAt: null,
          });
          await repositories.webCredentials.create({
            id: dependencies.nextId('webCredential'),
            authIdentityId: identity.id,
            loginNameNormalized,
            displayName,
            passwordHash: password.hash,
            passwordSalt: password.salt,
            passwordHashAlgorithm: 'scrypt-v2-hmac-sha256',
            recoveryHash: recovery.hash,
            recoverySalt: recovery.salt,
            recoveryHashAlgorithm: 'scrypt-v2-hmac-sha256',
            createdAt,
            updatedAt: createdAt,
          });
          const next = {
            userId: user.id,
            authIdentityId: identity.id,
            provider: 'web_credentials' as const,
          };
          await persistSession(repositories, next, material);
          return next;
        });
        return { principal, rawSessionToken: material.rawSessionToken, recoveryKey };
      } catch (error) {
        if (
          error instanceof WebCredentialAuthError ||
          (error instanceof CloudIdentityContractError &&
            ['DUPLICATE_WEB_LOGIN', 'DUPLICATE_AUTH_SUBJECT'].includes(error.code))
        ) {
          throw new WebCredentialAuthError('USERNAME_UNAVAILABLE');
        }
        throw error;
      }
    },

    async login(input) {
      const loginNameNormalized = normalizeLoginName(input.loginName);
      const credential = loginNameNormalized
        ? await dependencies.unitOfWork.run((repositories) =>
            repositories.webCredentials.findByLoginName(loginNameNormalized),
          )
        : undefined;
      const salt = credential ? Buffer.from(credential.passwordSalt, 'base64') : dummySalt;
      const expected = credential ? Buffer.from(credential.passwordHash, 'base64') : dummyHash;
      const actual = await deriveVerifier(input.password, salt, dependencies.credentialPepper);
      if (!credential || !safelyMatches(expected, actual)) {
        throw new WebCredentialAuthError('INVALID_CREDENTIALS');
      }

      const createdAt = dependencies.now();
      const material = sessionMaterial(createdAt);
      const principal = await dependencies.unitOfWork.run(async (repositories) => {
        const [current, identity] = await Promise.all([
          repositories.webCredentials.findByAuthIdentityId(credential.authIdentityId),
          repositories.authIdentities.findById(credential.authIdentityId),
        ]);
        const user = identity ? await repositories.users.findById(identity.userId) : undefined;
        if (
          current?.id !== credential.id ||
          !identity ||
          identity.provider !== 'web_credentials' ||
          identity.disabledAt !== null ||
          user?.status !== 'active'
        ) {
          throw new WebCredentialAuthError('INVALID_CREDENTIALS');
        }
        const next = {
          userId: user.id,
          authIdentityId: identity.id,
          provider: 'web_credentials' as const,
        };
        await persistSession(repositories, next, material);
        return next;
      });
      return { principal, rawSessionToken: material.rawSessionToken };
    },

    async recover(input) {
      const loginNameNormalized = normalizeLoginName(input.loginName);
      if (!validPassword(input.newPassword)) {
        throw new WebCredentialAuthError('INVALID_RECOVERY');
      }
      const credential = loginNameNormalized
        ? await dependencies.unitOfWork.run((repositories) =>
            repositories.webCredentials.findByLoginName(loginNameNormalized),
          )
        : undefined;
      const salt = credential ? Buffer.from(credential.recoverySalt, 'base64') : dummySalt;
      const expected = credential ? Buffer.from(credential.recoveryHash, 'base64') : dummyHash;
      const actual = await deriveVerifier(input.recoveryKey, salt, dependencies.credentialPepper);
      if (!credential || !validRecoveryKey(input.recoveryKey) || !safelyMatches(expected, actual)) {
        throw new WebCredentialAuthError('INVALID_RECOVERY');
      }

      const updatedAt = dependencies.now();
      const password = await newVerifier(input.newPassword);
      const recoveryKey = issueRecoveryKey();
      const recovery = await newVerifier(recoveryKey);
      await dependencies.unitOfWork.run(async (repositories) => {
        const identity = await repositories.authIdentities.findById(credential.authIdentityId);
        const user = identity ? await repositories.users.findById(identity.userId) : undefined;
        if (
          !identity ||
          identity.provider !== 'web_credentials' ||
          identity.disabledAt !== null ||
          user?.status !== 'active'
        ) {
          throw new WebCredentialAuthError('INVALID_RECOVERY');
        }
        const rotated = await repositories.webCredentials.rotateSecrets({
          id: credential.id,
          expectedRecoveryHash: credential.recoveryHash,
          passwordHash: password.hash,
          passwordSalt: password.salt,
          recoveryHash: recovery.hash,
          recoverySalt: recovery.salt,
          updatedAt,
        });
        if (!rotated) throw new WebCredentialAuthError('INVALID_RECOVERY');
        await repositories.authSessionCredentials.revokeByUser(user.id, updatedAt);
      });
      return { recoveryKey };
    },

    async account(principal) {
      if (principal.provider !== 'web_credentials') return null;
      return dependencies.unitOfWork.run(async (repositories) => {
        const credential = await repositories.webCredentials.findByAuthIdentityId(
          principal.authIdentityId,
        );
        return credential
          ? {
              displayName: credential.displayName,
              loginName: credential.loginNameNormalized,
            }
          : null;
      });
    },

    resolve(rawSessionToken) {
      return resolveStoredSession(rawSessionToken).then((resolved) => resolved?.principal ?? null);
    },

    async revoke(rawSessionToken) {
      const resolved = await resolveStoredSession(rawSessionToken);
      if (!resolved) return;
      await dependencies.unitOfWork.run(async (repositories) => {
        const session = await repositories.authSessionCredentials.findByTokenHash(
          resolved.authorityTokenHash,
        );
        if (session?.revokedAt === null) {
          await repositories.authSessionCredentials.revoke(session.id, dependencies.now());
        }
      });
    },

    candidateAuthorityTokenHashes(rawSessionToken) {
      if (!dependencies.tokenCodec.isWellFormed(rawSessionToken)) return [];
      return dependencies.tokenCodec
        .candidateDigests(rawSessionToken)
        .map(({ tokenHash }) => tokenHash);
    },

    async resolveAccountAuthority(rawSessionToken) {
      const resolved = await resolveStoredSession(rawSessionToken);
      return resolved
        ? {
            userId: resolved.principal.userId,
            authIdentityId: resolved.principal.authIdentityId,
            provider: 'web_credentials',
            authorityTokenHash: resolved.authorityTokenHash,
          }
        : null;
    },
  };
}

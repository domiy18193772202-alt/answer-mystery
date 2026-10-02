import { createHash } from 'node:crypto';
import {
  AccountLifecyclePersistenceError,
  CloudIdentityContractError,
  type AccountDeletionReceipt,
  type AccountLifecyclePersistence,
  type AnonymousIdentity,
  type AnonymousIdentityId,
  type Answer,
  type AttemptPublicationBinding,
  type AuthIdentity,
  type AuthSessionCredential,
  type AuthProvider,
  type CloudIdentityRepositories,
  type CloudIdentityUnitOfWork,
  type GuestSessionCredential,
  type IdentityClaim,
  type LocalMockCredential,
  type ResultSnapshot,
  type TestAttempt,
  type TransferAttemptOwnershipInput,
  type User,
  type UserDataExportReader,
  type WebCredential,
} from '@answer-mystery/domain/cloud-identity';
import {
  anonymousIdentitySchema,
  answerSchema,
  authIdentitySchema,
  authSessionCredentialSchema,
  guestSessionCredentialSchema,
  identityClaimSchema,
  resultSnapshotV1Schema,
  testAttemptSchema,
  userSchema,
} from '@answer-mystery/schemas';

export interface InMemoryCloudIdentityRepositories extends CloudIdentityRepositories {
  readonly accountLifecycle: AccountLifecyclePersistence;
  readonly dataExport: UserDataExportReader;
  readonly unitOfWork: CloudIdentityUnitOfWork;
  reset(): void;
}

export type InMemoryCloudIdentityMutation =
  | 'anonymousIdentities.create'
  | 'anonymousIdentities.setStatus'
  | 'users.create'
  | 'authIdentities.create'
  | 'localMockCredentials.create'
  | 'webCredentials.create'
  | 'webCredentials.rotateSecrets'
  | 'authSessionCredentials.create'
  | 'authSessionCredentials.revoke'
  | 'authSessionCredentials.revokeByUser'
  | 'guestSessionCredentials.deleteRevoked'
  | 'testAttempts.deleteAnonymousInProgress'
  | 'guestSessionCredentials.create'
  | 'guestSessionCredentials.markUsed'
  | 'guestSessionCredentials.revoke'
  | 'guestSessionCredentials.revokeByAnonymousIdentity'
  | 'testAttempts.create'
  | 'testAttempts.updateInProgress'
  | 'testAttempts.complete'
  | 'testAttempts.transferAnonymousOwnership'
  | 'attemptPublicationBindings.create'
  | 'answers.create'
  | 'answers.replaceInProgress'
  | 'resultSnapshots.append'
  | 'identityClaims.createCanonical'
  | 'accountLifecycle.deleteAccount';

export interface InMemoryCloudIdentityOptions {
  readonly beforeMutation?: (operation: InMemoryCloudIdentityMutation) => void;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function duplicateEntity(entityName: string, id: string): never {
  throw new CloudIdentityContractError(
    'DUPLICATE_ENTITY_ID',
    `${entityName} with id ${id} already exists`,
  );
}

function missingReference(entityName: string, id: string): never {
  throw new CloudIdentityContractError(
    'REFERENCE_NOT_FOUND',
    `${entityName} reference ${id} was not found`,
  );
}

function providerSubjectKey(provider: AuthProvider, providerSubject: string): string {
  return `${provider}\u0000${providerSubject}`;
}

function answerQuestionKey(attemptId: string, questionId: string): string {
  return `${attemptId}\u0000${questionId}`;
}

function claimRequestKey(targetUserId: string, idempotencyKey: string): string {
  return `${targetUserId}\u0000${idempotencyKey}`;
}

function deletionAuthorityKey(authorityTokenHash: string, idempotencyKey: string): string {
  return `${authorityTokenHash}\u0000${idempotencyKey}`;
}

interface StoredAccountDeletion {
  readonly userId: string;
  readonly authIdentityId: string;
  readonly authorityTokenHash: string;
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
  readonly receipt: AccountDeletionReceipt;
}

function deletionIdentifier(prefix: string, value: string): string {
  return `${prefix}-${createHash('sha256').update(value).digest('hex')}`;
}

const ATTEMPT_UPDATE_IMMUTABLE_FIELDS = [
  'genderPreference',
  'id',
  'worldId',
  'testId',
  'testVersion',
  'modelVersion',
  'resultTemplateVersion',
  'anonymousIdentityId',
  'userId',
  'originAnonymousIdentityId',
  'ownershipClaimId',
  'status',
  'startedAt',
  'completedAt',
] as const satisfies readonly (keyof TestAttempt)[];

export function createInMemoryCloudIdentityRepositories(
  options: InMemoryCloudIdentityOptions = {},
): InMemoryCloudIdentityRepositories {
  const anonymousIdentities = new Map<string, AnonymousIdentity>();
  const users = new Map<string, User>();
  const authIdentities = new Map<string, AuthIdentity>();
  const authIdentityIdsBySubject = new Map<string, string>();
  const localMockCredentials = new Map<string, LocalMockCredential>();
  const localMockCredentialIdsByLogin = new Map<string, string>();
  const localMockCredentialIdsByAuthIdentity = new Map<string, string>();
  const webCredentials = new Map<string, WebCredential>();
  const webCredentialIdsByLogin = new Map<string, string>();
  const webCredentialIdsByAuthIdentity = new Map<string, string>();
  const guestSessionCredentials = new Map<string, GuestSessionCredential>();
  const guestSessionIdsByTokenHash = new Map<string, string>();
  const authSessionCredentials = new Map<string, AuthSessionCredential>();
  const authSessionIdsByTokenHash = new Map<string, string>();
  const testAttempts = new Map<string, TestAttempt>();
  const attemptPublicationBindings = new Map<string, AttemptPublicationBinding>();
  const answers = new Map<string, Answer>();
  const answerIdsByQuestion = new Map<string, string>();
  const resultSnapshots = new Map<string, ResultSnapshot>();
  const identityClaims = new Map<string, IdentityClaim>();
  const identityClaimIdsByAnonymousIdentity = new Map<string, string>();
  const identityClaimRequests = new Map<
    string,
    {
      readonly claimId: string;
      readonly anonymousIdentityId: string;
      readonly requestFingerprint: string;
    }
  >();
  const accountDeletionsByAuthority = new Map<string, StoredAccountDeletion>();
  const accountDeletionAuthorityByUserRequest = new Map<string, string>();
  let transactionTail = Promise.resolve();

  function beforeMutation(operation: InMemoryCloudIdentityMutation): void {
    options.beforeMutation?.(operation);
  }

  function snapshotMap<T>(source: Map<string, T>): Map<string, T> {
    return new Map([...source].map(([key, value]) => [key, clone(value)]));
  }

  function snapshotStringMap(source: Map<string, string>): Map<string, string> {
    return new Map(source);
  }

  function replaceMap<T>(target: Map<string, T>, source: Map<string, T>): void {
    target.clear();
    for (const [key, value] of source) target.set(key, clone(value));
  }

  function replaceStringMap(target: Map<string, string>, source: Map<string, string>): void {
    target.clear();
    for (const [key, value] of source) target.set(key, value);
  }

  function takeSnapshot() {
    return {
      anonymousIdentities: snapshotMap(anonymousIdentities),
      users: snapshotMap(users),
      authIdentities: snapshotMap(authIdentities),
      authIdentityIdsBySubject: snapshotStringMap(authIdentityIdsBySubject),
      localMockCredentials: snapshotMap(localMockCredentials),
      localMockCredentialIdsByLogin: snapshotStringMap(localMockCredentialIdsByLogin),
      localMockCredentialIdsByAuthIdentity: snapshotStringMap(localMockCredentialIdsByAuthIdentity),
      webCredentials: snapshotMap(webCredentials),
      webCredentialIdsByLogin: snapshotStringMap(webCredentialIdsByLogin),
      webCredentialIdsByAuthIdentity: snapshotStringMap(webCredentialIdsByAuthIdentity),
      guestSessionCredentials: snapshotMap(guestSessionCredentials),
      guestSessionIdsByTokenHash: snapshotStringMap(guestSessionIdsByTokenHash),
      authSessionCredentials: snapshotMap(authSessionCredentials),
      authSessionIdsByTokenHash: snapshotStringMap(authSessionIdsByTokenHash),
      testAttempts: snapshotMap(testAttempts),
      attemptPublicationBindings: snapshotMap(attemptPublicationBindings),
      answers: snapshotMap(answers),
      answerIdsByQuestion: snapshotStringMap(answerIdsByQuestion),
      resultSnapshots: snapshotMap(resultSnapshots),
      identityClaims: snapshotMap(identityClaims),
      identityClaimIdsByAnonymousIdentity: snapshotStringMap(identityClaimIdsByAnonymousIdentity),
      identityClaimRequests: snapshotMap(identityClaimRequests),
      accountDeletionsByAuthority: snapshotMap(accountDeletionsByAuthority),
      accountDeletionAuthorityByUserRequest: snapshotStringMap(
        accountDeletionAuthorityByUserRequest,
      ),
    };
  }

  function restoreSnapshot(snapshot: ReturnType<typeof takeSnapshot>): void {
    replaceMap(anonymousIdentities, snapshot.anonymousIdentities);
    replaceMap(users, snapshot.users);
    replaceMap(authIdentities, snapshot.authIdentities);
    replaceStringMap(authIdentityIdsBySubject, snapshot.authIdentityIdsBySubject);
    replaceMap(localMockCredentials, snapshot.localMockCredentials);
    replaceStringMap(localMockCredentialIdsByLogin, snapshot.localMockCredentialIdsByLogin);
    replaceStringMap(
      localMockCredentialIdsByAuthIdentity,
      snapshot.localMockCredentialIdsByAuthIdentity,
    );
    replaceMap(webCredentials, snapshot.webCredentials);
    replaceStringMap(webCredentialIdsByLogin, snapshot.webCredentialIdsByLogin);
    replaceStringMap(webCredentialIdsByAuthIdentity, snapshot.webCredentialIdsByAuthIdentity);
    replaceMap(guestSessionCredentials, snapshot.guestSessionCredentials);
    replaceStringMap(guestSessionIdsByTokenHash, snapshot.guestSessionIdsByTokenHash);
    replaceMap(authSessionCredentials, snapshot.authSessionCredentials);
    replaceStringMap(authSessionIdsByTokenHash, snapshot.authSessionIdsByTokenHash);
    replaceMap(testAttempts, snapshot.testAttempts);
    replaceMap(attemptPublicationBindings, snapshot.attemptPublicationBindings);
    replaceMap(answers, snapshot.answers);
    replaceStringMap(answerIdsByQuestion, snapshot.answerIdsByQuestion);
    replaceMap(resultSnapshots, snapshot.resultSnapshots);
    replaceMap(identityClaims, snapshot.identityClaims);
    replaceStringMap(
      identityClaimIdsByAnonymousIdentity,
      snapshot.identityClaimIdsByAnonymousIdentity,
    );
    replaceMap(identityClaimRequests, snapshot.identityClaimRequests);
    replaceMap(accountDeletionsByAuthority, snapshot.accountDeletionsByAuthority);
    replaceStringMap(
      accountDeletionAuthorityByUserRequest,
      snapshot.accountDeletionAuthorityByUserRequest,
    );
  }

  function requireAnonymousIdentity(id: string): AnonymousIdentity {
    const identity = anonymousIdentities.get(id);
    if (!identity) missingReference('AnonymousIdentity', id);
    return identity;
  }

  function requireUser(id: string): User {
    const user = users.get(id);
    if (!user) missingReference('User', id);
    return user;
  }

  function requireAttempt(id: string): TestAttempt {
    const attempt = testAttempts.get(id);
    if (!attempt) missingReference('TestAttempt', id);
    return attempt;
  }

  function requireClaim(id: string): IdentityClaim {
    const claim = identityClaims.get(id);
    if (!claim) missingReference('IdentityClaim', id);
    return claim;
  }

  function assertAttemptReferences(attempt: TestAttempt): void {
    if (attempt.anonymousIdentityId !== null) {
      requireAnonymousIdentity(attempt.anonymousIdentityId);
      return;
    }

    requireUser(attempt.userId);
    if (attempt.ownershipClaimId === null) return;

    const claim = requireClaim(attempt.ownershipClaimId);
    if (
      claim.anonymousIdentityId !== attempt.originAnonymousIdentityId ||
      claim.targetUserId !== attempt.userId
    ) {
      throw new CloudIdentityContractError(
        'CLAIM_PROVENANCE_INVALID',
        'TestAttempt ownership claim does not match its anonymous origin and current user owner',
      );
    }
  }

  const repositories: InMemoryCloudIdentityRepositories = {
    anonymousIdentities: {
      async create(input) {
        const identity = anonymousIdentitySchema.parse(input);
        if (anonymousIdentities.has(identity.id)) duplicateEntity('AnonymousIdentity', identity.id);
        beforeMutation('anonymousIdentities.create');
        anonymousIdentities.set(identity.id, clone(identity));
        return clone(identity);
      },

      async findById(id) {
        const identity = anonymousIdentities.get(id);
        return identity ? clone(identity) : undefined;
      },

      async findByIdForUpdate(id) {
        const identity = anonymousIdentities.get(id);
        return identity ? clone(identity) : undefined;
      },

      async findByStatus(status) {
        return [...anonymousIdentities.values()]
          .filter((identity) => identity.status === status)
          .map(clone);
      },

      async setStatus(id, status) {
        const current = requireAnonymousIdentity(id);
        const updated = anonymousIdentitySchema.parse({ ...current, status });
        beforeMutation('anonymousIdentities.setStatus');
        anonymousIdentities.set(id, clone(updated));
        return clone(updated);
      },
    },

    users: {
      async create(input) {
        const user = userSchema.parse(input);
        if (users.has(user.id)) duplicateEntity('User', user.id);
        beforeMutation('users.create');
        users.set(user.id, clone(user));
        return clone(user);
      },

      async findById(id) {
        const user = users.get(id);
        return user ? clone(user) : undefined;
      },

      async findByIdForUpdate(id) {
        const user = users.get(id);
        return user ? clone(user) : undefined;
      },
    },

    authIdentities: {
      async create(input) {
        const identity = authIdentitySchema.parse(input);
        if (authIdentities.has(identity.id)) duplicateEntity('AuthIdentity', identity.id);
        requireUser(identity.userId);

        const subjectKey = providerSubjectKey(identity.provider, identity.providerSubject);
        if (authIdentityIdsBySubject.has(subjectKey)) {
          throw new CloudIdentityContractError(
            'DUPLICATE_AUTH_SUBJECT',
            'An AuthIdentity already exists for this provider subject',
          );
        }

        beforeMutation('authIdentities.create');
        authIdentities.set(identity.id, clone(identity));
        authIdentityIdsBySubject.set(subjectKey, identity.id);
        return clone(identity);
      },

      async findById(id) {
        const identity = authIdentities.get(id);
        return identity ? clone(identity) : undefined;
      },

      async findByProviderSubject(provider, providerSubject) {
        const identityId = authIdentityIdsBySubject.get(
          providerSubjectKey(provider, providerSubject),
        );
        if (!identityId) return undefined;
        return clone(authIdentities.get(identityId)!);
      },
    },

    localMockCredentials: {
      async create(input) {
        const identity = authIdentities.get(input.authIdentityId);
        if (!identity || identity.provider !== 'mock') {
          missingReference('Mock AuthIdentity', input.authIdentityId);
        }
        if (
          localMockCredentials.has(input.id) ||
          localMockCredentialIdsByLogin.has(input.loginNameNormalized) ||
          localMockCredentialIdsByAuthIdentity.has(input.authIdentityId)
        ) {
          throw new CloudIdentityContractError(
            'DUPLICATE_LOCAL_LOGIN',
            'The local mock login is unavailable',
          );
        }
        if (
          !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(input.loginNameNormalized) ||
          input.displayName.trim().length === 0 ||
          input.displayName.length > 40 ||
          input.passwordHashAlgorithm !== 'scrypt-v1'
        ) {
          throw new CloudIdentityContractError(
            'IMMUTABLE_ATTEMPT_FIELD',
            'The local mock credential is invalid',
          );
        }
        const credential = clone(input);
        beforeMutation('localMockCredentials.create');
        localMockCredentials.set(credential.id, credential);
        localMockCredentialIdsByLogin.set(credential.loginNameNormalized, credential.id);
        localMockCredentialIdsByAuthIdentity.set(credential.authIdentityId, credential.id);
        return clone(credential);
      },

      async findByLoginName(loginNameNormalized) {
        const id = localMockCredentialIdsByLogin.get(loginNameNormalized);
        return id ? clone(localMockCredentials.get(id)!) : undefined;
      },

      async findByAuthIdentityId(authIdentityId) {
        const id = localMockCredentialIdsByAuthIdentity.get(authIdentityId);
        return id ? clone(localMockCredentials.get(id)!) : undefined;
      },
    },

    webCredentials: {
      async create(input) {
        const identity = authIdentities.get(input.authIdentityId);
        if (!identity || identity.provider !== 'web_credentials') {
          missingReference('Web credential AuthIdentity', input.authIdentityId);
        }
        if (
          webCredentials.has(input.id) ||
          webCredentialIdsByLogin.has(input.loginNameNormalized) ||
          webCredentialIdsByAuthIdentity.has(input.authIdentityId)
        ) {
          throw new CloudIdentityContractError(
            'DUPLICATE_WEB_LOGIN',
            'The Web credential login is unavailable',
          );
        }
        if (
          !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(input.loginNameNormalized) ||
          input.displayName.trim().length === 0 ||
          input.displayName.length > 40 ||
          input.passwordHashAlgorithm !== 'scrypt-v2-hmac-sha256' ||
          input.recoveryHashAlgorithm !== 'scrypt-v2-hmac-sha256'
        ) {
          throw new CloudIdentityContractError(
            'IMMUTABLE_ATTEMPT_FIELD',
            'The Web credential is invalid',
          );
        }
        const credential = clone(input);
        beforeMutation('webCredentials.create');
        webCredentials.set(credential.id, credential);
        webCredentialIdsByLogin.set(credential.loginNameNormalized, credential.id);
        webCredentialIdsByAuthIdentity.set(credential.authIdentityId, credential.id);
        return clone(credential);
      },

      async findByLoginName(loginNameNormalized) {
        const id = webCredentialIdsByLogin.get(loginNameNormalized);
        return id ? clone(webCredentials.get(id)!) : undefined;
      },

      async findByAuthIdentityId(authIdentityId) {
        const id = webCredentialIdsByAuthIdentity.get(authIdentityId);
        return id ? clone(webCredentials.get(id)!) : undefined;
      },

      async rotateSecrets(input) {
        const current = webCredentials.get(input.id);
        if (!current || current.recoveryHash !== input.expectedRecoveryHash) return undefined;
        const updated: WebCredential = {
          ...current,
          passwordHash: input.passwordHash,
          passwordSalt: input.passwordSalt,
          recoveryHash: input.recoveryHash,
          recoverySalt: input.recoverySalt,
          updatedAt: input.updatedAt,
        };
        beforeMutation('webCredentials.rotateSecrets');
        webCredentials.set(updated.id, clone(updated));
        return clone(updated);
      },
    },

    guestSessionCredentials: {
      async create(input) {
        const credential = guestSessionCredentialSchema.parse(input);
        if (guestSessionCredentials.has(credential.id)) {
          duplicateEntity('GuestSessionCredential', credential.id);
        }
        requireAnonymousIdentity(credential.anonymousIdentityId);
        if (guestSessionIdsByTokenHash.has(credential.tokenHash)) {
          throw new CloudIdentityContractError(
            'DUPLICATE_TOKEN_HASH',
            'A GuestSessionCredential already exists for this token hash',
          );
        }

        beforeMutation('guestSessionCredentials.create');
        guestSessionCredentials.set(credential.id, clone(credential));
        guestSessionIdsByTokenHash.set(credential.tokenHash, credential.id);
        return clone(credential);
      },

      async findById(id) {
        const credential = guestSessionCredentials.get(id);
        return credential ? clone(credential) : undefined;
      },

      async findByIdForUpdate(id) {
        const credential = guestSessionCredentials.get(id);
        return credential ? clone(credential) : undefined;
      },

      async findByTokenHash(tokenHash) {
        const credentialId = guestSessionIdsByTokenHash.get(tokenHash);
        if (!credentialId) return undefined;
        return clone(guestSessionCredentials.get(credentialId)!);
      },

      async findByAnonymousIdentity(anonymousIdentityId) {
        return [...guestSessionCredentials.values()]
          .filter((credential) => credential.anonymousIdentityId === anonymousIdentityId)
          .map(clone);
      },

      async findExpiredBefore(before) {
        return [...guestSessionCredentials.values()]
          .filter((credential) => credential.expiresAt <= before)
          .map(clone);
      },

      async findRevokedBefore(before) {
        return [...guestSessionCredentials.values()]
          .filter((credential) => credential.revokedAt !== null && credential.revokedAt <= before)
          .map(clone);
      },

      async markUsed(id, lastUsedAt) {
        const current = guestSessionCredentials.get(id);
        if (!current) missingReference('GuestSessionCredential', id);
        const updated = guestSessionCredentialSchema.parse({ ...current, lastUsedAt });
        beforeMutation('guestSessionCredentials.markUsed');
        guestSessionCredentials.set(id, clone(updated));
        return clone(updated);
      },

      async revoke(id, revokedAt) {
        const current = guestSessionCredentials.get(id);
        if (!current) missingReference('GuestSessionCredential', id);
        if (current.revokedAt) return clone(current);
        const updated = guestSessionCredentialSchema.parse({ ...current, revokedAt });
        beforeMutation('guestSessionCredentials.revoke');
        guestSessionCredentials.set(id, clone(updated));
        return clone(updated);
      },

      async revokeByAnonymousIdentity(anonymousIdentityId, revokedAt) {
        requireAnonymousIdentity(anonymousIdentityId);
        const revoked: GuestSessionCredential[] = [];

        for (const [credentialId, credential] of guestSessionCredentials) {
          if (credential.anonymousIdentityId !== anonymousIdentityId || credential.revokedAt) {
            continue;
          }
          const updated = guestSessionCredentialSchema.parse({ ...credential, revokedAt });
          beforeMutation('guestSessionCredentials.revokeByAnonymousIdentity');
          guestSessionCredentials.set(credentialId, clone(updated));
          revoked.push(clone(updated));
        }

        return revoked;
      },

      async deleteRevoked(id) {
        const credential = guestSessionCredentials.get(id);
        if (!credential) missingReference('GuestSessionCredential', id);
        if (credential.revokedAt === null) {
          throw new CloudIdentityContractError(
            'IMMUTABLE_ATTEMPT_FIELD',
            'An active GuestSessionCredential cannot be deleted by retention',
          );
        }
        beforeMutation('guestSessionCredentials.deleteRevoked');
        guestSessionCredentials.delete(id);
        guestSessionIdsByTokenHash.delete(credential.tokenHash);
        return clone(credential);
      },
    },

    authSessionCredentials: {
      async create(input) {
        const credential = authSessionCredentialSchema.parse(input);
        if (authSessionCredentials.has(credential.id)) {
          duplicateEntity('AuthSessionCredential', credential.id);
        }
        const user = requireUser(credential.userId);
        const authIdentity = authIdentities.get(credential.authIdentityId);
        if (!authIdentity || authIdentity.userId !== user.id) {
          missingReference('AuthIdentity', credential.authIdentityId);
        }
        if (authSessionIdsByTokenHash.has(credential.tokenHash)) {
          throw new CloudIdentityContractError(
            'DUPLICATE_AUTH_SESSION_TOKEN_HASH',
            'An AuthSessionCredential already exists for this token hash',
          );
        }

        beforeMutation('authSessionCredentials.create');
        authSessionCredentials.set(credential.id, clone(credential));
        authSessionIdsByTokenHash.set(credential.tokenHash, credential.id);
        return clone(credential);
      },

      async findById(id) {
        const credential = authSessionCredentials.get(id);
        return credential ? clone(credential) : undefined;
      },

      async findByTokenHash(tokenHash) {
        const credentialId = authSessionIdsByTokenHash.get(tokenHash);
        if (!credentialId) return undefined;
        return clone(authSessionCredentials.get(credentialId)!);
      },

      async revoke(id, revokedAt) {
        const current = authSessionCredentials.get(id);
        if (!current) missingReference('AuthSessionCredential', id);
        if (current.revokedAt) return clone(current);
        const updated = authSessionCredentialSchema.parse({ ...current, revokedAt });
        beforeMutation('authSessionCredentials.revoke');
        authSessionCredentials.set(id, clone(updated));
        return clone(updated);
      },

      async revokeByUser(userId, revokedAt) {
        const revoked: AuthSessionCredential[] = [];
        for (const [id, credential] of authSessionCredentials) {
          if (credential.userId !== userId || credential.revokedAt !== null) continue;
          const updated = authSessionCredentialSchema.parse({ ...credential, revokedAt });
          beforeMutation('authSessionCredentials.revokeByUser');
          authSessionCredentials.set(id, clone(updated));
          revoked.push(clone(updated));
        }
        return revoked;
      },
    },

    testAttempts: {
      async create(input) {
        const attempt = testAttemptSchema.parse(input);
        if (testAttempts.has(attempt.id)) duplicateEntity('TestAttempt', attempt.id);
        assertAttemptReferences(attempt);
        beforeMutation('testAttempts.create');
        testAttempts.set(attempt.id, clone(attempt));
        return clone(attempt);
      },

      async findById(id) {
        const attempt = testAttempts.get(id);
        return attempt ? clone(attempt) : undefined;
      },

      async findByIdForUpdate(id) {
        const attempt = testAttempts.get(id);
        return attempt ? clone(attempt) : undefined;
      },

      async updateInProgress(input) {
        const current = requireAttempt(input.id);
        if (current.status !== 'in_progress') {
          throw new CloudIdentityContractError(
            'ATTEMPT_NOT_IN_PROGRESS',
            'Only an in-progress TestAttempt can be updated',
          );
        }

        const updated = testAttemptSchema.parse(input);
        const changedField = ATTEMPT_UPDATE_IMMUTABLE_FIELDS.find(
          (field) => updated[field] !== current[field],
        );
        if (changedField) {
          throw new CloudIdentityContractError(
            'IMMUTABLE_ATTEMPT_FIELD',
            `TestAttempt field ${changedField} cannot be changed by updateInProgress`,
          );
        }

        beforeMutation('testAttempts.updateInProgress');
        testAttempts.set(updated.id, clone(updated));
        return clone(updated);
      },

      async complete(id, completedAt) {
        const current = requireAttempt(id);
        if (current.status !== 'in_progress') {
          throw new CloudIdentityContractError(
            'ATTEMPT_NOT_IN_PROGRESS',
            'Only an in-progress TestAttempt can be completed',
          );
        }

        const completed = testAttemptSchema.parse({
          ...current,
          status: 'completed',
          completedAt,
        });
        beforeMutation('testAttempts.complete');
        testAttempts.set(id, clone(completed));
        return clone(completed);
      },

      async findByAnonymousOwner(anonymousIdentityId) {
        return [...testAttempts.values()]
          .filter((attempt) => attempt.anonymousIdentityId === anonymousIdentityId)
          .map(clone);
      },

      async findByAnonymousOwnerForUpdate(anonymousIdentityId) {
        return [...testAttempts.values()]
          .filter((attempt) => attempt.anonymousIdentityId === anonymousIdentityId)
          .sort((left, right) => left.id.localeCompare(right.id))
          .map(clone);
      },

      async findByUserOwner(userId) {
        return [...testAttempts.values()].filter((attempt) => attempt.userId === userId).map(clone);
      },

      async findStaleAnonymousInProgress(before) {
        return [...testAttempts.values()]
          .filter(
            (attempt) =>
              attempt.status === 'in_progress' &&
              attempt.anonymousIdentityId !== null &&
              attempt.startedAt <= before,
          )
          .map(clone);
      },

      async findCompletedAnonymousBefore(before) {
        return [...testAttempts.values()]
          .filter(
            (attempt) =>
              attempt.status === 'completed' &&
              attempt.anonymousIdentityId !== null &&
              attempt.completedAt !== null &&
              attempt.completedAt <= before,
          )
          .map(clone);
      },

      async deleteAnonymousInProgress(id) {
        const attempt = requireAttempt(id);
        if (attempt.status !== 'in_progress' || attempt.anonymousIdentityId === null) {
          throw new CloudIdentityContractError(
            'ATTEMPT_NOT_IN_PROGRESS',
            'Retention can delete only an anonymous in-progress TestAttempt',
          );
        }
        beforeMutation('testAttempts.deleteAnonymousInProgress');
        for (const [answerId, answer] of answers) {
          if (answer.attemptId !== id) continue;
          answers.delete(answerId);
          answerIdsByQuestion.delete(answerQuestionKey(id, answer.questionId));
        }
        attemptPublicationBindings.delete(id);
        testAttempts.delete(id);
        return clone(attempt);
      },

      async transferAnonymousOwnership(input: TransferAttemptOwnershipInput) {
        const current = requireAttempt(input.attemptId);
        requireAnonymousIdentity(input.expectedAnonymousIdentityId);
        requireUser(input.targetUserId);
        const claim = requireClaim(input.ownershipClaimId);

        if (
          current.anonymousIdentityId !== input.expectedAnonymousIdentityId ||
          current.originAnonymousIdentityId !== input.expectedAnonymousIdentityId ||
          claim.anonymousIdentityId !== input.expectedAnonymousIdentityId ||
          claim.targetUserId !== input.targetUserId
        ) {
          throw new CloudIdentityContractError(
            'CLAIM_CONFLICT',
            'TestAttempt cannot be transferred with the supplied ownership claim',
          );
        }

        const transferred = testAttemptSchema.parse({
          ...current,
          anonymousIdentityId: null,
          userId: input.targetUserId,
          ownershipClaimId: input.ownershipClaimId,
        });
        beforeMutation('testAttempts.transferAnonymousOwnership');
        testAttempts.set(transferred.id, clone(transferred));
        return clone(transferred);
      },
    },

    attemptPublicationBindings: {
      async create(input) {
        const attempt = requireAttempt(input.attemptId);
        if (attemptPublicationBindings.has(input.attemptId)) {
          duplicateEntity('AttemptPublicationBinding', input.attemptId);
        }
        if (
          !input.publicationId ||
          !input.testVersionId ||
          !input.modelVersionId ||
          !input.resultTemplateVersionId ||
          !Number.isFinite(Date.parse(input.createdAt))
        ) {
          throw new CloudIdentityContractError(
            'REFERENCE_NOT_FOUND',
            'AttemptPublicationBinding contains an invalid publication reference',
          );
        }
        if (
          attempt.testVersion !== input.testVersionId ||
          attempt.modelVersion !== input.modelVersionId ||
          attempt.resultTemplateVersion !== input.resultTemplateVersionId
        ) {
          throw new CloudIdentityContractError(
            'IMMUTABLE_ATTEMPT_FIELD',
            'Attempt publication binding must match the pinned Attempt tuple',
          );
        }
        const binding = clone(input);
        beforeMutation('attemptPublicationBindings.create');
        attemptPublicationBindings.set(binding.attemptId, binding);
        return clone(binding);
      },

      async findByAttemptId(attemptId) {
        const binding = attemptPublicationBindings.get(attemptId);
        return binding ? clone(binding) : undefined;
      },
    },

    answers: {
      async create(input) {
        const answer = answerSchema.parse(input);
        if (answers.has(answer.id)) duplicateEntity('Answer', answer.id);

        const attempt = requireAttempt(answer.attemptId);
        if (attempt.status !== 'in_progress') {
          throw new CloudIdentityContractError(
            'ATTEMPT_NOT_IN_PROGRESS',
            'Answers can only be created for an in-progress TestAttempt',
          );
        }

        const questionKey = answerQuestionKey(answer.attemptId, answer.questionId);
        if (answerIdsByQuestion.has(questionKey)) {
          throw new CloudIdentityContractError(
            'DUPLICATE_ANSWER',
            'A TestAttempt can have only one Answer for each question',
          );
        }

        beforeMutation('answers.create');
        answers.set(answer.id, clone(answer));
        answerIdsByQuestion.set(questionKey, answer.id);
        return clone(answer);
      },

      async replaceInProgress(attemptId, questionId, optionId, answeredAt, extension) {
        const attempt = requireAttempt(attemptId);
        if (attempt.status !== 'in_progress') {
          throw new CloudIdentityContractError(
            'ATTEMPT_NOT_IN_PROGRESS',
            'Answers can only be replaced for an in-progress TestAttempt',
          );
        }

        const answerId = answerIdsByQuestion.get(answerQuestionKey(attemptId, questionId));
        if (!answerId) missingReference('Answer', `${attemptId}/${questionId}`);
        const current = answers.get(answerId)!;
        const updated = answerSchema.parse({ ...current, optionId, answeredAt, ...extension });
        beforeMutation('answers.replaceInProgress');
        answers.set(answerId, clone(updated));
        return clone(updated);
      },

      async findByAttemptId(attemptId) {
        return [...answers.values()].filter((answer) => answer.attemptId === attemptId).map(clone);
      },
    },

    resultSnapshots: {
      async append(input) {
        const snapshot = resultSnapshotV1Schema.parse(input);
        if (resultSnapshots.has(snapshot.id)) duplicateEntity('ResultSnapshot', snapshot.id);

        const attempt = requireAttempt(snapshot.attemptId);
        if (attempt.status !== 'completed') {
          throw new CloudIdentityContractError(
            'ATTEMPT_NOT_COMPLETED',
            'A ResultSnapshot can only be appended for a completed TestAttempt',
          );
        }
        if (
          snapshot.testVersion !== attempt.testVersion ||
          snapshot.modelVersion !== attempt.modelVersion ||
          snapshot.resultTemplateVersion !== attempt.resultTemplateVersion
        ) {
          throw new CloudIdentityContractError(
            'RESULT_VERSION_MISMATCH',
            'ResultSnapshot versions must match the versions pinned by its TestAttempt',
          );
        }

        if (snapshot.supersedesResultSnapshotId !== null) {
          const superseded = resultSnapshots.get(snapshot.supersedesResultSnapshotId);
          if (!superseded || superseded.attemptId !== snapshot.attemptId) {
            throw new CloudIdentityContractError(
              'RESULT_SUPERSEDES_INVALID',
              'A superseded ResultSnapshot must exist for the same TestAttempt',
            );
          }
        }

        beforeMutation('resultSnapshots.append');
        resultSnapshots.set(snapshot.id, clone(snapshot));
        return clone(snapshot);
      },

      async findByAttemptId(attemptId) {
        return [...resultSnapshots.values()]
          .filter((snapshot) => snapshot.attemptId === attemptId)
          .map(clone);
      },

      async findByAttemptIds(attemptIds) {
        const ids = new Set(attemptIds);
        return [...resultSnapshots.values()]
          .filter((snapshot) => ids.has(snapshot.attemptId))
          .map(clone);
      },
    },

    identityClaims: {
      async createCanonical(input) {
        const claim = identityClaimSchema.parse(input);
        requireAnonymousIdentity(claim.anonymousIdentityId);
        requireUser(claim.targetUserId);

        const requestKey = claimRequestKey(claim.targetUserId, claim.idempotencyKey);
        const priorRequest = identityClaimRequests.get(requestKey);
        if (priorRequest) {
          const canonical = identityClaims.get(priorRequest.claimId)!;
          if (
            priorRequest.anonymousIdentityId !== claim.anonymousIdentityId ||
            priorRequest.requestFingerprint !== claim.requestFingerprint
          ) {
            throw new CloudIdentityContractError(
              'IDEMPOTENCY_KEY_REUSED',
              'The idempotency key was already used for a different claim request',
            );
          }
          return { claim: clone(canonical), outcome: 'already_claimed' };
        }

        const anonymousClaimId = identityClaimIdsByAnonymousIdentity.get(claim.anonymousIdentityId);
        if (anonymousClaimId) {
          const canonical = identityClaims.get(anonymousClaimId)!;
          if (canonical.targetUserId !== claim.targetUserId) {
            throw new CloudIdentityContractError(
              'CLAIM_CONFLICT',
              'The anonymous identity cannot be claimed by this user',
            );
          }
          beforeMutation('identityClaims.createCanonical');
          identityClaimRequests.set(requestKey, {
            claimId: canonical.id,
            anonymousIdentityId: claim.anonymousIdentityId,
            requestFingerprint: claim.requestFingerprint,
          });
          return { claim: clone(canonical), outcome: 'already_claimed' };
        }

        if (identityClaims.has(claim.id)) duplicateEntity('IdentityClaim', claim.id);
        beforeMutation('identityClaims.createCanonical');
        identityClaims.set(claim.id, clone(claim));
        identityClaimIdsByAnonymousIdentity.set(claim.anonymousIdentityId, claim.id);
        identityClaimRequests.set(requestKey, {
          claimId: claim.id,
          anonymousIdentityId: claim.anonymousIdentityId,
          requestFingerprint: claim.requestFingerprint,
        });
        return { claim: clone(claim), outcome: 'claimed' };
      },

      async findByAnonymousIdentity(anonymousIdentityId: AnonymousIdentityId) {
        const claimId = identityClaimIdsByAnonymousIdentity.get(anonymousIdentityId);
        if (!claimId) return undefined;
        return clone(identityClaims.get(claimId)!);
      },

      async findByUserAndIdempotencyKey(targetUserId, idempotencyKey) {
        const request = identityClaimRequests.get(claimRequestKey(targetUserId, idempotencyKey));
        if (!request) return undefined;
        return clone(identityClaims.get(request.claimId)!);
      },
    },

    accountLifecycle: {
      async findCompletedDeletion({ authorityTokenHashes, idempotencyKey }) {
        for (const authorityTokenHash of authorityTokenHashes) {
          const stored = accountDeletionsByAuthority.get(
            deletionAuthorityKey(authorityTokenHash, idempotencyKey),
          );
          if (stored) return { ...clone(stored.receipt), outcome: 'already_deleted' };
        }
        return undefined;
      },

      async deleteAccount(command) {
        const authorityKey = deletionAuthorityKey(
          command.authorityTokenHash,
          command.idempotencyKey,
        );
        const completed = accountDeletionsByAuthority.get(authorityKey);
        if (completed) return { ...clone(completed.receipt), outcome: 'already_deleted' };

        return repositories.unitOfWork.run(async () => {
          const raced = accountDeletionsByAuthority.get(authorityKey);
          if (raced) return { ...clone(raced.receipt), outcome: 'already_deleted' };

          const userRequestKey = claimRequestKey(command.userId, command.idempotencyKey);
          const priorAuthorityKey = accountDeletionAuthorityByUserRequest.get(userRequestKey);
          if (priorAuthorityKey && priorAuthorityKey !== authorityKey) {
            throw new AccountLifecyclePersistenceError('IDEMPOTENCY_CONFLICT');
          }

          const sessionId = authSessionIdsByTokenHash.get(command.authorityTokenHash);
          const session = sessionId ? authSessionCredentials.get(sessionId) : undefined;
          const user = users.get(command.userId);
          const authorityIdentity = authIdentities.get(command.authIdentityId);
          if (
            !session ||
            !user ||
            !authorityIdentity ||
            session.userId !== command.userId ||
            session.authIdentityId !== command.authIdentityId ||
            session.revokedAt !== null ||
            session.expiresAt <= command.requestedAt ||
            user.status !== 'active' ||
            authorityIdentity.userId !== command.userId ||
            authorityIdentity.provider !== command.provider ||
            authorityIdentity.disabledAt !== null
          ) {
            throw new AccountLifecyclePersistenceError('AUTHORITY_INVALID');
          }

          beforeMutation('accountLifecycle.deleteAccount');
          users.set(user.id, userSchema.parse({ ...user, status: 'deletion_requested' }));
          users.set(user.id, userSchema.parse({ ...user, status: 'deletion_pending' }));

          const claimedAnonymousIds = new Set(
            [...identityClaims.values()]
              .filter((claim) => claim.targetUserId === user.id)
              .map((claim) => claim.anonymousIdentityId),
          );
          const attemptIds = new Set(
            [...testAttempts.values()]
              .filter((attempt) => attempt.userId === user.id)
              .map((attempt) => attempt.id),
          );
          const resultIds = [...resultSnapshots.values()]
            .filter((snapshot) => attemptIds.has(snapshot.attemptId))
            .map((snapshot) => snapshot.id);

          for (const [answerId, answer] of answers) {
            if (!attemptIds.has(answer.attemptId)) continue;
            answers.delete(answerId);
            answerIdsByQuestion.delete(answerQuestionKey(answer.attemptId, answer.questionId));
          }
          for (const attemptId of attemptIds) attemptPublicationBindings.delete(attemptId);
          for (const resultId of resultIds) resultSnapshots.delete(resultId);
          for (const attemptId of attemptIds) testAttempts.delete(attemptId);

          for (const [requestKey, request] of identityClaimRequests) {
            const claim = identityClaims.get(request.claimId);
            if (claim?.targetUserId === user.id) identityClaimRequests.delete(requestKey);
          }
          for (const [claimId, claim] of identityClaims) {
            if (claim.targetUserId !== user.id) continue;
            identityClaims.delete(claimId);
            identityClaimIdsByAnonymousIdentity.delete(claim.anonymousIdentityId);
          }

          for (const [credentialId, credential] of guestSessionCredentials) {
            if (!claimedAnonymousIds.has(credential.anonymousIdentityId)) continue;
            guestSessionCredentials.delete(credentialId);
            guestSessionIdsByTokenHash.delete(credential.tokenHash);
          }
          for (const anonymousIdentityId of claimedAnonymousIds) {
            const stillReferenced =
              [...testAttempts.values()].some(
                (attempt) =>
                  attempt.anonymousIdentityId === anonymousIdentityId ||
                  attempt.originAnonymousIdentityId === anonymousIdentityId,
              ) || identityClaimIdsByAnonymousIdentity.has(anonymousIdentityId);
            if (!stillReferenced) anonymousIdentities.delete(anonymousIdentityId);
          }

          let revokedSessionCount = 0;
          for (const [credentialId, credential] of authSessionCredentials) {
            if (credential.userId !== user.id) continue;
            if (credential.revokedAt === null) revokedSessionCount += 1;
            authSessionCredentials.delete(credentialId);
            authSessionIdsByTokenHash.delete(credential.tokenHash);
          }

          for (const [identityId, identity] of authIdentities) {
            if (identity.userId !== user.id) continue;
            const mockCredentialId = localMockCredentialIdsByAuthIdentity.get(identityId);
            if (mockCredentialId) {
              const mockCredential = localMockCredentials.get(mockCredentialId);
              if (mockCredential) {
                localMockCredentialIdsByLogin.delete(mockCredential.loginNameNormalized);
              }
              localMockCredentialIdsByAuthIdentity.delete(identityId);
              localMockCredentials.delete(mockCredentialId);
            }
            const webCredentialId = webCredentialIdsByAuthIdentity.get(identityId);
            if (webCredentialId) {
              const webCredential = webCredentials.get(webCredentialId);
              if (webCredential) {
                webCredentialIdsByLogin.delete(webCredential.loginNameNormalized);
              }
              webCredentialIdsByAuthIdentity.delete(identityId);
              webCredentials.delete(webCredentialId);
            }
            authIdentityIdsBySubject.delete(
              providerSubjectKey(identity.provider, identity.providerSubject),
            );
            const providerSubject = deletionIdentifier('deleted', identity.id);
            const detached = authIdentitySchema.parse({
              ...identity,
              providerSubject,
              disabledAt: command.requestedAt,
            });
            authIdentities.set(identityId, detached);
            authIdentityIdsBySubject.set(
              providerSubjectKey(detached.provider, detached.providerSubject),
              detached.id,
            );
          }

          users.set(user.id, userSchema.parse({ ...user, status: 'deleted' }));
          const receipt: AccountDeletionReceipt = {
            requestId: deletionIdentifier(
              'accountDeletion',
              `${user.id}\u0000${command.idempotencyKey}`,
            ),
            state: 'ACCOUNT_DELETED',
            outcome: 'deleted',
            completedAt: command.requestedAt,
            deletedAttemptCount: attemptIds.size,
            deletedResultSnapshotCount: resultIds.length,
            revokedSessionCount,
          };
          const stored: StoredAccountDeletion = {
            userId: command.userId,
            authIdentityId: command.authIdentityId,
            authorityTokenHash: command.authorityTokenHash,
            idempotencyKey: command.idempotencyKey,
            requestFingerprint: command.requestFingerprint,
            receipt,
          };
          accountDeletionsByAuthority.set(authorityKey, stored);
          accountDeletionAuthorityByUserRequest.set(userRequestKey, authorityKey);
          return clone(receipt);
        });
      },
    },

    dataExport: {
      async readUserData(userId, { maximumRecordsPerCollection }) {
        const user = users.get(userId);
        if (user?.status !== 'active') return undefined;
        const limit = maximumRecordsPerCollection + 1;
        const ownedAttempts = [...testAttempts.values()]
          .filter((attempt) => attempt.userId === userId)
          .sort(
            (left, right) =>
              left.startedAt.localeCompare(right.startedAt) || left.id.localeCompare(right.id),
          )
          .slice(0, limit);
        const ownedAttemptIds = new Set(ownedAttempts.map((attempt) => attempt.id));
        return {
          account: { status: user.status, createdAt: user.createdAt },
          authIdentities: [...authIdentities.values()]
            .filter((identity) => identity.userId === userId)
            .sort(
              (left, right) =>
                left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
            )
            .slice(0, limit)
            .map(({ provider, verifiedAt, createdAt, disabledAt }) => ({
              provider,
              verifiedAt,
              createdAt,
              disabledAt,
            })),
          authSessions: [...authSessionCredentials.values()]
            .filter((session) => session.userId === userId)
            .sort(
              (left, right) =>
                left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
            )
            .slice(0, limit)
            .map(({ createdAt, expiresAt, revokedAt }) => ({ createdAt, expiresAt, revokedAt })),
          webCredentialProfiles: [...webCredentials.values()]
            .filter((credential) => {
              const identity = authIdentities.get(credential.authIdentityId);
              return identity?.userId === userId;
            })
            .sort(
              (left, right) =>
                left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
            )
            .slice(0, limit)
            .map(({ loginNameNormalized, displayName, createdAt, updatedAt }) => ({
              loginName: loginNameNormalized,
              displayName,
              createdAt,
              updatedAt,
            })),
          claims: [...identityClaims.values()]
            .filter((claim) => claim.targetUserId === userId)
            .sort(
              (left, right) =>
                left.completedAt.localeCompare(right.completedAt) ||
                left.id.localeCompare(right.id),
            )
            .slice(0, limit)
            .map(({ claimedAttemptCount, completedAt }) => ({ claimedAttemptCount, completedAt })),
          attempts: ownedAttempts.map((attempt) => ({
            id: attempt.id,
            worldId: attempt.worldId,
            testId: attempt.testId,
            testVersion: attempt.testVersion,
            modelVersion: attempt.modelVersion,
            resultTemplateVersion: attempt.resultTemplateVersion,
            ...(attempt.genderPreference ? { genderPreference: attempt.genderPreference } : {}),
            status: attempt.status,
            locale: attempt.locale,
            startedAt: attempt.startedAt,
            completedAt: attempt.completedAt,
          })),
          answers: [...answers.values()]
            .filter((answer) => ownedAttemptIds.has(answer.attemptId))
            .sort(
              (left, right) =>
                left.answeredAt.localeCompare(right.answeredAt) || left.id.localeCompare(right.id),
            )
            .slice(0, limit)
            .map((answer) => clone(answer)),
          resultSnapshots: [...resultSnapshots.values()]
            .filter((snapshot) => ownedAttemptIds.has(snapshot.attemptId))
            .sort(
              (left, right) =>
                left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
            )
            .slice(0, limit)
            .map((snapshot) => ({
              schemaVersion: snapshot.schemaVersion,
              id: snapshot.id,
              attemptId: snapshot.attemptId,
              testVersion: snapshot.testVersion,
              modelVersion: snapshot.modelVersion,
              resultTemplateVersion: snapshot.resultTemplateVersion,
              rawDimensionScores: clone(snapshot.rawDimensionScores),
              normalizedDimensionScores: clone(snapshot.normalizedDimensionScores),
              localDimensionScores: clone(snapshot.localDimensionScores),
              topMatches: clone(snapshot.topMatches),
              finalCharacterId: snapshot.finalCharacterId,
              matchScore: snapshot.matchScore,
              resultContentSnapshot: clone(snapshot.resultContentSnapshot),
              supersedesResultSnapshotId: snapshot.supersedesResultSnapshotId,
              createdAt: snapshot.createdAt,
            })),
          profileSnapshots: [],
          profileSources: [],
          shares: [],
          referrals: [],
          analyticsEvents: [],
          orders: [],
          paymentMetadata: [],
          rewardLedger: [],
          entitlements: [],
          accountLifecycle: [...accountDeletionsByAuthority.values()]
            .filter((deletion) => deletion.userId === userId)
            .sort((left, right) =>
              left.receipt.completedAt.localeCompare(right.receipt.completedAt),
            )
            .slice(0, limit)
            .map(({ receipt }) => ({
              status: 'completed',
              requestedAt: receipt.completedAt,
              completedAt: receipt.completedAt,
              deletedAttemptCount: receipt.deletedAttemptCount,
              deletedResultSnapshotCount: receipt.deletedResultSnapshotCount,
              revokedSessionCount: receipt.revokedSessionCount,
            })),
        };
      },
    },

    unitOfWork: {
      async run<T>(work: (transactionRepositories: CloudIdentityRepositories) => Promise<T>) {
        let release!: () => void;
        const previous = transactionTail;
        transactionTail = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;

        const snapshot = takeSnapshot();
        try {
          return await work(repositories);
        } catch (error) {
          restoreSnapshot(snapshot);
          throw error;
        } finally {
          release();
        }
      },
    },

    reset() {
      anonymousIdentities.clear();
      users.clear();
      authIdentities.clear();
      authIdentityIdsBySubject.clear();
      localMockCredentials.clear();
      localMockCredentialIdsByLogin.clear();
      localMockCredentialIdsByAuthIdentity.clear();
      webCredentials.clear();
      webCredentialIdsByLogin.clear();
      webCredentialIdsByAuthIdentity.clear();
      guestSessionCredentials.clear();
      guestSessionIdsByTokenHash.clear();
      authSessionCredentials.clear();
      authSessionIdsByTokenHash.clear();
      testAttempts.clear();
      attemptPublicationBindings.clear();
      answers.clear();
      answerIdsByQuestion.clear();
      resultSnapshots.clear();
      identityClaims.clear();
      identityClaimIdsByAnonymousIdentity.clear();
      identityClaimRequests.clear();
      accountDeletionsByAuthority.clear();
      accountDeletionAuthorityByUserRequest.clear();
    },
  };

  return repositories;
}

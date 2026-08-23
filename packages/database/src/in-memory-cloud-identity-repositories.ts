import {
  CloudIdentityContractError,
  type AnonymousIdentity,
  type AnonymousIdentityId,
  type Answer,
  type AuthIdentity,
  type AuthProvider,
  type CloudIdentityRepositories,
  type GuestSessionCredential,
  type IdentityClaim,
  type ResultSnapshot,
  type TestAttempt,
  type TransferAttemptOwnershipInput,
  type User,
} from '@answer-mystery/domain/cloud-identity';
import {
  anonymousIdentitySchema,
  answerSchema,
  authIdentitySchema,
  guestSessionCredentialSchema,
  identityClaimSchema,
  resultSnapshotV1Schema,
  testAttemptSchema,
  userSchema,
} from '@answer-mystery/schemas';

export interface InMemoryCloudIdentityRepositories extends CloudIdentityRepositories {
  reset(): void;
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

const ATTEMPT_UPDATE_IMMUTABLE_FIELDS = [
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

export function createInMemoryCloudIdentityRepositories(): InMemoryCloudIdentityRepositories {
  const anonymousIdentities = new Map<string, AnonymousIdentity>();
  const users = new Map<string, User>();
  const authIdentities = new Map<string, AuthIdentity>();
  const authIdentityIdsBySubject = new Map<string, string>();
  const guestSessionCredentials = new Map<string, GuestSessionCredential>();
  const guestSessionIdsByTokenHash = new Map<string, string>();
  const testAttempts = new Map<string, TestAttempt>();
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

  return {
    anonymousIdentities: {
      async create(input) {
        const identity = anonymousIdentitySchema.parse(input);
        if (anonymousIdentities.has(identity.id)) duplicateEntity('AnonymousIdentity', identity.id);
        anonymousIdentities.set(identity.id, clone(identity));
        return clone(identity);
      },

      async findById(id) {
        const identity = anonymousIdentities.get(id);
        return identity ? clone(identity) : undefined;
      },

      async setStatus(id, status) {
        const current = requireAnonymousIdentity(id);
        const updated = anonymousIdentitySchema.parse({ ...current, status });
        anonymousIdentities.set(id, clone(updated));
        return clone(updated);
      },
    },

    users: {
      async create(input) {
        const user = userSchema.parse(input);
        if (users.has(user.id)) duplicateEntity('User', user.id);
        users.set(user.id, clone(user));
        return clone(user);
      },

      async findById(id) {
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

        guestSessionCredentials.set(credential.id, clone(credential));
        guestSessionIdsByTokenHash.set(credential.tokenHash, credential.id);
        return clone(credential);
      },

      async findByTokenHash(tokenHash) {
        const credentialId = guestSessionIdsByTokenHash.get(tokenHash);
        if (!credentialId) return undefined;
        return clone(guestSessionCredentials.get(credentialId)!);
      },

      async revokeByAnonymousIdentity(anonymousIdentityId, revokedAt) {
        requireAnonymousIdentity(anonymousIdentityId);
        const revoked: GuestSessionCredential[] = [];

        for (const [credentialId, credential] of guestSessionCredentials) {
          if (credential.anonymousIdentityId !== anonymousIdentityId || credential.revokedAt) {
            continue;
          }
          const updated = guestSessionCredentialSchema.parse({ ...credential, revokedAt });
          guestSessionCredentials.set(credentialId, clone(updated));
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
        testAttempts.set(attempt.id, clone(attempt));
        return clone(attempt);
      },

      async findById(id) {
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
        testAttempts.set(id, clone(completed));
        return clone(completed);
      },

      async findByAnonymousOwner(anonymousIdentityId) {
        return [...testAttempts.values()]
          .filter((attempt) => attempt.anonymousIdentityId === anonymousIdentityId)
          .map(clone);
      },

      async findByUserOwner(userId) {
        return [...testAttempts.values()].filter((attempt) => attempt.userId === userId).map(clone);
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
        testAttempts.set(transferred.id, clone(transferred));
        return clone(transferred);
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

        answers.set(answer.id, clone(answer));
        answerIdsByQuestion.set(questionKey, answer.id);
        return clone(answer);
      },

      async replaceInProgress(attemptId, questionId, optionId, answeredAt) {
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
        const updated = answerSchema.parse({ ...current, optionId, answeredAt });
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

        resultSnapshots.set(snapshot.id, clone(snapshot));
        return clone(snapshot);
      },

      async findByAttemptId(attemptId) {
        return [...resultSnapshots.values()]
          .filter((snapshot) => snapshot.attemptId === attemptId)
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
          identityClaimRequests.set(requestKey, {
            claimId: canonical.id,
            anonymousIdentityId: claim.anonymousIdentityId,
            requestFingerprint: claim.requestFingerprint,
          });
          return { claim: clone(canonical), outcome: 'already_claimed' };
        }

        if (identityClaims.has(claim.id)) duplicateEntity('IdentityClaim', claim.id);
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

    reset() {
      anonymousIdentities.clear();
      users.clear();
      authIdentities.clear();
      authIdentityIdsBySubject.clear();
      guestSessionCredentials.clear();
      guestSessionIdsByTokenHash.clear();
      testAttempts.clear();
      answers.clear();
      answerIdsByQuestion.clear();
      resultSnapshots.clear();
      identityClaims.clear();
      identityClaimIdsByAnonymousIdentity.clear();
      identityClaimRequests.clear();
    },
  };
}

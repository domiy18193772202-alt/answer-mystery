import {
  CloudIdentityContractError,
  CloudIdentityRepositoryError,
  type CloudIdentityRepositories,
  type IdentityClaim,
  type TestAttempt,
} from '@answer-mystery/domain/cloud-identity';
import { and, asc, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { resultSnapshotV1Schema, SchemaValidationError } from '@answer-mystery/schemas';
import {
  anonymousIdentityFromRow,
  answerFromRow,
  authIdentityFromRow,
  authSessionCredentialFromRow,
  guestSessionCredentialFromRow,
  identityClaimFromRow,
  localMockCredentialFromRow,
  webCredentialFromRow,
  resultSnapshotFromRow,
  testAttemptFromRow,
  toDate,
  toNullableDate,
  userFromRow,
} from './mappers';
import { assignBusinessUserNumber } from './business-user-number';
import {
  anonymousIdentities,
  answers,
  attemptPublicationBindings,
  authIdentities,
  authSessionCredentials,
  gate3cSchema,
  guestSessionCredentials,
  identityClaimRequests,
  identityClaims,
  localMockCredentials,
  webCredentials,
  resultSnapshots,
  testAttempts,
  users,
} from './schema';

export type Gate3cPostgresDatabase = Pick<
  PostgresJsDatabase<typeof gate3cSchema>,
  'delete' | 'execute' | 'insert' | 'select' | 'update'
>;

function postgresMetadata(error: unknown): { code?: string; constraint?: string } {
  let current = error;
  for (let depth = 0; depth < 4; depth += 1) {
    if (typeof current !== 'object' || current === null) return {};
    const value = current as {
      code?: unknown;
      constraint_name?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    const code = typeof value.code === 'string' ? value.code : undefined;
    const constraint =
      typeof value.constraint_name === 'string'
        ? value.constraint_name
        : typeof value.constraint === 'string'
          ? value.constraint
          : undefined;
    if (code || constraint) return { code, constraint };
    current = value.cause;
  }
  return {};
}

export function throwPostgresPersistenceError(error: unknown): never {
  if (
    error instanceof CloudIdentityContractError ||
    error instanceof CloudIdentityRepositoryError
  ) {
    throw error;
  }

  const { code, constraint = '' } = postgresMetadata(error);
  if (!code) throw error;
  if (!/^[0-9A-Z]{5}$/.test(code) && !/^E[A-Z]+$/.test(code)) throw error;
  if (code === '40P01' || code === '40001') {
    throw new CloudIdentityRepositoryError(
      'TRANSACTION_RETRYABLE',
      'The persistence transaction can be retried safely',
    );
  }
  if (code === '23503') {
    throw new CloudIdentityContractError(
      'REFERENCE_NOT_FOUND',
      'A referenced persistence entity is unavailable',
    );
  }
  if (code === '23505') {
    if (constraint.includes('web_credentials')) {
      throw new CloudIdentityContractError(
        'DUPLICATE_WEB_LOGIN',
        'The Web credential login is unavailable',
      );
    }
    if (constraint.includes('local_mock_credentials')) {
      throw new CloudIdentityContractError(
        'DUPLICATE_LOCAL_LOGIN',
        'The local mock login is unavailable',
      );
    }
    if (constraint.includes('auth_identities_provider_subject')) {
      throw new CloudIdentityContractError(
        'DUPLICATE_AUTH_SUBJECT',
        'The authenticated provider subject already exists',
      );
    }
    if (constraint.includes('guest_session_credentials_token_hash')) {
      throw new CloudIdentityContractError(
        'DUPLICATE_TOKEN_HASH',
        'The Guest credential digest already exists',
      );
    }
    if (constraint.includes('auth_session_credentials_token_hash')) {
      throw new CloudIdentityContractError(
        'DUPLICATE_AUTH_SESSION_TOKEN_HASH',
        'The Auth session digest already exists',
      );
    }
    if (constraint.includes('answers_attempt_question')) {
      throw new CloudIdentityContractError(
        'DUPLICATE_ANSWER',
        'The attempt already has an answer for this question',
      );
    }
    if (constraint.includes('identity_claim')) {
      throw new CloudIdentityContractError(
        constraint.includes('user_idempotency') || constraint.includes('requests_pk')
          ? 'IDEMPOTENCY_KEY_REUSED'
          : 'CLAIM_CONFLICT',
        'The identity claim conflicts with an existing canonical request',
      );
    }
    throw new CloudIdentityContractError(
      'DUPLICATE_ENTITY_ID',
      'The persistence entity already exists',
    );
  }
  if (code === '23514' || code === '55000') {
    if (constraint.includes('attempt_publication_bindings_current_guard')) {
      throw new CloudIdentityContractError(
        'PUBLICATION_NOT_CURRENT',
        'The publication is no longer current for a new Attempt',
      );
    }
    if (constraint.includes('owner_xor')) {
      throw new CloudIdentityContractError(
        'ATTEMPT_OWNER_XOR',
        'The attempt ownership invariant was rejected',
      );
    }
    throw new CloudIdentityContractError(
      'IMMUTABLE_ATTEMPT_FIELD',
      'A persistence immutability or state-transition invariant was rejected',
    );
  }

  throw new CloudIdentityRepositoryError(
    'PERSISTENCE_UNAVAILABLE',
    'The PostgreSQL persistence operation is unavailable',
  );
}

async function databaseOperation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof SchemaValidationError) {
      throw new CloudIdentityRepositoryError(
        'PERSISTENCE_UNAVAILABLE',
        'Persisted data failed the domain boundary validation',
      );
    }
    return throwPostgresPersistenceError(error);
  }
}

function missing(entity: string): never {
  throw new CloudIdentityContractError('REFERENCE_NOT_FOUND', `${entity} is unavailable`);
}

const ATTEMPT_PINNED_FIELDS = [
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

async function claimById(
  database: Gate3cPostgresDatabase,
  claimId: string,
): Promise<IdentityClaim | undefined> {
  const [row] = await database.select().from(identityClaims).where(eq(identityClaims.id, claimId));
  return row ? identityClaimFromRow(row) : undefined;
}

export function createPostgresCloudIdentityRepositories(
  database: Gate3cPostgresDatabase,
): CloudIdentityRepositories {
  const repositories: CloudIdentityRepositories = {
    anonymousIdentities: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(anonymousIdentities)
            .values({
              ...input,
              createdAt: toDate(input.createdAt),
              lastSeenAt: toDate(input.lastSeenAt),
              expiresAt: toDate(input.expiresAt),
            })
            .returning();
          return anonymousIdentityFromRow(row);
        });
      },

      async findById(id) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(anonymousIdentities)
            .where(eq(anonymousIdentities.id, id));
          return row ? anonymousIdentityFromRow(row) : undefined;
        });
      },

      async findByIdForUpdate(id) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(anonymousIdentities)
            .where(eq(anonymousIdentities.id, id))
            .for('update');
          return row ? anonymousIdentityFromRow(row) : undefined;
        });
      },

      async findByStatus(status) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(anonymousIdentities)
            .where(eq(anonymousIdentities.status, status));
          return rows.map(anonymousIdentityFromRow);
        });
      },

      async setStatus(id, status) {
        return databaseOperation(async () => {
          const [row] = await database
            .update(anonymousIdentities)
            .set({ status })
            .where(eq(anonymousIdentities.id, id))
            .returning();
          return row ? anonymousIdentityFromRow(row) : missing('AnonymousIdentity');
        });
      },
    },

    users: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(users)
            .values({ ...input, createdAt: toDate(input.createdAt) })
            .returning();
          await assignBusinessUserNumber(database, row.id, 'NEW_USER', `new-user:${row.id}`);
          return userFromRow(row);
        });
      },

      async findById(id) {
        return databaseOperation(async () => {
          const [row] = await database.select().from(users).where(eq(users.id, id));
          return row ? userFromRow(row) : undefined;
        });
      },

      async findByIdForUpdate(id) {
        return databaseOperation(async () => {
          const [row] = await database.select().from(users).where(eq(users.id, id)).for('update');
          return row ? userFromRow(row) : undefined;
        });
      },
    },

    authIdentities: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(authIdentities)
            .values({
              ...input,
              verifiedAt: toDate(input.verifiedAt),
              createdAt: toDate(input.createdAt),
              disabledAt: toNullableDate(input.disabledAt),
            })
            .returning();
          return authIdentityFromRow(row);
        });
      },

      async findById(id) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(authIdentities)
            .where(eq(authIdentities.id, id));
          return row ? authIdentityFromRow(row) : undefined;
        });
      },

      async findByProviderSubject(provider, providerSubject) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(authIdentities)
            .where(
              and(
                eq(authIdentities.provider, provider),
                eq(authIdentities.providerSubject, providerSubject),
              ),
            );
          return row ? authIdentityFromRow(row) : undefined;
        });
      },
    },

    localMockCredentials: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(localMockCredentials)
            .values({ ...input, createdAt: toDate(input.createdAt) })
            .returning();
          return localMockCredentialFromRow(row);
        });
      },

      async findByLoginName(loginNameNormalized) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(localMockCredentials)
            .where(eq(localMockCredentials.loginNameNormalized, loginNameNormalized));
          return row ? localMockCredentialFromRow(row) : undefined;
        });
      },

      async findByAuthIdentityId(authIdentityId) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(localMockCredentials)
            .where(eq(localMockCredentials.authIdentityId, authIdentityId));
          return row ? localMockCredentialFromRow(row) : undefined;
        });
      },
    },

    webCredentials: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(webCredentials)
            .values({
              ...input,
              createdAt: toDate(input.createdAt),
              updatedAt: toDate(input.updatedAt),
            })
            .returning();
          return webCredentialFromRow(row);
        });
      },

      async findByLoginName(loginNameNormalized) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(webCredentials)
            .where(eq(webCredentials.loginNameNormalized, loginNameNormalized));
          return row ? webCredentialFromRow(row) : undefined;
        });
      },

      async findByAuthIdentityId(authIdentityId) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(webCredentials)
            .where(eq(webCredentials.authIdentityId, authIdentityId));
          return row ? webCredentialFromRow(row) : undefined;
        });
      },

      async rotateSecrets(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .update(webCredentials)
            .set({
              passwordHash: input.passwordHash,
              passwordSalt: input.passwordSalt,
              recoveryHash: input.recoveryHash,
              recoverySalt: input.recoverySalt,
              updatedAt: toDate(input.updatedAt),
            })
            .where(
              and(
                eq(webCredentials.id, input.id),
                eq(webCredentials.recoveryHash, input.expectedRecoveryHash),
              ),
            )
            .returning();
          return row ? webCredentialFromRow(row) : undefined;
        });
      },
    },

    guestSessionCredentials: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(guestSessionCredentials)
            .values({
              ...input,
              createdAt: toDate(input.createdAt),
              lastUsedAt: toDate(input.lastUsedAt),
              expiresAt: toDate(input.expiresAt),
              revokedAt: toNullableDate(input.revokedAt),
            })
            .returning();
          return guestSessionCredentialFromRow(row);
        });
      },

      async findById(id) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(guestSessionCredentials)
            .where(eq(guestSessionCredentials.id, id));
          return row ? guestSessionCredentialFromRow(row) : undefined;
        });
      },

      async findByIdForUpdate(id) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(guestSessionCredentials)
            .where(eq(guestSessionCredentials.id, id))
            .for('update');
          return row ? guestSessionCredentialFromRow(row) : undefined;
        });
      },

      async findByTokenHash(tokenHash) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(guestSessionCredentials)
            .where(eq(guestSessionCredentials.tokenHash, tokenHash));
          return row ? guestSessionCredentialFromRow(row) : undefined;
        });
      },

      async findByAnonymousIdentity(anonymousIdentityId) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(guestSessionCredentials)
            .where(eq(guestSessionCredentials.anonymousIdentityId, anonymousIdentityId));
          return rows.map(guestSessionCredentialFromRow);
        });
      },

      async findExpiredBefore(before) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(guestSessionCredentials)
            .where(lte(guestSessionCredentials.expiresAt, toDate(before)));
          return rows.map(guestSessionCredentialFromRow);
        });
      },

      async findRevokedBefore(before) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(guestSessionCredentials)
            .where(
              and(
                isNotNull(guestSessionCredentials.revokedAt),
                lte(guestSessionCredentials.revokedAt, toDate(before)),
              ),
            );
          return rows.map(guestSessionCredentialFromRow);
        });
      },

      async markUsed(id, lastUsedAt) {
        return databaseOperation(async () => {
          const [row] = await database
            .update(guestSessionCredentials)
            .set({ lastUsedAt: toDate(lastUsedAt) })
            .where(eq(guestSessionCredentials.id, id))
            .returning();
          return row ? guestSessionCredentialFromRow(row) : missing('GuestSessionCredential');
        });
      },

      async revoke(id, revokedAt) {
        return databaseOperation(async () => {
          const current = await repositories.guestSessionCredentials.findById(id);
          if (!current) return missing('GuestSessionCredential');
          if (current.revokedAt) return current;
          const [row] = await database
            .update(guestSessionCredentials)
            .set({ revokedAt: toDate(revokedAt) })
            .where(eq(guestSessionCredentials.id, id))
            .returning();
          return guestSessionCredentialFromRow(row);
        });
      },

      async revokeByAnonymousIdentity(anonymousIdentityId, revokedAt) {
        return databaseOperation(async () => {
          const rows = await database
            .update(guestSessionCredentials)
            .set({ revokedAt: toDate(revokedAt) })
            .where(
              and(
                eq(guestSessionCredentials.anonymousIdentityId, anonymousIdentityId),
                isNull(guestSessionCredentials.revokedAt),
              ),
            )
            .returning();
          return rows.map(guestSessionCredentialFromRow);
        });
      },

      async deleteRevoked(id) {
        return databaseOperation(async () => {
          const [row] = await database
            .delete(guestSessionCredentials)
            .where(
              and(eq(guestSessionCredentials.id, id), isNotNull(guestSessionCredentials.revokedAt)),
            )
            .returning();
          return row ? guestSessionCredentialFromRow(row) : missing('GuestSessionCredential');
        });
      },
    },

    authSessionCredentials: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(authSessionCredentials)
            .values({
              ...input,
              createdAt: toDate(input.createdAt),
              expiresAt: toDate(input.expiresAt),
              revokedAt: toNullableDate(input.revokedAt),
            })
            .returning();
          return authSessionCredentialFromRow(row);
        });
      },

      async findById(id) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(authSessionCredentials)
            .where(eq(authSessionCredentials.id, id));
          return row ? authSessionCredentialFromRow(row) : undefined;
        });
      },

      async findByTokenHash(tokenHash) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(authSessionCredentials)
            .where(eq(authSessionCredentials.tokenHash, tokenHash));
          return row ? authSessionCredentialFromRow(row) : undefined;
        });
      },

      async revoke(id, revokedAt) {
        return databaseOperation(async () => {
          const current = await repositories.authSessionCredentials.findById(id);
          if (!current) return missing('AuthSessionCredential');
          if (current.revokedAt) return current;
          const [row] = await database
            .update(authSessionCredentials)
            .set({ revokedAt: toDate(revokedAt) })
            .where(eq(authSessionCredentials.id, id))
            .returning();
          return authSessionCredentialFromRow(row);
        });
      },

      async revokeByUser(userId, revokedAt) {
        return databaseOperation(async () => {
          const rows = await database
            .update(authSessionCredentials)
            .set({ revokedAt: toDate(revokedAt) })
            .where(
              and(
                eq(authSessionCredentials.userId, userId),
                isNull(authSessionCredentials.revokedAt),
              ),
            )
            .returning();
          return rows.map(authSessionCredentialFromRow);
        });
      },
    },

    testAttempts: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(testAttempts)
            .values({
              ...input,
              startedAt: toDate(input.startedAt),
              completedAt: toNullableDate(input.completedAt),
            })
            .returning();
          return testAttemptFromRow(row);
        });
      },

      async findById(id) {
        return databaseOperation(async () => {
          const [row] = await database.select().from(testAttempts).where(eq(testAttempts.id, id));
          return row ? testAttemptFromRow(row) : undefined;
        });
      },

      async findByIdForUpdate(id) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(testAttempts)
            .where(eq(testAttempts.id, id))
            .for('update');
          return row ? testAttemptFromRow(row) : undefined;
        });
      },

      async updateInProgress(input) {
        return databaseOperation(async () => {
          const current = await repositories.testAttempts.findByIdForUpdate(input.id);
          if (!current) return missing('TestAttempt');
          if (current.status !== 'in_progress') {
            throw new CloudIdentityContractError(
              'ATTEMPT_NOT_IN_PROGRESS',
              'Only an in-progress TestAttempt can be updated',
            );
          }
          const changed = ATTEMPT_PINNED_FIELDS.find((field) => current[field] !== input[field]);
          if (changed) {
            throw new CloudIdentityContractError(
              'IMMUTABLE_ATTEMPT_FIELD',
              'A pinned TestAttempt field cannot be changed',
            );
          }
          const [row] = await database
            .update(testAttempts)
            .set({ locale: input.locale })
            .where(eq(testAttempts.id, input.id))
            .returning();
          return testAttemptFromRow(row);
        });
      },

      async complete(id, completedAt) {
        return databaseOperation(async () => {
          const [row] = await database
            .update(testAttempts)
            .set({ status: 'completed', completedAt: toDate(completedAt) })
            .where(and(eq(testAttempts.id, id), eq(testAttempts.status, 'in_progress')))
            .returning();
          if (!row) {
            const current = await repositories.testAttempts.findById(id);
            if (!current) return missing('TestAttempt');
            throw new CloudIdentityContractError(
              'ATTEMPT_NOT_IN_PROGRESS',
              'Only an in-progress TestAttempt can be completed',
            );
          }
          return testAttemptFromRow(row);
        });
      },

      async findByAnonymousOwner(anonymousIdentityId) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(testAttempts)
            .where(eq(testAttempts.anonymousIdentityId, anonymousIdentityId));
          return rows.map(testAttemptFromRow);
        });
      },

      async findByAnonymousOwnerForUpdate(anonymousIdentityId) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(testAttempts)
            .where(eq(testAttempts.anonymousIdentityId, anonymousIdentityId))
            .orderBy(asc(testAttempts.id))
            .for('update');
          return rows.map(testAttemptFromRow);
        });
      },

      async findByUserOwner(userId) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(testAttempts)
            .where(eq(testAttempts.userId, userId));
          return rows.map(testAttemptFromRow);
        });
      },

      async findStaleAnonymousInProgress(before) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(testAttempts)
            .where(
              and(
                eq(testAttempts.status, 'in_progress'),
                isNotNull(testAttempts.anonymousIdentityId),
                lte(testAttempts.startedAt, toDate(before)),
              ),
            );
          return rows.map(testAttemptFromRow);
        });
      },

      async findCompletedAnonymousBefore(before) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(testAttempts)
            .where(
              and(
                eq(testAttempts.status, 'completed'),
                isNotNull(testAttempts.anonymousIdentityId),
                isNotNull(testAttempts.completedAt),
                lte(testAttempts.completedAt, toDate(before)),
              ),
            );
          return rows.map(testAttemptFromRow);
        });
      },

      async deleteAnonymousInProgress(id) {
        return databaseOperation(async () => {
          const [row] = await database
            .delete(testAttempts)
            .where(
              and(
                eq(testAttempts.id, id),
                eq(testAttempts.status, 'in_progress'),
                isNotNull(testAttempts.anonymousIdentityId),
              ),
            )
            .returning();
          return row ? testAttemptFromRow(row) : missing('TestAttempt');
        });
      },

      async transferAnonymousOwnership(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .update(testAttempts)
            .set({
              anonymousIdentityId: null,
              userId: input.targetUserId,
              ownershipClaimId: input.ownershipClaimId,
            })
            .where(
              and(
                eq(testAttempts.id, input.attemptId),
                eq(testAttempts.anonymousIdentityId, input.expectedAnonymousIdentityId),
              ),
            )
            .returning();
          if (!row) {
            throw new CloudIdentityContractError(
              'CLAIM_CONFLICT',
              'The anonymous attempt could not be transferred',
            );
          }
          return testAttemptFromRow(row);
        });
      },
    },

    attemptPublicationBindings: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(attemptPublicationBindings)
            .values({ ...input, createdAt: toDate(input.createdAt) })
            .returning();
          return {
            ...row,
            createdAt: row.createdAt.toISOString(),
          };
        });
      },

      async findByAttemptId(attemptId) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(attemptPublicationBindings)
            .where(eq(attemptPublicationBindings.attemptId, attemptId));
          return row ? { ...row, createdAt: row.createdAt.toISOString() } : undefined;
        });
      },
    },

    answers: {
      async create(input) {
        return databaseOperation(async () => {
          const [row] = await database
            .insert(answers)
            .values({ ...input, answeredAt: toDate(input.answeredAt) })
            .returning();
          return answerFromRow(row);
        });
      },

      async replaceInProgress(attemptId, questionId, optionId, answeredAt, extension) {
        return databaseOperation(async () => {
          const [row] = await database
            .update(answers)
            .set({ optionId, answeredAt: toDate(answeredAt), ...extension })
            .where(and(eq(answers.attemptId, attemptId), eq(answers.questionId, questionId)))
            .returning();
          return row ? answerFromRow(row) : missing('Answer');
        });
      },

      async findByAttemptId(attemptId) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(answers)
            .where(eq(answers.attemptId, attemptId));
          return rows.map(answerFromRow);
        });
      },
    },

    resultSnapshots: {
      async append(input) {
        const snapshot = resultSnapshotV1Schema.parse(input);
        return databaseOperation(async () => {
          if (snapshot.supersedesResultSnapshotId !== null) {
            const [superseded] = await database
              .select({ attemptId: resultSnapshots.attemptId })
              .from(resultSnapshots)
              .where(eq(resultSnapshots.id, snapshot.supersedesResultSnapshotId));
            if (!superseded || superseded.attemptId !== snapshot.attemptId) {
              throw new CloudIdentityContractError(
                'RESULT_SUPERSEDES_INVALID',
                'A superseded ResultSnapshot must exist for the same TestAttempt',
              );
            }
          }
          const [row] = await database
            .insert(resultSnapshots)
            .values({
              ...snapshot,
              createdAt: toDate(snapshot.createdAt),
            })
            .returning();
          return resultSnapshotFromRow(row);
        });
      },

      async findByAttemptId(attemptId) {
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(resultSnapshots)
            .where(eq(resultSnapshots.attemptId, attemptId));
          return rows.map(resultSnapshotFromRow);
        });
      },

      async findByAttemptIds(attemptIds) {
        if (attemptIds.length === 0) return [];
        return databaseOperation(async () => {
          const rows = await database
            .select()
            .from(resultSnapshots)
            .where(inArray(resultSnapshots.attemptId, [...attemptIds]));
          return rows.map(resultSnapshotFromRow);
        });
      },
    },

    identityClaims: {
      async createCanonical(input) {
        return databaseOperation(async () => {
          const [priorRequest] = await database
            .select()
            .from(identityClaimRequests)
            .where(
              and(
                eq(identityClaimRequests.targetUserId, input.targetUserId),
                eq(identityClaimRequests.idempotencyKey, input.idempotencyKey),
              ),
            );
          if (priorRequest) {
            if (
              priorRequest.anonymousIdentityId !== input.anonymousIdentityId ||
              priorRequest.requestFingerprint !== input.requestFingerprint
            ) {
              throw new CloudIdentityContractError(
                'IDEMPOTENCY_KEY_REUSED',
                'The idempotency key belongs to another claim request',
              );
            }
            const canonical = await claimById(database, priorRequest.claimId);
            return canonical
              ? { claim: canonical, outcome: 'already_claimed' as const }
              : missing('IdentityClaim');
          }

          const [priorClaimRow] = await database
            .select()
            .from(identityClaims)
            .where(eq(identityClaims.anonymousIdentityId, input.anonymousIdentityId));
          const priorClaim = priorClaimRow ? identityClaimFromRow(priorClaimRow) : undefined;
          if (priorClaim && priorClaim.targetUserId !== input.targetUserId) {
            throw new CloudIdentityContractError(
              'CLAIM_CONFLICT',
              'The anonymous identity cannot be claimed by this user',
            );
          }

          let canonical = priorClaim;
          if (!canonical) {
            const [created] = await database
              .insert(identityClaims)
              .values({
                ...input,
                completedAt: toDate(input.completedAt),
              })
              .onConflictDoNothing()
              .returning();
            canonical = created
              ? identityClaimFromRow(created)
              : await repositories.identityClaims.findByAnonymousIdentity(
                  input.anonymousIdentityId,
                );
          }
          if (!canonical) return missing('IdentityClaim');
          if (canonical.targetUserId !== input.targetUserId) {
            throw new CloudIdentityContractError(
              'CLAIM_CONFLICT',
              'The anonymous identity cannot be claimed by this user',
            );
          }

          const requestValues = {
            targetUserId: input.targetUserId,
            idempotencyKey: input.idempotencyKey,
            claimId: canonical.id,
            anonymousIdentityId: input.anonymousIdentityId,
            requestFingerprint: input.requestFingerprint,
            createdAt: toDate(input.completedAt),
          };
          const insertedRequests = await database
            .insert(identityClaimRequests)
            .values(requestValues)
            .onConflictDoNothing()
            .returning();
          if (insertedRequests.length === 0) {
            const [request] = await database
              .select()
              .from(identityClaimRequests)
              .where(
                and(
                  eq(identityClaimRequests.targetUserId, input.targetUserId),
                  eq(identityClaimRequests.idempotencyKey, input.idempotencyKey),
                ),
              );
            if (
              !request ||
              request.anonymousIdentityId !== input.anonymousIdentityId ||
              request.requestFingerprint !== input.requestFingerprint
            ) {
              throw new CloudIdentityContractError(
                'IDEMPOTENCY_KEY_REUSED',
                'The idempotency key belongs to another claim request',
              );
            }
          }

          return {
            claim: canonical,
            outcome: priorClaim ? ('already_claimed' as const) : ('claimed' as const),
          };
        });
      },

      async findByAnonymousIdentity(anonymousIdentityId) {
        return databaseOperation(async () => {
          const [row] = await database
            .select()
            .from(identityClaims)
            .where(eq(identityClaims.anonymousIdentityId, anonymousIdentityId));
          return row ? identityClaimFromRow(row) : undefined;
        });
      },

      async findByUserAndIdempotencyKey(targetUserId, idempotencyKey) {
        return databaseOperation(async () => {
          const [request] = await database
            .select()
            .from(identityClaimRequests)
            .where(
              and(
                eq(identityClaimRequests.targetUserId, targetUserId),
                eq(identityClaimRequests.idempotencyKey, idempotencyKey),
              ),
            );
          return request ? claimById(database, request.claimId) : undefined;
        });
      },
    },
  };

  return repositories;
}

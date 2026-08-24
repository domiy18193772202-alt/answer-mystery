import { createHash } from 'node:crypto';
import {
  RESULT_SNAPSHOT_SCHEMA_VERSION,
  CloudIdentityRepositoryError,
  type AnonymousIdentity,
  type Answer,
  type CloudIdentityRepositories,
  type CloudIdentityUnitOfWork,
  type Instant,
  type ResultSnapshot,
  type TestAttempt,
  type User,
} from '@answer-mystery/domain/cloud-identity';
import {
  GLOBAL_DIMENSION_IDS,
  scoreAttempt,
  type ScoreResult,
} from '@answer-mystery/personality-engine';
import { resultSnapshotV1Schema } from '@answer-mystery/schemas';
import {
  findPublishedThreeKingdomsCharacter,
  findPublishedThreeKingdomsQuestion,
  FORMAL_THREE_KINGDOMS_CONTENT,
  orderCompletePublishedThreeKingdomsAnswers,
  resolvePublishedThreeKingdomsV1,
} from './three-kingdoms';

export type AnonymousAttemptIdKind =
  'anonymousIdentity' | 'testAttempt' | 'answer' | 'resultSnapshot';

export type AnonymousAttemptApplicationErrorCode =
  | 'ANONYMOUS_IDENTITY_NOT_FOUND'
  | 'ANONYMOUS_IDENTITY_INACTIVE'
  | 'USER_NOT_FOUND'
  | 'USER_INACTIVE'
  | 'ATTEMPT_NOT_FOUND'
  | 'ATTEMPT_OWNERSHIP_MISMATCH'
  | 'ATTEMPT_NOT_IN_PROGRESS'
  | 'INVALID_QUESTION'
  | 'INVALID_OPTION'
  | 'INCOMPLETE_ANSWERS'
  | 'PUBLISHED_VERSION_UNRESOLVABLE'
  | 'INVALID_ENGINE_RESULT'
  | 'PERSISTENCE_RETRYABLE'
  | 'PERSISTENCE_UNAVAILABLE'
  | 'REPOSITORY_INVARIANT_FAILURE';

export class AnonymousAttemptApplicationError extends Error {
  readonly code: AnonymousAttemptApplicationErrorCode;

  constructor(code: AnonymousAttemptApplicationErrorCode, message: string) {
    super(message);
    this.name = 'AnonymousAttemptApplicationError';
    this.code = code;
  }
}

export interface AnonymousAttemptServiceDependencies {
  readonly unitOfWork: CloudIdentityUnitOfWork;
  readonly now: () => Instant;
  readonly anonymousIdentityExpiresAt: (createdAt: Instant) => Instant;
  readonly nextId: (kind: AnonymousAttemptIdKind) => string;
}

export interface StartAnonymousAttemptCommand {
  readonly anonymousIdentityId: string;
}

export type AttemptPrincipal =
  | { readonly kind: 'anonymous'; readonly anonymousIdentityId: string }
  | { readonly kind: 'user'; readonly userId: string };

export interface StartAttemptCommand {
  readonly principal: AttemptPrincipal;
}

export interface SaveAnonymousAnswerCommand {
  readonly anonymousIdentityId: string;
  readonly attemptId: string;
  readonly questionId: string;
  readonly optionId: string;
}

export interface GetAnonymousAttemptCommand {
  readonly anonymousIdentityId: string;
  readonly attemptId: string;
}

export interface AnonymousAttemptWithAnswers {
  readonly attempt: TestAttempt;
  readonly answers: readonly Answer[];
}

export interface CompleteAnonymousAttemptCommand {
  readonly anonymousIdentityId: string;
  readonly attemptId: string;
}

export interface SaveAttemptAnswerCommand {
  readonly principal: AttemptPrincipal;
  readonly attemptId: string;
  readonly questionId: string;
  readonly optionId: string;
}

export interface GetAttemptCommand {
  readonly principal: AttemptPrincipal;
  readonly attemptId: string;
}

export interface CompleteAttemptCommand {
  readonly principal: AttemptPrincipal;
  readonly attemptId: string;
}

export interface CompleteAnonymousAttemptResult extends AnonymousAttemptWithAnswers {
  readonly resultSnapshot: ResultSnapshot;
  readonly outcome: 'completed' | 'already_completed';
}

export interface AnonymousAttemptService {
  createAnonymousIdentity(): Promise<AnonymousIdentity>;
  startAnonymousAttempt(command: StartAnonymousAttemptCommand): Promise<TestAttempt>;
  startOrResumeAnonymousAttempt(command: StartAnonymousAttemptCommand): Promise<TestAttempt>;
  findCurrentAnonymousAttempt(
    command: Pick<StartAnonymousAttemptCommand, 'anonymousIdentityId'>,
  ): Promise<AnonymousAttemptWithAnswers | null>;
  saveAnonymousAnswer(command: SaveAnonymousAnswerCommand): Promise<Answer>;
  getAnonymousAttempt(command: GetAnonymousAttemptCommand): Promise<AnonymousAttemptWithAnswers>;
  completeAnonymousAttempt(
    command: CompleteAnonymousAttemptCommand,
  ): Promise<CompleteAnonymousAttemptResult>;
  startAttempt(command: StartAttemptCommand): Promise<TestAttempt>;
  startOrResumeAttempt(command: StartAttemptCommand): Promise<TestAttempt>;
  findCurrentAttempt(command: StartAttemptCommand): Promise<AnonymousAttemptWithAnswers | null>;
  saveAnswer(command: SaveAttemptAnswerCommand): Promise<Answer>;
  getAttempt(command: GetAttemptCommand): Promise<AnonymousAttemptWithAnswers>;
  completeAttempt(command: CompleteAttemptCommand): Promise<CompleteAnonymousAttemptResult>;
}

function applicationFailure(code: AnonymousAttemptApplicationErrorCode, message: string): never {
  throw new AnonymousAttemptApplicationError(code, message);
}

async function repositoryOperation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof AnonymousAttemptApplicationError) throw error;
    if (error instanceof CloudIdentityRepositoryError) {
      return applicationFailure(
        error.retryable ? 'PERSISTENCE_RETRYABLE' : 'PERSISTENCE_UNAVAILABLE',
        'The persistence operation is temporarily unavailable',
      );
    }
    return applicationFailure(
      'REPOSITORY_INVARIANT_FAILURE',
      'Repository invariant rejected the anonymous attempt operation',
    );
  }
}

function resolvePublishedVersion(attempt: TestAttempt) {
  const publication = resolvePublishedThreeKingdomsV1(attempt);
  if (!publication) {
    applicationFailure(
      'PUBLISHED_VERSION_UNRESOLVABLE',
      'The attempt does not resolve to the published Three Kingdoms V1 artifacts',
    );
  }
  return publication;
}

function answerSetDigest(attempt: TestAttempt, answers: readonly Answer[]): string {
  const canonicalAnswerSet = {
    testVersion: attempt.testVersion,
    answers: answers.map(({ questionId, optionId }) => ({ questionId, optionId })),
  };
  return `sha256:${createHash('sha256').update(JSON.stringify(canonicalAnswerSet)).digest('hex')}`;
}

function mapResultSnapshot(
  attempt: TestAttempt,
  answers: readonly Answer[],
  score: ScoreResult,
  snapshotId: string,
  createdAt: Instant,
): ResultSnapshot {
  const character = findPublishedThreeKingdomsCharacter(score.finalCharacterId);
  if (!character || score.topMatches[0]?.characterId !== score.finalCharacterId) {
    return applicationFailure(
      'INVALID_ENGINE_RESULT',
      'Engine result did not resolve to published Three Kingdoms result content',
    );
  }

  const rawEntries = GLOBAL_DIMENSION_IDS.map((dimensionId) => {
    const dimension = score.globalVector[dimensionId];
    return {
      dimensionId,
      raw: dimension.raw,
      possibleMin: dimension.possibleMin,
      possibleMax: dimension.possibleMax,
      coverage: dimension.coverage,
      measured: dimension.measured,
    };
  });
  const normalizedEntries = GLOBAL_DIMENSION_IDS.map((dimensionId) => {
    const dimension = score.globalVector[dimensionId];
    return {
      dimensionId,
      normalized: dimension.normalized,
      coverage: dimension.coverage,
      measured: dimension.measured,
    };
  });
  const localEntries = Object.keys(score.localVector)
    .sort((left, right) => (left === right ? 0 : left < right ? -1 : 1))
    .map((dimensionId) => {
      const dimension = score.localVector[dimensionId];
      return {
        dimensionId,
        raw: dimension.raw,
        possibleMin: dimension.possibleMin,
        possibleMax: dimension.possibleMax,
        normalized: dimension.normalized,
        coverage: dimension.coverage,
        measured: dimension.measured,
      };
    });

  return resultSnapshotV1Schema.parse({
    schemaVersion: RESULT_SNAPSHOT_SCHEMA_VERSION,
    id: snapshotId,
    attemptId: attempt.id,
    testVersion: attempt.testVersion,
    modelVersion: attempt.modelVersion,
    resultTemplateVersion: attempt.resultTemplateVersion,
    answerSetDigest: answerSetDigest(attempt, answers),
    rawDimensionScores: {
      schemaVersion: RESULT_SNAPSHOT_SCHEMA_VERSION,
      entries: rawEntries,
    },
    normalizedDimensionScores: {
      schemaVersion: RESULT_SNAPSHOT_SCHEMA_VERSION,
      entries: normalizedEntries,
    },
    localDimensionScores: {
      schemaVersion: RESULT_SNAPSHOT_SCHEMA_VERSION,
      entries: localEntries,
    },
    topMatches: {
      schemaVersion: RESULT_SNAPSHOT_SCHEMA_VERSION,
      entries: score.topMatches.map((match, index) => ({
        rank: index + 1,
        characterId: match.characterId,
        distance: match.distance,
        similarity: match.similarity,
        participatingDimensions: match.participatingDimensions,
        closestDimensions: match.closestDimensions,
        largestGaps: match.largestGaps,
        dimensionContributions: match.dimensionContributions,
      })),
    },
    finalCharacterId: score.finalCharacterId,
    matchScore: score.matchScore,
    resultContentSnapshot: {
      schemaVersion: RESULT_SNAPSHOT_SCHEMA_VERSION,
      locale: attempt.locale,
      characterId: character.characterId,
      displayName: character.displayName,
      fourKeywords: character.basicResult.fourKeywords,
      oneLineResult: character.basicResult.oneLineResult,
      threeReasons: character.basicResult.threeReasons,
    },
    supersedesResultSnapshotId: null,
    createdAt,
  });
}

export function createAnonymousAttemptService(
  dependencies: AnonymousAttemptServiceDependencies,
): AnonymousAttemptService {
  async function requireActivePrincipal(
    repositories: CloudIdentityRepositories,
    principal: AttemptPrincipal,
    lockForUpdate = false,
  ): Promise<AnonymousIdentity | User> {
    if (principal.kind === 'anonymous') {
      const identity = await repositoryOperation(() =>
        lockForUpdate
          ? repositories.anonymousIdentities.findByIdForUpdate(principal.anonymousIdentityId)
          : repositories.anonymousIdentities.findById(principal.anonymousIdentityId),
      );
      if (!identity) {
        applicationFailure('ANONYMOUS_IDENTITY_NOT_FOUND', 'Anonymous identity was not found');
      }
      if (identity.status !== 'active') {
        applicationFailure('ANONYMOUS_IDENTITY_INACTIVE', 'Anonymous identity is not active');
      }
      return identity;
    }

    const user = await repositoryOperation(() =>
      lockForUpdate
        ? repositories.users.findByIdForUpdate(principal.userId)
        : repositories.users.findById(principal.userId),
    );
    if (!user) {
      applicationFailure('USER_NOT_FOUND', 'User was not found');
    }
    if (user.status !== 'active') {
      applicationFailure('USER_INACTIVE', 'User is not active');
    }
    return user;
  }

  async function createAttempt(
    repositories: CloudIdentityRepositories,
    principal: AttemptPrincipal,
  ): Promise<TestAttempt> {
    const versions = FORMAL_THREE_KINGDOMS_CONTENT.versions;
    const ownership =
      principal.kind === 'anonymous'
        ? {
            anonymousIdentityId: principal.anonymousIdentityId,
            userId: null,
            originAnonymousIdentityId: principal.anonymousIdentityId,
          }
        : {
            anonymousIdentityId: null,
            userId: principal.userId,
            originAnonymousIdentityId: null,
          };
    return repositoryOperation(() =>
      repositories.testAttempts.create({
        id: dependencies.nextId('testAttempt'),
        worldId: versions.worldId,
        testId: versions.testId,
        testVersion: versions.testVersion,
        modelVersion: versions.modelVersion,
        resultTemplateVersion: versions.resultTemplateVersion,
        ...ownership,
        ownershipClaimId: null,
        status: 'in_progress',
        locale: 'zh-CN',
        startedAt: dependencies.now(),
        completedAt: null,
      }),
    );
  }

  async function requireOwnedAttempt(
    repositories: CloudIdentityRepositories,
    principal: AttemptPrincipal,
    attemptId: string,
    lockForUpdate = false,
  ): Promise<TestAttempt> {
    const isOwnedByPrincipal = (attempt: TestAttempt): boolean =>
      principal.kind === 'anonymous'
        ? attempt.anonymousIdentityId === principal.anonymousIdentityId && attempt.userId === null
        : attempt.userId === principal.userId && attempt.anonymousIdentityId === null;

    let attempt = await repositoryOperation(() => repositories.testAttempts.findById(attemptId));
    if (!attempt) {
      applicationFailure(
        'ATTEMPT_NOT_FOUND',
        principal.kind === 'anonymous'
          ? 'Anonymous attempt is unavailable'
          : 'Authenticated attempt is unavailable',
      );
    }
    if (!isOwnedByPrincipal(attempt)) {
      applicationFailure('ATTEMPT_OWNERSHIP_MISMATCH', 'Attempt is unavailable for this identity');
    }
    await requireActivePrincipal(repositories, principal, lockForUpdate);
    if (lockForUpdate) {
      const lockedAttempt = await repositoryOperation(() =>
        repositories.testAttempts.findByIdForUpdate(attemptId),
      );
      if (!lockedAttempt || !isOwnedByPrincipal(lockedAttempt)) {
        applicationFailure(
          'ATTEMPT_OWNERSHIP_MISMATCH',
          'Attempt is unavailable for this identity',
        );
      }
      attempt = lockedAttempt;
    }
    return attempt;
  }

  async function findOwnedAttempts(
    repositories: CloudIdentityRepositories,
    principal: AttemptPrincipal,
    lockForUpdate = false,
  ): Promise<readonly TestAttempt[]> {
    if (principal.kind === 'anonymous') {
      return repositoryOperation(() =>
        lockForUpdate
          ? repositories.testAttempts.findByAnonymousOwnerForUpdate(principal.anonymousIdentityId)
          : repositories.testAttempts.findByAnonymousOwner(principal.anonymousIdentityId),
      );
    }
    return repositoryOperation(() => repositories.testAttempts.findByUserOwner(principal.userId));
  }

  function newestAttempt(
    attempts: readonly TestAttempt[],
    preferInProgress: boolean,
  ): TestAttempt | undefined {
    return [...attempts]
      .filter((attempt) => resolvePublishedThreeKingdomsV1(attempt) !== undefined)
      .sort((left, right) => {
        if (preferInProgress) {
          if (left.status === 'in_progress' && right.status !== 'in_progress') return -1;
          if (right.status === 'in_progress' && left.status !== 'in_progress') return 1;
        }
        return left.startedAt === right.startedAt
          ? right.id.localeCompare(left.id)
          : right.startedAt.localeCompare(left.startedAt);
      })[0];
  }

  async function readAnswers(
    repositories: CloudIdentityRepositories,
    attemptId: string,
  ): Promise<readonly Answer[]> {
    return repositoryOperation(() => repositories.answers.findByAttemptId(attemptId));
  }

  async function completedResult(
    repositories: CloudIdentityRepositories,
    attempt: TestAttempt,
  ): Promise<CompleteAnonymousAttemptResult> {
    const [answers, snapshots] = await Promise.all([
      readAnswers(repositories, attempt.id),
      repositoryOperation(() => repositories.resultSnapshots.findByAttemptId(attempt.id)),
    ]);
    const canonicalSnapshot = snapshots.find(
      (snapshot) => snapshot.supersedesResultSnapshotId === null,
    );
    const orderedAnswers = orderCompletePublishedThreeKingdomsAnswers(answers);
    if (!canonicalSnapshot || !orderedAnswers) {
      applicationFailure(
        'REPOSITORY_INVARIANT_FAILURE',
        'Completed attempt has no canonical answer set and ResultSnapshot',
      );
    }
    return {
      attempt,
      answers: orderedAnswers,
      resultSnapshot: canonicalSnapshot,
      outcome: 'already_completed',
    };
  }

  async function startOrResumeWithin(
    repositories: CloudIdentityRepositories,
    principal: AttemptPrincipal,
  ): Promise<TestAttempt> {
    await requireActivePrincipal(repositories, principal, true);
    const attempts = await findOwnedAttempts(repositories, principal, true);
    const inProgress = newestAttempt(
      attempts.filter((attempt) => attempt.status === 'in_progress'),
      false,
    );
    return inProgress ?? createAttempt(repositories, principal);
  }

  async function findCurrentWithin(
    repositories: CloudIdentityRepositories,
    principal: AttemptPrincipal,
  ): Promise<AnonymousAttemptWithAnswers | null> {
    await requireActivePrincipal(repositories, principal);
    const current = newestAttempt(await findOwnedAttempts(repositories, principal), true);
    if (!current) return null;
    return { attempt: current, answers: await readAnswers(repositories, current.id) };
  }

  async function saveAnswerWithin(
    repositories: CloudIdentityRepositories,
    command: SaveAttemptAnswerCommand,
  ): Promise<Answer> {
    const attempt = await requireOwnedAttempt(
      repositories,
      command.principal,
      command.attemptId,
      true,
    );
    if (attempt.status !== 'in_progress') {
      applicationFailure('ATTEMPT_NOT_IN_PROGRESS', 'Attempt is not open for answer changes');
    }
    resolvePublishedVersion(attempt);

    const question = findPublishedThreeKingdomsQuestion(command.questionId);
    if (!question) {
      applicationFailure('INVALID_QUESTION', 'Question is not part of the pinned published test');
    }
    if (!question.options.some((option) => option.optionId === command.optionId)) {
      applicationFailure('INVALID_OPTION', 'Option is not valid for the supplied question');
    }

    const currentAnswers = await readAnswers(repositories, attempt.id);
    const existing = currentAnswers.find((answer) => answer.questionId === command.questionId);
    const answeredAt = dependencies.now();
    if (existing) {
      return repositoryOperation(() =>
        repositories.answers.replaceInProgress(
          attempt.id,
          command.questionId,
          command.optionId,
          answeredAt,
        ),
      );
    }
    return repositoryOperation(() =>
      repositories.answers.create({
        id: dependencies.nextId('answer'),
        attemptId: attempt.id,
        questionId: command.questionId,
        optionId: command.optionId,
        answeredAt,
      }),
    );
  }

  async function getAttemptWithin(
    repositories: CloudIdentityRepositories,
    command: GetAttemptCommand,
  ): Promise<AnonymousAttemptWithAnswers> {
    const attempt = await requireOwnedAttempt(repositories, command.principal, command.attemptId);
    resolvePublishedVersion(attempt);
    return { attempt, answers: await readAnswers(repositories, attempt.id) };
  }

  async function completeAttemptWithin(
    repositories: CloudIdentityRepositories,
    command: CompleteAttemptCommand,
  ): Promise<CompleteAnonymousAttemptResult> {
    const attempt = await requireOwnedAttempt(
      repositories,
      command.principal,
      command.attemptId,
      true,
    );
    const publication = resolvePublishedVersion(attempt);
    if (attempt.status === 'completed') {
      return completedResult(repositories, attempt);
    }
    if (attempt.status !== 'in_progress') {
      applicationFailure('ATTEMPT_NOT_IN_PROGRESS', 'Attempt is not available for completion');
    }

    const answers = await readAnswers(repositories, attempt.id);
    for (const answer of answers) {
      const question = findPublishedThreeKingdomsQuestion(answer.questionId);
      if (!question) {
        applicationFailure('INVALID_QUESTION', 'Stored answer has an invalid question');
      }
      if (!question.options.some((option) => option.optionId === answer.optionId)) {
        applicationFailure('INVALID_OPTION', 'Stored answer has an invalid option');
      }
    }
    const orderedAnswers = orderCompletePublishedThreeKingdomsAnswers(answers);
    if (!orderedAnswers) {
      applicationFailure('INCOMPLETE_ANSWERS', 'All required questions must be answered once');
    }

    const completedAt = dependencies.now();
    let snapshot: ResultSnapshot;
    try {
      const score = scoreAttempt({
        model: publication.engineModel,
        answers: orderedAnswers,
        testVersion: attempt.testVersion,
        modelVersion: attempt.modelVersion,
        topN: 5,
      });
      snapshot = mapResultSnapshot(
        attempt,
        orderedAnswers,
        score,
        dependencies.nextId('resultSnapshot'),
        completedAt,
      );
    } catch (error) {
      if (error instanceof AnonymousAttemptApplicationError) throw error;
      applicationFailure(
        'INVALID_ENGINE_RESULT',
        'Engine scoring could not produce a valid versioned ResultSnapshot',
      );
    }

    const completedAttempt = await repositoryOperation(() =>
      repositories.testAttempts.complete(attempt.id, completedAt),
    );
    const appendedSnapshot = await repositoryOperation(() =>
      repositories.resultSnapshots.append(snapshot),
    );
    return {
      attempt: completedAttempt,
      answers: orderedAnswers,
      resultSnapshot: appendedSnapshot,
      outcome: 'completed' as const,
    };
  }

  return {
    async createAnonymousIdentity() {
      return dependencies.unitOfWork.run(async (repositories) => {
        const createdAt = dependencies.now();
        return repositoryOperation(() =>
          repositories.anonymousIdentities.create({
            id: dependencies.nextId('anonymousIdentity'),
            status: 'active',
            createdAt,
            lastSeenAt: createdAt,
            expiresAt: dependencies.anonymousIdentityExpiresAt(createdAt),
          }),
        );
      });
    },

    async startAnonymousAttempt(command) {
      return dependencies.unitOfWork.run(async (repositories) => {
        const principal: AttemptPrincipal = {
          kind: 'anonymous',
          anonymousIdentityId: command.anonymousIdentityId,
        };
        await requireActivePrincipal(repositories, principal, true);
        return createAttempt(repositories, principal);
      });
    },

    async startOrResumeAnonymousAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        startOrResumeWithin(repositories, {
          kind: 'anonymous',
          anonymousIdentityId: command.anonymousIdentityId,
        }),
      );
    },

    async findCurrentAnonymousAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        findCurrentWithin(repositories, {
          kind: 'anonymous',
          anonymousIdentityId: command.anonymousIdentityId,
        }),
      );
    },

    async saveAnonymousAnswer(command) {
      return dependencies.unitOfWork.run((repositories) =>
        saveAnswerWithin(repositories, {
          ...command,
          principal: {
            kind: 'anonymous',
            anonymousIdentityId: command.anonymousIdentityId,
          },
        }),
      );
    },

    async getAnonymousAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        getAttemptWithin(repositories, {
          ...command,
          principal: {
            kind: 'anonymous',
            anonymousIdentityId: command.anonymousIdentityId,
          },
        }),
      );
    },

    async completeAnonymousAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        completeAttemptWithin(repositories, {
          ...command,
          principal: {
            kind: 'anonymous',
            anonymousIdentityId: command.anonymousIdentityId,
          },
        }),
      );
    },

    async startOrResumeAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        startOrResumeWithin(repositories, command.principal),
      );
    },

    async startAttempt(command) {
      return dependencies.unitOfWork.run(async (repositories) => {
        await requireActivePrincipal(repositories, command.principal, true);
        const active = newestAttempt(
          (await findOwnedAttempts(repositories, command.principal, true)).filter(
            (attempt) => attempt.status === 'in_progress',
          ),
          false,
        );
        if (active) {
          applicationFailure(
            'ATTEMPT_NOT_IN_PROGRESS',
            'Finish the active attempt before starting a retake',
          );
        }
        return createAttempt(repositories, command.principal);
      });
    },

    async findCurrentAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        findCurrentWithin(repositories, command.principal),
      );
    },

    async saveAnswer(command) {
      return dependencies.unitOfWork.run((repositories) => saveAnswerWithin(repositories, command));
    },

    async getAttempt(command) {
      return dependencies.unitOfWork.run((repositories) => getAttemptWithin(repositories, command));
    },

    async completeAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        completeAttemptWithin(repositories, command),
      );
    },
  };
}

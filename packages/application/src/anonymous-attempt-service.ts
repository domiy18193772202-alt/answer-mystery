import { createHash } from 'node:crypto';
import type {
  GenderPreference,
  TypedResponse,
  ResultExperienceSnapshot,
} from '@answer-mystery/domain';
import {
  RESULT_SNAPSHOT_SCHEMA_VERSION,
  CloudIdentityContractError,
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
import { StudioRepositoryError } from '@answer-mystery/domain/studio-authoring';
import {
  GLOBAL_DIMENSION_IDS,
  scoreAttempt,
  scoreTypedAttempt,
  type ScoreResult,
} from '@answer-mystery/personality-engine';
import {
  resultSnapshotV1Schema,
  genderPreferenceSchema,
  typedResponseSchema,
} from '@answer-mystery/schemas';
import {
  presentationForAnswer,
  buildResultExperience,
  verifyPresentationReplay,
} from './runtime-experience';
import {
  orderedCompleteRuntimeAnswers,
  publicationBindingForAttempt,
  resolveCurrentAttemptRuntime,
  resolvePinnedAttemptRuntime,
  runtimeQuestion,
  runtimeQuestionConfigs,
  validRuntimeAnswer,
  type AttemptRuntimeDefinition,
  type PublishedAttemptResolver,
} from './attempt-runtime-definition';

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
  | 'TEST_NOT_AVAILABLE'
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
  readonly publishedContent?: PublishedAttemptResolver;
}

export interface StartAnonymousAttemptCommand {
  readonly genderPreference?: GenderPreference;
  readonly anonymousIdentityId: string;
  readonly testSlug?: string;
}

export type AttemptPrincipal =
  | { readonly kind: 'anonymous'; readonly anonymousIdentityId: string }
  | { readonly kind: 'user'; readonly userId: string };

export interface StartAttemptCommand {
  readonly genderPreference?: GenderPreference;
  readonly principal: AttemptPrincipal;
  readonly testSlug?: string;
}

export interface SaveAnonymousAnswerCommand {
  readonly response?: TypedResponse;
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
  readonly response?: TypedResponse;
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
    command: StartAnonymousAttemptCommand,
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

async function retryCurrentPublicationRace<T>(
  enabled: boolean,
  operation: () => Promise<T>,
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (
      !enabled ||
      !(error instanceof AnonymousAttemptApplicationError) ||
      error.code !== 'TEST_NOT_AVAILABLE'
    ) {
      throw error;
    }
    // A publication may have advanced after the current tuple was resolved but before the
    // database binding guard ran. One fresh transaction adopts the new current tuple; a truly
    // offline test deterministically fails again without weakening the guard.
    return operation();
  }
}

async function repositoryOperation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof AnonymousAttemptApplicationError) throw error;
    if (error instanceof CloudIdentityContractError && error.code === 'PUBLICATION_NOT_CURRENT') {
      return applicationFailure(
        'TEST_NOT_AVAILABLE',
        'The requested test is no longer available for a new Attempt',
      );
    }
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

async function publishedOperation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof AnonymousAttemptApplicationError) throw error;
    if (error instanceof StudioRepositoryError) {
      return applicationFailure(
        'PERSISTENCE_UNAVAILABLE',
        'Published content is temporarily unavailable',
      );
    }
    throw error;
  }
}

async function resolvePublishedVersion(
  attempt: TestAttempt,
  resolver?: PublishedAttemptResolver,
): Promise<AttemptRuntimeDefinition> {
  const publication = await publishedOperation(() =>
    resolvePinnedAttemptRuntime(attempt, resolver),
  );
  if (!publication) {
    applicationFailure(
      'PUBLISHED_VERSION_UNRESOLVABLE',
      'The attempt does not resolve to its pinned immutable publication tuple',
    );
  }
  return publication;
}

async function resolveCurrentPublishedVersion(
  testSlug: string,
  resolver?: PublishedAttemptResolver,
): Promise<AttemptRuntimeDefinition> {
  const publication = await publishedOperation(() =>
    resolveCurrentAttemptRuntime(testSlug, resolver),
  );
  if (!publication) {
    applicationFailure('TEST_NOT_AVAILABLE', 'The requested test is not currently available');
  }
  return publication;
}

function answerSetDigest(attempt: TestAttempt, answers: readonly Answer[]): string {
  const canonicalAnswerSet = {
    testVersion: attempt.testVersion,
    answers: answers.map(({ questionId, optionId, response, presentationSnapshot }) => ({
      questionId,
      optionId,
      ...(response ? { response, presentationSnapshot } : {}),
    })),
  };
  const serialized = answers.some((answer) => answer.response)
    ? JSON.stringify(canonicalAnswerSet, (_key, value: unknown) =>
        value && typeof value === 'object' && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
          : value,
      )
    : JSON.stringify(canonicalAnswerSet);
  return `sha256:${createHash('sha256').update(serialized).digest('hex')}`;
}

function mapResultSnapshot(
  attempt: TestAttempt,
  answers: readonly Answer[],
  score: ScoreResult,
  definition: AttemptRuntimeDefinition,
  snapshotId: string,
  createdAt: Instant,
  experience?: ResultExperienceSnapshot,
): ResultSnapshot {
  const selectedId = experience?.selectedPrimaryCharacterId ?? score.finalCharacterId;
  const selectedMatch = score.topMatches.find((match) => match.characterId === selectedId);
  const character = definition.identities.find((candidate) => candidate.id === selectedId);
  if (!character || !selectedMatch || score.topMatches[0]?.characterId !== score.finalCharacterId) {
    return applicationFailure(
      'INVALID_ENGINE_RESULT',
      'Engine result did not resolve to the pinned published result content',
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
    finalCharacterId: selectedId,
    matchScore: selectedMatch.similarity,
    resultContentSnapshot: {
      schemaVersion: RESULT_SNAPSHOT_SCHEMA_VERSION,
      locale: attempt.locale,
      characterId: character.id,
      displayName: character.displayName,
      fourKeywords: character.fourKeywords,
      oneLineResult: character.oneLineResult,
      threeReasons: experience
        ? experience.matchEvidence.map((entry) => entry.explanation)
        : character.threeReasons,
      ...(experience ? { experience } : {}),
      ...(definition.publicationId
        ? {
            worldId: definition.world.id,
            worldSlug: definition.world.slug,
            worldName: definition.world.name,
            testId: definition.test.id,
            testSlug: definition.test.slug,
            testName: definition.test.name,
            publicationId: definition.publicationId,
            publicationVersion: definition.publicationVersion,
            characterTitle: character.shortTitle,
            shareLine: character.shareLine,
            portraitAsset: character.portraitAsset,
          }
        : {}),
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
    definition: AttemptRuntimeDefinition,
    preference?: GenderPreference,
  ): Promise<TestAttempt> {
    const genderPreference = genderPreferenceSchema.parse(preference ?? 'unrestricted');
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
    const startedAt = dependencies.now();
    const attemptId = dependencies.nextId('testAttempt');
    const attempt = await repositoryOperation(() =>
      repositories.testAttempts.create({
        id: attemptId,
        ...(definition.experience ? { genderPreference } : {}),
        worldId: definition.world.id,
        testId: definition.test.id,
        testVersion: definition.testVersionId,
        modelVersion: definition.modelVersionId,
        resultTemplateVersion: definition.resultTemplateVersionId,
        ...ownership,
        ownershipClaimId: null,
        status: 'in_progress',
        locale: definition.test.locale,
        startedAt,
        completedAt: null,
      }),
    );
    const binding = publicationBindingForAttempt(definition, attemptId, startedAt);
    if (binding) {
      await repositoryOperation(() => repositories.attemptPublicationBindings.create(binding));
    }
    return attempt;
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
    return [...attempts].sort((left, right) => {
      if (preferInProgress) {
        if (left.status === 'in_progress' && right.status !== 'in_progress') return -1;
        if (right.status === 'in_progress' && left.status !== 'in_progress') return 1;
      }
      return left.startedAt === right.startedAt
        ? right.id.localeCompare(left.id)
        : right.startedAt.localeCompare(left.startedAt);
    })[0];
  }

  async function attemptsForSlug(
    attempts: readonly TestAttempt[],
    testSlug: string,
  ): Promise<readonly TestAttempt[]> {
    const resolved = await Promise.all(
      attempts.map(async (attempt) => ({
        attempt,
        definition: await resolvePublishedVersion(attempt, dependencies.publishedContent).catch(
          (error: unknown) => {
            if (
              error instanceof AnonymousAttemptApplicationError &&
              error.code === 'PUBLISHED_VERSION_UNRESOLVABLE'
            ) {
              return undefined;
            }
            throw error;
          },
        ),
      })),
    );
    return resolved
      .filter((entry) => entry.definition?.test.slug === testSlug)
      .map((entry) => entry.attempt);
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
    const [answers, snapshots, definition] = await Promise.all([
      readAnswers(repositories, attempt.id),
      repositoryOperation(() => repositories.resultSnapshots.findByAttemptId(attempt.id)),
      resolvePublishedVersion(attempt, dependencies.publishedContent),
    ]);
    const canonicalSnapshot = snapshots.find(
      (snapshot) => snapshot.supersedesResultSnapshotId === null,
    );
    const orderedAnswers = orderedCompleteRuntimeAnswers(definition, answers);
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
    testSlug: string,
    preference?: GenderPreference,
  ): Promise<TestAttempt> {
    await requireActivePrincipal(repositories, principal, true);
    const attempts = await attemptsForSlug(
      await findOwnedAttempts(repositories, principal, true),
      testSlug,
    );
    const inProgress = newestAttempt(
      attempts.filter((attempt) => attempt.status === 'in_progress'),
      false,
    );
    if (inProgress) return inProgress;
    const definition = await resolveCurrentPublishedVersion(
      testSlug,
      dependencies.publishedContent,
    );
    return createAttempt(repositories, principal, definition, preference);
  }

  async function findCurrentWithin(
    repositories: CloudIdentityRepositories,
    principal: AttemptPrincipal,
    testSlug: string,
  ): Promise<AnonymousAttemptWithAnswers | null> {
    await requireActivePrincipal(repositories, principal);
    const current = newestAttempt(
      await attemptsForSlug(await findOwnedAttempts(repositories, principal), testSlug),
      true,
    );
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
    const definition = await resolvePublishedVersion(attempt, dependencies.publishedContent);

    const question = runtimeQuestion(definition, command.questionId);
    if (!question) {
      applicationFailure('INVALID_QUESTION', 'Question is not part of the pinned published test');
    }
    if (
      (command.response && !typedResponseSchema.safeParse(command.response).success) ||
      !validRuntimeAnswer(definition, command)
    ) {
      applicationFailure('INVALID_OPTION', 'Option is not valid for the supplied question');
    }

    const currentAnswers = await readAnswers(repositories, attempt.id);
    let extension: Pick<Answer, 'response' | 'presentationSnapshot'> = {};
    if (definition.experience) {
      const response = command.response ?? {
        type: question.type as 'single-choice' | 'binary' | 'image-choice',
        optionId: command.optionId,
      };
      try {
        extension = {
          response,
          presentationSnapshot: presentationForAnswer(definition, currentAnswers, {
            ...command,
            response,
          }),
        };
      } catch {
        applicationFailure(
          'INVALID_QUESTION',
          '连续事件必须按顺序回答，进入下一事件后不能改写过去的决策。',
        );
      }
    }
    const existing = currentAnswers.find((answer) => answer.questionId === command.questionId);
    const answeredAt = dependencies.now();
    if (existing) {
      return repositoryOperation(() =>
        repositories.answers.replaceInProgress(
          attempt.id,
          command.questionId,
          command.optionId,
          answeredAt,
          extension,
        ),
      );
    }
    return repositoryOperation(() =>
      repositories.answers.create({
        id: dependencies.nextId('answer'),
        attemptId: attempt.id,
        questionId: command.questionId,
        optionId: command.optionId,
        ...extension,
        answeredAt,
      }),
    );
  }

  async function getAttemptWithin(
    repositories: CloudIdentityRepositories,
    command: GetAttemptCommand,
  ): Promise<AnonymousAttemptWithAnswers> {
    const attempt = await requireOwnedAttempt(repositories, command.principal, command.attemptId);
    await resolvePublishedVersion(attempt, dependencies.publishedContent);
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
    const publication = await resolvePublishedVersion(attempt, dependencies.publishedContent);
    if (attempt.status === 'completed') {
      return completedResult(repositories, attempt);
    }
    if (attempt.status !== 'in_progress') {
      applicationFailure('ATTEMPT_NOT_IN_PROGRESS', 'Attempt is not available for completion');
    }

    const answers = await readAnswers(repositories, attempt.id);
    for (const answer of answers) {
      const question = runtimeQuestion(publication, answer.questionId);
      if (!question) {
        applicationFailure('INVALID_QUESTION', 'Stored answer has an invalid question');
      }
      if (!validRuntimeAnswer(publication, answer)) {
        applicationFailure('INVALID_OPTION', 'Stored answer has an invalid option');
      }
    }
    const orderedAnswers = orderedCompleteRuntimeAnswers(publication, answers);
    if (!orderedAnswers) {
      applicationFailure('INCOMPLETE_ANSWERS', 'All required questions must be answered once');
    }

    const completedAt = dependencies.now();
    let snapshot: ResultSnapshot;
    try {
      verifyPresentationReplay(publication, orderedAnswers);
      const typed = publication.experience
        ? scoreTypedAttempt(
            publication.engineModel,
            runtimeQuestionConfigs(publication),
            orderedAnswers,
          )
        : undefined;
      const score =
        typed?.score ??
        scoreAttempt({
          model: publication.engineModel,
          answers: orderedAnswers,
          testVersion: attempt.testVersion,
          modelVersion: attempt.modelVersion,
          topN: 5,
        });
      const experience = typed
        ? buildResultExperience(
            publication,
            orderedAnswers,
            score,
            typed.contributions,
            attempt.genderPreference ?? 'unrestricted',
          )
        : undefined;
      snapshot = mapResultSnapshot(
        attempt,
        orderedAnswers,
        score,
        publication,
        dependencies.nextId('resultSnapshot'),
        completedAt,
        experience,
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
        const definition = await resolveCurrentPublishedVersion(
          command.testSlug ?? 'three-kingdoms',
          dependencies.publishedContent,
        );
        return createAttempt(repositories, principal, definition, command.genderPreference);
      });
    },

    async startOrResumeAnonymousAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        startOrResumeWithin(
          repositories,
          {
            kind: 'anonymous',
            anonymousIdentityId: command.anonymousIdentityId,
          },
          command.testSlug ?? 'three-kingdoms',
          command.genderPreference,
        ),
      );
    },

    async findCurrentAnonymousAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        findCurrentWithin(
          repositories,
          {
            kind: 'anonymous',
            anonymousIdentityId: command.anonymousIdentityId,
          },
          command.testSlug ?? 'three-kingdoms',
        ),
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
      return retryCurrentPublicationRace(Boolean(dependencies.publishedContent), () =>
        dependencies.unitOfWork.run((repositories) =>
          startOrResumeWithin(
            repositories,
            command.principal,
            command.testSlug ?? 'three-kingdoms',
            command.genderPreference,
          ),
        ),
      );
    },

    async startAttempt(command) {
      return retryCurrentPublicationRace(Boolean(dependencies.publishedContent), () =>
        dependencies.unitOfWork.run(async (repositories) => {
          await requireActivePrincipal(repositories, command.principal, true);
          const definition = await resolveCurrentPublishedVersion(
            command.testSlug ?? 'three-kingdoms',
            dependencies.publishedContent,
          );
          const active = newestAttempt(
            (await findOwnedAttempts(repositories, command.principal, true)).filter(
              (attempt) =>
                attempt.status === 'in_progress' && attempt.testId === definition.test.id,
            ),
            false,
          );
          if (active) {
            applicationFailure(
              'ATTEMPT_NOT_IN_PROGRESS',
              'Finish the active attempt before starting a retake',
            );
          }
          return createAttempt(
            repositories,
            command.principal,
            definition,
            command.genderPreference,
          );
        }),
      );
    },

    async findCurrentAttempt(command) {
      return dependencies.unitOfWork.run((repositories) =>
        findCurrentWithin(repositories, command.principal, command.testSlug ?? 'three-kingdoms'),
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

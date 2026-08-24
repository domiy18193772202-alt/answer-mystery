import { FORMAL_THREE_KINGDOMS_CONTENT } from '@answer-mystery/application/three-kingdoms';
import type {
  Answer,
  CloudIdentityRepositories,
  ResultSnapshot,
  TestAttempt,
} from '@answer-mystery/domain/cloud-identity';
import { attemptRecordDtoSchema } from '@answer-mystery/schemas';
import type { ServerRuntime } from './runtime';

export type RuntimeAttemptOwner =
  { readonly kind: 'guest'; readonly id: string } | { readonly kind: 'user'; readonly id: string };

export interface RuntimeAttemptRecord {
  readonly attempt: TestAttempt;
  readonly answers: readonly Answer[];
  readonly resultSnapshot: ResultSnapshot | null;
  readonly ownerKind: RuntimeAttemptOwner['kind'];
}

function isPublishedAttempt(attempt: TestAttempt): boolean {
  const versions = FORMAL_THREE_KINGDOMS_CONTENT.versions;
  return (
    attempt.worldId === versions.worldId &&
    attempt.testId === versions.testId &&
    attempt.testVersion === versions.testVersion &&
    attempt.modelVersion === versions.modelVersion &&
    attempt.resultTemplateVersion === versions.resultTemplateVersion
  );
}

function sortedCurrent(attempts: readonly TestAttempt[]): TestAttempt | undefined {
  return [...attempts]
    .filter((attempt) => isPublishedAttempt(attempt) && attempt.status !== 'abandoned')
    .sort((left, right) => {
      if (left.status === 'in_progress' && right.status !== 'in_progress') return -1;
      if (right.status === 'in_progress' && left.status !== 'in_progress') return 1;
      return left.startedAt === right.startedAt
        ? right.id.localeCompare(left.id)
        : right.startedAt.localeCompare(left.startedAt);
    })[0];
}

async function recordFor(
  repositories: CloudIdentityRepositories,
  owner: RuntimeAttemptOwner,
  attempt: TestAttempt,
): Promise<RuntimeAttemptRecord> {
  const [answers, snapshots] = await Promise.all([
    repositories.answers.findByAttemptId(attempt.id),
    repositories.resultSnapshots.findByAttemptId(attempt.id),
  ]);
  const canonical = snapshots.find((snapshot) => snapshot.supersedesResultSnapshotId === null);
  if (attempt.status === 'completed' && !canonical) {
    throw new Error('Completed attempt has no canonical ResultSnapshot');
  }
  return {
    attempt,
    answers,
    resultSnapshot: canonical ?? null,
    ownerKind: owner.kind,
  };
}

export async function readCurrentAttempt(
  runtime: ServerRuntime,
  owner: RuntimeAttemptOwner,
): Promise<RuntimeAttemptRecord | null> {
  return runtime.repositories.unitOfWork.run(async (repositories) => {
    const attempts =
      owner.kind === 'guest'
        ? await repositories.testAttempts.findByAnonymousOwner(owner.id)
        : await repositories.testAttempts.findByUserOwner(owner.id);
    const current = sortedCurrent(attempts);
    return current ? recordFor(repositories, owner, current) : null;
  });
}

export async function readOwnedAttempt(
  runtime: ServerRuntime,
  owner: RuntimeAttemptOwner,
  attemptId: string,
): Promise<RuntimeAttemptRecord | null> {
  return runtime.repositories.unitOfWork.run(async (repositories) => {
    const attempt = await repositories.testAttempts.findById(attemptId);
    const owned =
      attempt &&
      isPublishedAttempt(attempt) &&
      (owner.kind === 'guest'
        ? attempt.anonymousIdentityId === owner.id
        : attempt.userId === owner.id);
    return owned ? recordFor(repositories, owner, attempt) : null;
  });
}

export function attemptRecordDto(record: RuntimeAttemptRecord) {
  const orderedAnswers = FORMAL_THREE_KINGDOMS_CONTENT.test.questions.flatMap((question) => {
    const answer = record.answers.find((candidate) => candidate.questionId === question.questionId);
    return answer ? [{ questionId: answer.questionId, optionId: answer.optionId }] : [];
  });
  const firstUnanswered = FORMAL_THREE_KINGDOMS_CONTENT.test.questions.findIndex(
    (question) => !orderedAnswers.some((answer) => answer.questionId === question.questionId),
  );
  const snapshot = record.resultSnapshot;
  return attemptRecordDtoSchema.parse({
    attemptId: record.attempt.id,
    testId: record.attempt.testId,
    testVersion: record.attempt.testVersion,
    status: record.attempt.status,
    currentQuestionIndex:
      record.attempt.status === 'completed'
        ? FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length - 1
        : firstUnanswered < 0
          ? FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length - 1
          : firstUnanswered,
    answers: orderedAnswers,
    result: snapshot
      ? {
          characterId: snapshot.finalCharacterId,
          displayName: snapshot.resultContentSnapshot.displayName,
          similarity: snapshot.matchScore,
          displaySimilarity: Math.round(snapshot.matchScore * 10) / 10,
          fourKeywords: snapshot.resultContentSnapshot.fourKeywords,
          oneLineResult: snapshot.resultContentSnapshot.oneLineResult,
          threeReasons: snapshot.resultContentSnapshot.threeReasons,
        }
      : null,
    saved: record.ownerKind === 'user',
    claimedFromGuest: record.attempt.ownershipClaimId !== null,
  });
}

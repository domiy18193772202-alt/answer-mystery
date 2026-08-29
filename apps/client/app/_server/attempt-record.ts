import {
  resolvePinnedAttemptRuntime,
  type AttemptPrincipal,
  type AttemptRuntimeDefinition,
} from '@answer-mystery/application';
import type { Answer, ResultSnapshot, TestAttempt } from '@answer-mystery/domain/cloud-identity';
import { attemptRecordDtoSchema } from '@answer-mystery/schemas';
import type { ServerRuntime } from './runtime';

export type RuntimeAttemptOwner =
  { readonly kind: 'guest'; readonly id: string } | { readonly kind: 'user'; readonly id: string };

export interface RuntimeAttemptRecord {
  readonly attempt: TestAttempt;
  readonly answers: readonly Answer[];
  readonly resultSnapshot: ResultSnapshot | null;
  readonly ownerKind: RuntimeAttemptOwner['kind'];
  readonly definition: AttemptRuntimeDefinition;
}

function principalFor(owner: RuntimeAttemptOwner): AttemptPrincipal {
  return owner.kind === 'guest'
    ? { kind: 'anonymous', anonymousIdentityId: owner.id }
    : { kind: 'user', userId: owner.id };
}

async function recordFor(
  runtime: ServerRuntime,
  owner: RuntimeAttemptOwner,
  attempt: TestAttempt,
  answers: readonly Answer[],
): Promise<RuntimeAttemptRecord> {
  const [definition, snapshots] = await Promise.all([
    resolvePinnedAttemptRuntime(attempt, runtime.published ?? undefined),
    runtime.repositories.unitOfWork.run((repositories) =>
      repositories.resultSnapshots.findByAttemptId(attempt.id),
    ),
  ]);
  if (!definition) throw new Error('Attempt has no resolvable immutable publication tuple');
  const canonical = snapshots.find((snapshot) => snapshot.supersedesResultSnapshotId === null);
  if (attempt.status === 'completed' && !canonical) {
    throw new Error('Completed attempt has no canonical ResultSnapshot');
  }
  return {
    attempt,
    answers,
    resultSnapshot: canonical ?? null,
    ownerKind: owner.kind,
    definition,
  };
}

export async function readCurrentAttempt(
  runtime: ServerRuntime,
  owner: RuntimeAttemptOwner,
  testSlug = 'three-kingdoms',
): Promise<RuntimeAttemptRecord | null> {
  const current = await runtime.attempts.findCurrentAttempt({
    principal: principalFor(owner),
    testSlug,
  });
  return current ? recordFor(runtime, owner, current.attempt, current.answers) : null;
}

export async function readOwnedAttempt(
  runtime: ServerRuntime,
  owner: RuntimeAttemptOwner,
  attemptId: string,
): Promise<RuntimeAttemptRecord | null> {
  const current = await runtime.attempts.getAttempt({
    principal: principalFor(owner),
    attemptId,
  });
  return recordFor(runtime, owner, current.attempt, current.answers);
}

export function attemptRecordDto(record: RuntimeAttemptRecord) {
  const orderedAnswers = record.definition.questions.flatMap((question) => {
    const answer = record.answers.find((candidate) => candidate.questionId === question.id);
    return answer
      ? [
          {
            questionId: answer.questionId,
            optionId: answer.optionId,
            ...(answer.response ? { response: answer.response } : {}),
            ...(answer.presentationSnapshot
              ? { presentationSnapshot: answer.presentationSnapshot }
              : {}),
          },
        ]
      : [];
  });
  const firstUnanswered = record.definition.questions.findIndex(
    (question) => !orderedAnswers.some((answer) => answer.questionId === question.id),
  );
  const snapshot = record.resultSnapshot;
  const identity = snapshot
    ? record.definition.identities.find((candidate) => candidate.id === snapshot.finalCharacterId)
    : undefined;
  return attemptRecordDtoSchema.parse({
    attemptId: record.attempt.id,
    ...(record.attempt.genderPreference
      ? { genderPreference: record.attempt.genderPreference }
      : {}),
    worldId: record.definition.world.id,
    worldSlug: record.definition.world.slug,
    worldName: record.definition.world.name,
    testId: record.attempt.testId,
    testSlug: record.definition.test.slug,
    testName: record.definition.test.name,
    testVersion: record.attempt.testVersion,
    publicationVersion: record.definition.publicationVersion,
    questionCount: record.definition.questions.length,
    status: record.attempt.status,
    currentQuestionIndex:
      record.attempt.status === 'completed'
        ? record.definition.questions.length - 1
        : firstUnanswered < 0
          ? record.definition.questions.length - 1
          : firstUnanswered,
    answers: orderedAnswers,
    result: snapshot
      ? {
          characterId: snapshot.finalCharacterId,
          ...(snapshot.resultContentSnapshot.experience
            ? { experience: snapshot.resultContentSnapshot.experience }
            : {}),
          displayName: snapshot.resultContentSnapshot.displayName,
          similarity: snapshot.matchScore,
          displaySimilarity: Math.round(snapshot.matchScore * 10) / 10,
          fourKeywords: snapshot.resultContentSnapshot.fourKeywords,
          oneLineResult: snapshot.resultContentSnapshot.oneLineResult,
          threeReasons: snapshot.resultContentSnapshot.threeReasons,
          characterTitle:
            snapshot.resultContentSnapshot.characterTitle ?? identity?.shortTitle ?? '秘境身份',
          shareLine:
            snapshot.resultContentSnapshot.shareLine ??
            identity?.shareLine ??
            `我在${record.definition.world.name}获得了${snapshot.resultContentSnapshot.displayName}身份。`,
          portraitAsset:
            snapshot.resultContentSnapshot.portraitAsset ?? identity?.portraitAsset ?? null,
        }
      : null,
    saved: record.ownerKind === 'user',
    claimedFromGuest: record.attempt.ownershipClaimId !== null,
  });
}

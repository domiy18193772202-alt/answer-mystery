import { THREE_KINGDOMS_V1_CANDIDATE } from '@answer-mystery/domain/three-kingdoms';
import {
  rankCharacters,
  scoreAttempt,
  type AnswerInput,
  type EngineModel,
} from '@answer-mystery/personality-engine';

export const FORMAL_THREE_KINGDOMS_CONTENT = THREE_KINGDOMS_V1_CANDIDATE;

export const THREE_KINGDOMS_ENGINE_MODEL: EngineModel = {
  modelVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.modelVersion,
  test: {
    testId: FORMAL_THREE_KINGDOMS_CONTENT.versions.testId,
    testVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.testVersion,
    localDimensions: FORMAL_THREE_KINGDOMS_CONTENT.test.localDimensions,
    dimensionWeights: FORMAL_THREE_KINGDOMS_CONTENT.test.dimensionWeights,
    questions: FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map((question) => ({
      questionId: question.questionId,
      required: question.required,
      questionWeight: question.questionWeight,
      options: question.options.map((option) => ({
        optionId: option.optionId,
        weights: option.effects,
      })),
    })),
  },
  characters: FORMAL_THREE_KINGDOMS_CONTENT.characters.map((candidate) => ({
    characterId: candidate.characterId,
    modelVersion: candidate.modelVersion,
    globalVector: candidate.globalVector,
    localVector: candidate.localVector,
  })),
};

export interface ThreeKingdomsGuestResult {
  readonly characterId: string;
  readonly displayName: string;
  readonly similarity: number;
  readonly displaySimilarity: number;
  readonly fourKeywords: readonly string[];
  readonly oneLineResult: string;
  readonly threeReasons: readonly string[];
}

export interface ThreeKingdomsAnswerRecordItem {
  readonly questionId: string;
  readonly question: string;
  readonly code: string;
  readonly option: string;
}

const questionById = new Map(
  FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map((question) => [question.questionId, question]),
);

export function isFormalThreeKingdomsAnswer(answer: unknown): answer is AnswerInput {
  if (typeof answer !== 'object' || answer === null) return false;

  const value = answer as Partial<AnswerInput>;
  if (typeof value.questionId !== 'string' || typeof value.optionId !== 'string') return false;

  const question = questionById.get(value.questionId);
  return Boolean(question?.options.some((option) => option.optionId === value.optionId));
}

function orderCompleteAnswers(answers: readonly AnswerInput[]): readonly AnswerInput[] | null {
  if (answers.length !== FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length) return null;

  const answerByQuestion = new Map<string, AnswerInput>();
  for (const answer of answers) {
    if (answerByQuestion.has(answer.questionId) || !isFormalThreeKingdomsAnswer(answer))
      return null;
    answerByQuestion.set(answer.questionId, answer);
  }

  const ordered = FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map((question) =>
    answerByQuestion.get(question.questionId),
  );
  return ordered.every((answer): answer is AnswerInput => answer !== undefined) ? ordered : null;
}

export function calculateThreeKingdomsResult(
  answers: readonly AnswerInput[],
): ThreeKingdomsGuestResult | null {
  const orderedAnswers = orderCompleteAnswers(answers);
  if (!orderedAnswers) return null;

  try {
    const score = scoreAttempt({
      model: THREE_KINGDOMS_ENGINE_MODEL,
      answers: orderedAnswers,
      testVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.testVersion,
      modelVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.modelVersion,
      topN: 5,
    });
    const ranking = rankCharacters({
      model: THREE_KINGDOMS_ENGINE_MODEL,
      vector: {
        globalVector: score.globalVector,
        localVector: score.localVector,
      },
      topN: 5,
    });
    const top1 = ranking[0];
    const candidate = FORMAL_THREE_KINGDOMS_CONTENT.characters.find(
      (character) => character.characterId === top1?.characterId,
    );

    if (!top1 || !candidate || score.finalCharacterId !== top1.characterId) return null;

    return {
      characterId: top1.characterId,
      displayName: candidate.displayName,
      similarity: top1.similarity,
      displaySimilarity: Math.round(top1.similarity * 10) / 10,
      fourKeywords: candidate.basicResult.fourKeywords,
      oneLineResult: candidate.basicResult.oneLineResult,
      threeReasons: candidate.basicResult.threeReasons,
    };
  } catch {
    return null;
  }
}

export function buildThreeKingdomsAnswerRecord(
  answers: readonly AnswerInput[],
): readonly ThreeKingdomsAnswerRecordItem[] {
  const orderedAnswers = orderCompleteAnswers(answers);
  if (!orderedAnswers) return [];

  return FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map((question, index) => {
    const option = question.options.find(
      (candidate) => candidate.optionId === orderedAnswers[index].optionId,
    );

    return {
      questionId: question.questionId,
      question: question.prompt,
      code: orderedAnswers[index].optionId.slice(-1).toUpperCase(),
      option: option?.text ?? '',
    };
  });
}

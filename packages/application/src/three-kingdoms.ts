import { THREE_KINGDOMS_V1_CANDIDATE } from '@answer-mystery/domain/three-kingdoms';
import type { AnswerInput, EngineModel } from '@answer-mystery/personality-engine';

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

export type PublishedThreeKingdomsQuestion =
  (typeof FORMAL_THREE_KINGDOMS_CONTENT.test.questions)[number];
export type PublishedThreeKingdomsCharacter =
  (typeof FORMAL_THREE_KINGDOMS_CONTENT.characters)[number];

const questionById = new Map(
  FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map((question) => [question.questionId, question]),
);
const characterById = new Map(
  FORMAL_THREE_KINGDOMS_CONTENT.characters.map((character) => [character.characterId, character]),
);

export function findPublishedThreeKingdomsQuestion(
  questionId: string,
): PublishedThreeKingdomsQuestion | undefined {
  return questionById.get(questionId);
}

export function findPublishedThreeKingdomsCharacter(
  characterId: string,
): PublishedThreeKingdomsCharacter | undefined {
  return characterById.get(characterId);
}

export function isPublishedThreeKingdomsAnswer(answer: unknown): answer is AnswerInput {
  if (typeof answer !== 'object' || answer === null) return false;

  const value = answer as Partial<AnswerInput>;
  if (typeof value.questionId !== 'string' || typeof value.optionId !== 'string') return false;

  const question = questionById.get(value.questionId);
  return Boolean(question?.options.some((option) => option.optionId === value.optionId));
}

export function orderCompletePublishedThreeKingdomsAnswers<T extends AnswerInput>(
  answers: readonly T[],
): readonly T[] | null {
  if (answers.length !== FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length) return null;

  const answerByQuestion = new Map<string, T>();
  for (const answer of answers) {
    if (answerByQuestion.has(answer.questionId) || !isPublishedThreeKingdomsAnswer(answer)) {
      return null;
    }
    answerByQuestion.set(answer.questionId, answer);
  }

  const ordered = FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map((question) =>
    answerByQuestion.get(question.questionId),
  );
  return ordered.every((answer): answer is T => answer !== undefined) ? ordered : null;
}

export interface ThreeKingdomsPublishedVersionReference {
  readonly worldId: string;
  readonly testId: string;
  readonly testVersion: string;
  readonly modelVersion: string;
  readonly resultTemplateVersion: string;
}

export const THREE_KINGDOMS_V1_PUBLICATION = {
  content: FORMAL_THREE_KINGDOMS_CONTENT,
  engineModel: THREE_KINGDOMS_ENGINE_MODEL,
} as const;

export function resolvePublishedThreeKingdomsV1(
  reference: ThreeKingdomsPublishedVersionReference,
): typeof THREE_KINGDOMS_V1_PUBLICATION | undefined {
  const versions = FORMAL_THREE_KINGDOMS_CONTENT.versions;
  const matches =
    reference.worldId === versions.worldId &&
    reference.testId === versions.testId &&
    reference.testVersion === versions.testVersion &&
    reference.modelVersion === versions.modelVersion &&
    reference.resultTemplateVersion === versions.resultTemplateVersion;
  return matches ? THREE_KINGDOMS_V1_PUBLICATION : undefined;
}

import {
  FORMAL_THREE_KINGDOMS_CONTENT as SHARED_THREE_KINGDOMS_CONTENT,
  isPublishedThreeKingdomsAnswer,
  orderCompletePublishedThreeKingdomsAnswers,
} from '@answer-mystery/application/three-kingdoms';

export const FORMAL_THREE_KINGDOMS_CONTENT = SHARED_THREE_KINGDOMS_CONTENT;

export interface ThreeKingdomsAnswerInput {
  readonly questionId: string;
  readonly optionId: string;
}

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

export function isFormalThreeKingdomsAnswer(answer: unknown): answer is ThreeKingdomsAnswerInput {
  return isPublishedThreeKingdomsAnswer(answer);
}

function orderCompleteAnswers(
  answers: readonly ThreeKingdomsAnswerInput[],
): readonly ThreeKingdomsAnswerInput[] | null {
  return orderCompletePublishedThreeKingdomsAnswers(answers);
}

export function buildThreeKingdomsAnswerRecord(
  answers: readonly ThreeKingdomsAnswerInput[],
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

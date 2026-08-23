import type { AnswerInput } from '@answer-mystery/personality-engine';
import {
  FORMAL_THREE_KINGDOMS_CONTENT,
  isFormalThreeKingdomsAnswer,
} from './three-kingdoms-integration';

export const THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY =
  'answer-mystery:guest-attempt:three-kingdoms:v1';

export interface GuestAttempt {
  readonly testId: string;
  readonly testVersion: string;
  readonly currentQuestionIndex: number;
  readonly answers: readonly AnswerInput[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasValidAnswers(value: unknown): value is readonly AnswerInput[] {
  if (!Array.isArray(value) || value.length > FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length) {
    return false;
  }

  const questionIds = new Set<string>();
  for (const answer of value) {
    if (!isFormalThreeKingdomsAnswer(answer) || questionIds.has(answer.questionId)) return false;
    questionIds.add(answer.questionId);
  }
  return true;
}

function isGuestAttempt(value: unknown): value is GuestAttempt {
  if (!isRecord(value)) return false;

  return (
    value.testId === FORMAL_THREE_KINGDOMS_CONTENT.versions.testId &&
    value.testVersion === FORMAL_THREE_KINGDOMS_CONTENT.versions.testVersion &&
    Number.isInteger(value.currentQuestionIndex) &&
    Number(value.currentQuestionIndex) >= 0 &&
    Number(value.currentQuestionIndex) < FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length &&
    hasValidAnswers(value.answers)
  );
}

export function createGuestAttempt(): GuestAttempt {
  return {
    testId: FORMAL_THREE_KINGDOMS_CONTENT.versions.testId,
    testVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.testVersion,
    currentQuestionIndex: 0,
    answers: [],
  };
}

export function guestAnswerForQuestion(
  answers: readonly AnswerInput[],
  questionId: string,
): AnswerInput | undefined {
  return answers.find((answer) => answer.questionId === questionId);
}

export function updateGuestAttemptAnswer(
  attempt: GuestAttempt,
  questionId: string,
  optionId: string,
): GuestAttempt | null {
  const nextAnswer = { questionId, optionId };
  if (!isGuestAttempt(attempt) || !isFormalThreeKingdomsAnswer(nextAnswer)) return null;

  const existing = guestAnswerForQuestion(attempt.answers, questionId);
  if (existing?.optionId === optionId) return attempt;

  return {
    ...attempt,
    answers: [...attempt.answers.filter((answer) => answer.questionId !== questionId), nextAnswer],
  };
}

export function setGuestAttemptQuestion(
  attempt: GuestAttempt,
  currentQuestionIndex: number,
): GuestAttempt | null {
  if (
    !isGuestAttempt(attempt) ||
    !Number.isInteger(currentQuestionIndex) ||
    currentQuestionIndex < 0 ||
    currentQuestionIndex >= FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length
  ) {
    return null;
  }

  return currentQuestionIndex === attempt.currentQuestionIndex
    ? attempt
    : { ...attempt, currentQuestionIndex };
}

export function isCompleteGuestAttempt(attempt: GuestAttempt): boolean {
  if (!isGuestAttempt(attempt)) return false;
  if (attempt.answers.length !== FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length) return false;

  const answeredQuestionIds = new Set(attempt.answers.map((answer) => answer.questionId));
  return FORMAL_THREE_KINGDOMS_CONTENT.test.questions.every((question) =>
    answeredQuestionIds.has(question.questionId),
  );
}

export function serializeGuestAttempt(attempt: GuestAttempt): string {
  return JSON.stringify(isGuestAttempt(attempt) ? attempt : createGuestAttempt());
}

export function restoreGuestAttempt(serialized: string | null): GuestAttempt | null {
  if (!serialized) return null;

  try {
    const value: unknown = JSON.parse(serialized);
    if (!isGuestAttempt(value)) return null;
    return {
      testId: value.testId,
      testVersion: value.testVersion,
      currentQuestionIndex: value.currentQuestionIndex,
      answers: value.answers.map((answer) => ({ ...answer })),
    };
  } catch {
    return null;
  }
}

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createGuestAttempt,
  guestAnswerForQuestion,
  isCompleteGuestAttempt,
  restoreGuestAttempt,
  serializeGuestAttempt,
  setGuestAttemptQuestion,
  THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY,
  updateGuestAttemptAnswer,
  type GuestAttempt,
} from './guest-attempt';
import {
  calculateThreeKingdomsResult,
  FORMAL_THREE_KINGDOMS_CONTENT,
} from './three-kingdoms-integration';

export function useThreeKingdomsGuestAttempt() {
  const [attempt, setAttempt] = useState<GuestAttempt>(createGuestAttempt);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let restored: GuestAttempt | null = null;
    try {
      restored = restoreGuestAttempt(
        window.sessionStorage.getItem(THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY),
      );
      if (!restored) window.sessionStorage.removeItem(THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY);
    } catch {
      // The quiz falls back to its fresh in-memory attempt.
    }

    const restoredAttempt = restored;
    window.queueMicrotask(() => {
      if (cancelled) return;
      if (restoredAttempt) setAttempt(restoredAttempt);
      setReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;

    try {
      window.sessionStorage.setItem(
        THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY,
        serializeGuestAttempt(attempt),
      );
    } catch {
      // The quiz remains usable in memory when browser storage is unavailable.
    }
  }, [attempt, ready]);

  const result = useMemo(
    () => (isCompleteGuestAttempt(attempt) ? calculateThreeKingdomsResult(attempt.answers) : null),
    [attempt],
  );

  const begin = useCallback(() => {
    if (!isCompleteGuestAttempt(attempt)) return attempt.currentQuestionIndex;

    const next = createGuestAttempt();
    setAttempt(next);
    return next.currentQuestionIndex;
  }, [attempt]);

  const selectCurrentAnswer = useCallback((optionId: string) => {
    setAttempt((current) => {
      const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[current.currentQuestionIndex];
      return updateGuestAttemptAnswer(current, question.questionId, optionId) ?? current;
    });
  }, []);

  const moveToQuestion = useCallback((index: number) => {
    setAttempt((current) => setGuestAttemptQuestion(current, index) ?? current);
  }, []);

  const currentQuestion =
    FORMAL_THREE_KINGDOMS_CONTENT.test.questions[attempt.currentQuestionIndex];
  const selectedOptionId = guestAnswerForQuestion(
    attempt.answers,
    currentQuestion.questionId,
  )?.optionId;

  return {
    attempt,
    begin,
    currentQuestion,
    moveToQuestion,
    ready,
    result,
    selectCurrentAnswer,
    selectedOptionId,
  };
}

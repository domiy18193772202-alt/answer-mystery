'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createGuestAttempt,
  guestAnswerForQuestion,
  restoreGuestAttempt,
  serializeGuestAttempt,
  setGuestAttemptQuestion,
  THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY,
  updateGuestAttemptAnswer,
  type GuestAttempt,
} from './guest-attempt';
import {
  FORMAL_THREE_KINGDOMS_CONTENT,
  isFormalThreeKingdomsAnswer,
  type ThreeKingdomsGuestResult,
} from './three-kingdoms-integration';

type AttemptStatus = 'in_progress' | 'completed';
type RuntimeErrorKind = 'load' | 'session' | 'save' | 'complete' | 'claim';

interface RuntimeErrorState {
  readonly kind: RuntimeErrorKind;
  readonly message: string;
}

interface ServerAttemptPayload {
  readonly attemptId: string;
  readonly testId: string;
  readonly testVersion: string;
  readonly status: AttemptStatus;
  readonly currentQuestionIndex: number;
  readonly answers: GuestAttempt['answers'];
  readonly result: ThreeKingdomsGuestResult | null;
  readonly saved: boolean;
  readonly claimedFromGuest: boolean;
}

class ClientApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = 'ClientApiError';
    this.status = status;
    this.code = code;
  }
}

const RATE_LIMIT_CLIENT_SUBJECT_STORAGE_KEY = 'answer-mystery:rate-limit-client-subject:v1';
let fallbackRateLimitClientSubject: string | null = null;

function createRateLimitClientSubject(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
}

function nonProductionRateLimitClientSubject(): string | null {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return null;
  try {
    const stored = window.sessionStorage.getItem(RATE_LIMIT_CLIENT_SUBJECT_STORAGE_KEY);
    if (stored && /^[A-Za-z0-9._:-]{16,128}$/.test(stored)) return stored;
    const created = createRateLimitClientSubject();
    window.sessionStorage.setItem(RATE_LIMIT_CLIENT_SUBJECT_STORAGE_KEY, created);
    return created;
  } catch {
    fallbackRateLimitClientSubject ??= createRateLimitClientSubject();
    return fallbackRateLimitClientSubject;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isGuestResult(value: unknown): value is ThreeKingdomsGuestResult {
  if (!isRecord(value)) return false;
  return (
    typeof value.characterId === 'string' &&
    typeof value.displayName === 'string' &&
    typeof value.similarity === 'number' &&
    typeof value.displaySimilarity === 'number' &&
    Array.isArray(value.fourKeywords) &&
    value.fourKeywords.length === 4 &&
    value.fourKeywords.every((item) => typeof item === 'string') &&
    typeof value.oneLineResult === 'string' &&
    Array.isArray(value.threeReasons) &&
    value.threeReasons.length === 3 &&
    value.threeReasons.every((item) => typeof item === 'string')
  );
}

function parseServerAttempt(value: unknown): ServerAttemptPayload | null {
  if (!isRecord(value) || !isRecord(value.attempt)) return null;
  const attempt = value.attempt;
  if (
    typeof attempt.attemptId !== 'string' ||
    attempt.testId !== FORMAL_THREE_KINGDOMS_CONTENT.versions.testId ||
    attempt.testVersion !== FORMAL_THREE_KINGDOMS_CONTENT.versions.testVersion ||
    (attempt.status !== 'in_progress' && attempt.status !== 'completed') ||
    !Number.isInteger(attempt.currentQuestionIndex) ||
    Number(attempt.currentQuestionIndex) < 0 ||
    Number(attempt.currentQuestionIndex) >= FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length ||
    !Array.isArray(attempt.answers) ||
    attempt.answers.length > FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length ||
    !attempt.answers.every(isFormalThreeKingdomsAnswer) ||
    typeof attempt.saved !== 'boolean' ||
    typeof attempt.claimedFromGuest !== 'boolean'
  ) {
    return null;
  }
  const questionIds = new Set(
    attempt.answers.map((answer) => (answer as { questionId: string }).questionId),
  );
  if (questionIds.size !== attempt.answers.length) return null;
  if (attempt.result !== null && !isGuestResult(attempt.result)) return null;
  if (attempt.status === 'completed' && attempt.result === null) return null;

  return {
    attemptId: attempt.attemptId,
    testId: attempt.testId,
    testVersion: attempt.testVersion,
    status: attempt.status,
    currentQuestionIndex: Number(attempt.currentQuestionIndex),
    answers: attempt.answers,
    result: attempt.result,
    saved: attempt.saved,
    claimedFromGuest: attempt.claimedFromGuest,
  };
}

async function apiRequest(path: string, init?: RequestInit): Promise<unknown> {
  const rateLimitClientSubject = nonProductionRateLimitClientSubject();
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(rateLimitClientSubject
        ? { 'X-Answer-Mystery-Client-Subject': rateLimitClientSubject }
        : {}),
      ...init?.headers,
    },
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // A non-JSON response is treated as an unavailable server boundary.
  }
  if (!response.ok) {
    const code = isRecord(body) && typeof body.error === 'string' ? body.error : 'server_error';
    throw new ClientApiError(response.status, code);
  }
  return body;
}

function cacheFromServer(server: ServerAttemptPayload, local?: GuestAttempt | null): GuestAttempt {
  const canKeepLocalQuestion =
    server.status === 'in_progress' && local?.serverAttemptId === server.attemptId;
  return {
    serverAttemptId: server.attemptId,
    testId: server.testId,
    testVersion: server.testVersion,
    currentQuestionIndex: canKeepLocalQuestion
      ? local.currentQuestionIndex
      : server.currentQuestionIndex,
    answers: server.answers.map((answer) => ({ ...answer })),
  };
}

function messageFor(error: unknown, operation: RuntimeErrorKind): string {
  if (error instanceof ClientApiError) {
    if (error.code === 'guest_session_unavailable') {
      return '访客会话已失效。请再次点击开始，重新进入秘境。';
    }
    if (error.code === 'attempt_state_conflict') {
      return operation === 'complete'
        ? '十二道选择尚未完整保存，请返回检查后重试。'
        : '本次探索已经结束，不能再修改答案。';
    }
    if (error.code === 'claim_retryable' || error.status >= 500) {
      return '当前操作暂时没有完成；可以安全重试。';
    }
    if (error.code === 'claim_unavailable') {
      return '这次保存无法完成；当前访客记录可能已被处理。';
    }
  }
  if (operation === 'save') return '这个选择尚未保存，请重试后再继续。';
  if (operation === 'claim') return '保存未完成，请留在当前页面重试。';
  if (operation === 'load') return '暂时无法读取本次探索进度，请稍后刷新重试。';
  return '秘境暂时不可用，请重试。';
}

export function useThreeKingdomsGuestAttempt() {
  const [attempt, setAttempt] = useState<GuestAttempt>(createGuestAttempt);
  const [serverStatus, setServerStatus] = useState<AttemptStatus | 'none'>('none');
  const [result, setResult] = useState<ThreeKingdomsGuestResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [claimedFromGuest, setClaimedFromGuest] = useState(false);
  const [ready, setReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [pendingSaves, setPendingSaves] = useState(0);
  const [completing, setCompleting] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [runtimeError, setRuntimeError] = useState<RuntimeErrorState | null>(null);
  const attemptIdRef = useRef<string | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const lastFailedAnswerRef = useRef<{ questionId: string; optionId: string } | null>(null);
  const claimIdempotencyKeyRef = useRef<string | null>(null);

  const applyServerAttempt = useCallback(
    (server: ServerAttemptPayload, local?: GuestAttempt | null) => {
      attemptIdRef.current = server.attemptId;
      setAttempt(cacheFromServer(server, local));
      setServerStatus(server.status);
      setResult(server.result);
      setSaved(server.saved);
      setClaimedFromGuest(server.claimedFromGuest);
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    let restored: GuestAttempt | null = null;
    try {
      restored = restoreGuestAttempt(
        window.sessionStorage.getItem(THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY),
      );
      if (!restored) window.sessionStorage.removeItem(THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY);
    } catch {
      // The server remains authoritative when browser storage is unavailable.
    }

    void (async () => {
      try {
        const body = await apiRequest('/api/attempt/current');
        const server = parseServerAttempt(body);
        if (cancelled) return;
        if (server) {
          applyServerAttempt(server, restored);
        } else if (isRecord(body) && body.attempt === null) {
          if (restored?.serverAttemptId) {
            try {
              window.sessionStorage.removeItem(THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY);
            } catch {
              // Ignore unavailable browser storage.
            }
          } else if (restored) {
            setAttempt(restored);
          }
        } else {
          throw new Error('Invalid attempt response');
        }
      } catch (error) {
        if (cancelled) return;
        setRuntimeError({ kind: 'load', message: messageFor(error, 'load') });
      } finally {
        if (!cancelled) setReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [applyServerAttempt]);

  useEffect(() => {
    if (!ready) return;
    try {
      window.sessionStorage.setItem(
        THREE_KINGDOMS_GUEST_ATTEMPT_STORAGE_KEY,
        serializeGuestAttempt(attempt),
      );
    } catch {
      // sessionStorage is an optional optimistic UX cache only.
    }
  }, [attempt, ready]);

  const ensureSession = useCallback(async () => {
    await apiRequest('/api/guest/session', { method: 'POST', body: '{}' });
  }, []);

  const startServerAttempt = useCallback(
    async (retake = false) => {
      const requestStart = () =>
        apiRequest('/api/attempt/start', {
          method: 'POST',
          body: retake ? '{"retake":true}' : '{}',
        });
      let body: unknown;
      try {
        body = await requestStart();
      } catch (error) {
        if (!(error instanceof ClientApiError) || error.status !== 401) throw error;
        await ensureSession();
        body = await requestStart();
      }
      const server = parseServerAttempt(body);
      if (!server) throw new Error('Invalid start response');
      applyServerAttempt(server);
      return server;
    },
    [applyServerAttempt, ensureSession],
  );

  const begin = useCallback(async () => {
    setStarting(true);
    setRuntimeError(null);
    try {
      const server = await startServerAttempt();
      return server.currentQuestionIndex;
    } catch (error) {
      setRuntimeError({ kind: 'session', message: messageFor(error, 'session') });
      return null;
    } finally {
      setStarting(false);
    }
  }, [startServerAttempt]);

  const persistAnswer = useCallback(
    async (questionId: string, optionId: string) => {
      try {
        let attemptId = attemptIdRef.current;
        if (!attemptId) {
          const server = await startServerAttempt();
          attemptId = server.attemptId;
        }
        const body = await apiRequest('/api/attempt/answer', {
          method: 'PUT',
          body: JSON.stringify({ attemptId, questionId, optionId }),
        });
        const server = parseServerAttempt(body);
        if (!server) throw new Error('Invalid answer response');
        lastFailedAnswerRef.current = null;
        setRuntimeError((current) => (current?.kind === 'save' ? null : current));
        attemptIdRef.current = server.attemptId;
        setAttempt((current) => cacheFromServer(server, current));
        setServerStatus(server.status);
        setResult(server.result);
        setSaved(server.saved);
        setClaimedFromGuest(server.claimedFromGuest);
      } catch (error) {
        lastFailedAnswerRef.current = { questionId, optionId };
        setRuntimeError({ kind: 'save', message: messageFor(error, 'save') });
      } finally {
        setPendingSaves((count) => Math.max(0, count - 1));
      }
    },
    [startServerAttempt],
  );

  const selectCurrentAnswer = useCallback(
    (optionId: string) => {
      const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[attempt.currentQuestionIndex];
      setAttempt(
        (current) => updateGuestAttemptAnswer(current, question.questionId, optionId) ?? current,
      );
      setPendingSaves((count) => count + 1);
      saveChainRef.current = saveChainRef.current
        .catch(() => undefined)
        .then(() => persistAnswer(question.questionId, optionId));
    },
    [attempt.currentQuestionIndex, persistAnswer],
  );

  const retryAnswer = useCallback(() => {
    const failed = lastFailedAnswerRef.current;
    if (!failed) return;
    setPendingSaves((count) => count + 1);
    saveChainRef.current = saveChainRef.current
      .catch(() => undefined)
      .then(() => persistAnswer(failed.questionId, failed.optionId));
  }, [persistAnswer]);

  const moveToQuestion = useCallback((index: number) => {
    setAttempt((current) => setGuestAttemptQuestion(current, index) ?? current);
  }, []);

  const complete = useCallback(async () => {
    setCompleting(true);
    setRuntimeError(null);
    try {
      await saveChainRef.current;
      if (lastFailedAnswerRef.current) return false;
      const attemptId = attemptIdRef.current;
      if (!attemptId) throw new Error('No server attempt');
      const body = await apiRequest('/api/attempt/complete', {
        method: 'POST',
        body: JSON.stringify({ attemptId }),
      });
      const server = parseServerAttempt(body);
      if (!server?.result || server.status !== 'completed') {
        throw new Error('Invalid completion response');
      }
      applyServerAttempt(server, attempt);
      return true;
    } catch (error) {
      setRuntimeError({ kind: 'complete', message: messageFor(error, 'complete') });
      return false;
    } finally {
      setCompleting(false);
    }
  }, [applyServerAttempt, attempt]);

  const saveToMystery = useCallback(async () => {
    setClaiming(true);
    setRuntimeError(null);
    try {
      await apiRequest('/api/mock-auth/register', { method: 'POST', body: '{}' });
      claimIdempotencyKeyRef.current ??= crypto.randomUUID();
      await apiRequest('/api/claim', {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: claimIdempotencyKeyRef.current }),
      });
      setSaved(true);
      setClaimedFromGuest(true);
      return true;
    } catch (error) {
      setRuntimeError({ kind: 'claim', message: messageFor(error, 'claim') });
      return false;
    } finally {
      setClaiming(false);
    }
  }, []);

  const retake = useCallback(async () => {
    setStarting(true);
    setRuntimeError(null);
    try {
      const server = await startServerAttempt(true);
      claimIdempotencyKeyRef.current = null;
      return server.currentQuestionIndex;
    } catch (error) {
      setRuntimeError({ kind: 'session', message: messageFor(error, 'session') });
      return null;
    } finally {
      setStarting(false);
    }
  }, [startServerAttempt]);

  const currentQuestion =
    FORMAL_THREE_KINGDOMS_CONTENT.test.questions[attempt.currentQuestionIndex];
  const selectedOptionId = guestAnswerForQuestion(
    attempt.answers,
    currentQuestion.questionId,
  )?.optionId;

  return {
    attempt,
    begin,
    claimError: runtimeError?.kind === 'claim' ? runtimeError.message : null,
    claimedFromGuest,
    claiming,
    complete,
    completing,
    currentQuestion,
    moveToQuestion,
    ready,
    result,
    retake,
    retryAnswer,
    runtimeError,
    saveToMystery,
    saved,
    saving: pendingSaves > 0,
    selectCurrentAnswer,
    selectedOptionId,
    serverStatus,
    starting,
  };
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  advanceBranchState,
  presentQuestion,
  type GenderPreference,
  type TypedResponse,
} from '@answer-mystery/domain';
import {
  attemptRecordDtoSchema,
  type AttemptAnswerDto,
  type AttemptRecordDto,
  type AttemptResultDto,
} from '@answer-mystery/schemas';
import {
  canonicalPublishedDefinition,
  parsePublishedDefinitionResponse,
  type PublishedClientDefinition,
} from './published-client';

type RuntimeErrorKind = 'load' | 'session' | 'save' | 'complete' | 'claim';

export interface PublishedRuntimeError {
  readonly kind: RuntimeErrorKind;
  readonly message: string;
}

export interface PublishedGuestAttempt {
  readonly serverAttemptId?: string;
  readonly genderPreference?: GenderPreference;
  readonly testId: string;
  readonly testVersion: string;
  readonly publicationVersion: number;
  readonly currentQuestionIndex: number;
  readonly answers: readonly AttemptAnswerDto[];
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
export { ClientApiError };

const RATE_LIMIT_CLIENT_SUBJECT_STORAGE_KEY = 'answer-mystery:rate-limit-client-subject:v1';
let fallbackRateLimitClientSubject: string | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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
    // Non-JSON responses are unavailable server boundaries.
  }
  if (!response.ok) {
    const code = isRecord(body) && typeof body.error === 'string' ? body.error : 'server_error';
    throw new ClientApiError(response.status, code);
  }
  return body;
}
export { apiRequest as clientApiRequest };

async function publishedDefinition(
  testSlug: string,
  publicationVersion?: number,
): Promise<PublishedClientDefinition> {
  const path =
    publicationVersion === undefined
      ? `/api/public/tests/${encodeURIComponent(testSlug)}`
      : `/api/attempt/current?testSlug=${encodeURIComponent(testSlug)}&definitionVersion=${publicationVersion}`;
  try {
    const parsed = parsePublishedDefinitionResponse(await apiRequest(path));
    if (!parsed || parsed.test.slug !== testSlug) throw new Error('Invalid publication response');
    return parsed;
  } catch (error) {
    if (
      process.env.NODE_ENV !== 'production' &&
      testSlug === 'three-kingdoms' &&
      (publicationVersion === undefined || publicationVersion === 1) &&
      error instanceof ClientApiError &&
      error.status === 503
    ) {
      return canonicalPublishedDefinition();
    }
    throw error;
  }
}

function parseAttemptEnvelope(value: unknown): AttemptRecordDto | null | undefined {
  if (!isRecord(value) || !Object.hasOwn(value, 'attempt')) return undefined;
  if (value.attempt === null) return null;
  const parsed = attemptRecordDtoSchema.safeParse(value.attempt);
  return parsed.success ? parsed.data : undefined;
}

export async function currentAttemptOrNone(testSlug: string): Promise<AttemptRecordDto | null> {
  try {
    const body = await apiRequest(`/api/attempt/current?testSlug=${encodeURIComponent(testSlug)}`);
    const server = parseAttemptEnvelope(body);
    if (server === undefined) throw new Error('Invalid attempt response');
    return server;
  } catch (error) {
    // Only the explicit empty guest-session contract is an empty attempt. Unknown
    // authentication failures must keep flowing to the existing load error boundary.
    if (
      error instanceof ClientApiError &&
      error.status === 401 &&
      error.code === 'guest_session_unavailable'
    ) {
      return null;
    }
    throw error;
  }
}

function validAttemptFor(server: AttemptRecordDto, definition: PublishedClientDefinition): boolean {
  if (
    server.testId !== definition.test.id ||
    server.testVersion !== definition.testVersionId ||
    server.testSlug !== definition.test.slug ||
    server.publicationVersion !== definition.publicationVersion ||
    server.questionCount !== definition.questions.length ||
    server.currentQuestionIndex >= definition.questions.length ||
    server.answers.length > definition.questions.length
  ) {
    return false;
  }
  const questionById = new Map(definition.questions.map((question) => [question.id, question]));
  return server.answers.every(
    (answer) =>
      questionById.has(answer.questionId) &&
      (answer.response && !('optionId' in answer.response)
        ? answer.response.type === questionById.get(answer.questionId)?.type &&
          answer.optionId === `${answer.questionId}:typed-v1`
        : questionById
            .get(answer.questionId)
            ?.options.some((option) => option.id === answer.optionId)),
  );
}

function emptyAttempt(definition?: PublishedClientDefinition | null): PublishedGuestAttempt {
  return {
    testId: definition?.test.id ?? '',
    testVersion: definition?.testVersionId ?? '',
    publicationVersion: definition?.publicationVersion ?? 1,
    currentQuestionIndex: 0,
    answers: [],
  };
}

function cachedAttempt(
  server: AttemptRecordDto,
  definition: PublishedClientDefinition,
  local?: PublishedGuestAttempt | null,
): PublishedGuestAttempt {
  const keepLocalQuestion =
    server.status === 'in_progress' &&
    local?.serverAttemptId === server.attemptId &&
    local.testVersion === server.testVersion &&
    local.currentQuestionIndex < definition.questions.length;
  return {
    serverAttemptId: server.attemptId,
    ...(server.genderPreference ? { genderPreference: server.genderPreference } : {}),
    testId: server.testId,
    testVersion: server.testVersion,
    publicationVersion: definition.publicationVersion,
    currentQuestionIndex: keepLocalQuestion
      ? local.currentQuestionIndex
      : server.currentQuestionIndex,
    answers: server.answers.map((answer) => ({ ...answer })),
  };
}

function storageKey(testSlug: string): string {
  return `answer-mystery:guest-attempt:${testSlug}:published-v1`;
}

function restoreCache(
  serialized: string | null,
  definition: PublishedClientDefinition,
): PublishedGuestAttempt | null {
  if (!serialized) return null;
  try {
    const value: unknown = JSON.parse(serialized);
    if (
      !isRecord(value) ||
      typeof value.serverAttemptId !== 'string' ||
      value.testId !== definition.test.id ||
      value.testVersion !== definition.testVersionId ||
      value.publicationVersion !== definition.publicationVersion ||
      !Number.isInteger(value.currentQuestionIndex) ||
      Number(value.currentQuestionIndex) < 0 ||
      Number(value.currentQuestionIndex) >= definition.questions.length ||
      !Array.isArray(value.answers)
    ) {
      return null;
    }
    const parsed = attemptRecordDtoSchema.safeParse({
      attemptId: value.serverAttemptId,
      testId: value.testId,
      testVersion: value.testVersion,
      testSlug: definition.test.slug,
      publicationVersion: value.publicationVersion,
      questionCount: definition.questions.length,
      status: 'in_progress',
      currentQuestionIndex: value.currentQuestionIndex,
      answers: value.answers,
      result: null,
      saved: false,
      claimedFromGuest: false,
    });
    return parsed.success && validAttemptFor(parsed.data, definition)
      ? cachedAttempt(parsed.data, definition)
      : null;
  } catch {
    return null;
  }
}

function updateAnswer(
  attempt: PublishedGuestAttempt,
  questionId: string,
  optionId: string,
  response?: TypedResponse,
): PublishedGuestAttempt {
  const answer = { questionId, optionId, ...(response ? { response } : {}) };
  return {
    ...attempt,
    answers: [
      ...attempt.answers.filter((candidate) => candidate.questionId !== questionId),
      answer,
    ],
  };
}

function messageFor(error: unknown, operation: RuntimeErrorKind): string {
  if (error instanceof ClientApiError) {
    if (error.code === 'guest_session_unavailable') {
      return '访客会话已失效。请再次点击开始，重新进入秘境。';
    }
    if (error.code === 'test_not_available' || error.code === 'published_test_not_found') {
      return '这项测试当前不再接受新的探索；已经开始的旅程仍可从原会话继续。';
    }
    if (error.code === 'attempt_state_conflict') {
      return operation === 'complete'
        ? '全部选择尚未完整保存，请返回检查后重试。'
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
  if (operation === 'load') return '暂时无法读取这扇秘境与本次探索进度，请稍后重试。';
  return '秘境暂时不可用，请重试。';
}

export function usePublishedGuestAttempt(testSlug: string) {
  const [genderPreference, setGenderPreference] = useState<GenderPreference>('unrestricted');
  const [definition, setDefinition] = useState<PublishedClientDefinition | null>(null);
  const [attempt, setAttempt] = useState<PublishedGuestAttempt>(() => emptyAttempt());
  const [serverStatus, setServerStatus] = useState<AttemptRecordDto['status'] | 'none'>('none');
  const [result, setResult] = useState<AttemptResultDto | null>(null);
  const [saved, setSaved] = useState(false);
  const [claimedFromGuest, setClaimedFromGuest] = useState(false);
  const [ready, setReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [pendingSaves, setPendingSaves] = useState(0);
  const [completing, setCompleting] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [runtimeError, setRuntimeError] = useState<PublishedRuntimeError | null>(null);
  const attemptIdRef = useRef<string | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const lastFailedAnswerRef = useRef<{
    questionId: string;
    optionId: string;
    response?: TypedResponse;
  } | null>(null);
  const claimIdempotencyKeyRef = useRef<string | null>(null);

  const applyServerAttempt = useCallback(
    (
      server: AttemptRecordDto,
      published: PublishedClientDefinition,
      local?: PublishedGuestAttempt | null,
    ) => {
      if (!validAttemptFor(server, published)) throw new Error('Attempt publication mismatch');
      attemptIdRef.current = server.attemptId;
      setDefinition(published);
      setGenderPreference(server.genderPreference ?? 'unrestricted');
      setAttempt(cachedAttempt(server, published, local));
      setServerStatus(server.status);
      setResult(server.result);
      setSaved(server.saved);
      setClaimedFromGuest(server.claimedFromGuest);
    },
    [],
  );

  // React's recommended "adjusting state when a prop changes" pattern: reset the attempt
  // state when the test slug changes, synchronously during render instead of in an effect.
  // Refs are reset inside the load effect below (refs must not be written during render).
  const [resetTestSlug, setResetTestSlug] = useState(testSlug);
  if (resetTestSlug !== testSlug) {
    setResetTestSlug(testSlug);
    setGenderPreference('unrestricted');
    setReady(false);
    setRuntimeError(null);
    setDefinition(null);
    setAttempt(emptyAttempt());
    setServerStatus('none');
    setResult(null);
    setSaved(false);
    setClaimedFromGuest(false);
  }

  useEffect(() => {
    let cancelled = false;
    attemptIdRef.current = null;
    saveChainRef.current = Promise.resolve();
    lastFailedAnswerRef.current = null;
    claimIdempotencyKeyRef.current = null;

    void (async () => {
      try {
        const server = await currentAttemptOrNone(testSlug);
        const published = await publishedDefinition(testSlug, server?.publicationVersion);
        if (cancelled) return;
        if (server) {
          let restored: PublishedGuestAttempt | null = null;
          try {
            restored = restoreCache(window.sessionStorage.getItem(storageKey(testSlug)), published);
          } catch {
            // The server remains authoritative when browser storage is unavailable.
          }
          applyServerAttempt(server, published, restored);
        } else {
          setDefinition(published);
          setAttempt(emptyAttempt(published));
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
  }, [applyServerAttempt, testSlug]);

  useEffect(() => {
    if (!ready || !definition || !attempt.serverAttemptId) return;
    try {
      window.sessionStorage.setItem(storageKey(testSlug), JSON.stringify(attempt));
    } catch {
      // sessionStorage is an optional optimistic UX cache only.
    }
  }, [attempt, definition, ready, testSlug]);

  const ensureSession = useCallback(async () => {
    await apiRequest('/api/guest/session', { method: 'POST', body: '{}' });
  }, []);

  const startServerAttempt = useCallback(
    async (retake = false) => {
      const requestStart = () =>
        apiRequest('/api/attempt/start', {
          method: 'POST',
          body: JSON.stringify({ testSlug, genderPreference, ...(retake ? { retake: true } : {}) }),
        });
      let body: unknown;
      try {
        body = await requestStart();
      } catch (error) {
        if (!(error instanceof ClientApiError) || error.status !== 401) throw error;
        await ensureSession();
        body = await requestStart();
      }
      const server = parseAttemptEnvelope(body);
      if (!server) throw new Error('Invalid start response');
      const published = await publishedDefinition(testSlug, server.publicationVersion);
      applyServerAttempt(server, published);
      return server;
    },
    [applyServerAttempt, ensureSession, testSlug, genderPreference],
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
    async (questionId: string, optionId: string, response?: TypedResponse) => {
      try {
        let attemptId = attemptIdRef.current;
        if (!attemptId) {
          const server = await startServerAttempt();
          attemptId = server.attemptId;
        }
        const body = await apiRequest('/api/attempt/answer', {
          method: 'PUT',
          body: JSON.stringify({
            attemptId,
            questionId,
            optionId,
            ...(response ? { response } : {}),
          }),
        });
        const server = parseAttemptEnvelope(body);
        if (!server || !definition || !validAttemptFor(server, definition)) {
          throw new Error('Invalid answer response');
        }
        lastFailedAnswerRef.current = null;
        setRuntimeError((current) => (current?.kind === 'save' ? null : current));
        attemptIdRef.current = server.attemptId;
        setAttempt((current) => cachedAttempt(server, definition, current));
        setServerStatus(server.status);
        setResult(server.result);
        setSaved(server.saved);
        setClaimedFromGuest(server.claimedFromGuest);
      } catch (error) {
        lastFailedAnswerRef.current = { questionId, optionId, response };
        setRuntimeError({ kind: 'save', message: messageFor(error, 'save') });
      } finally {
        setPendingSaves((count) => Math.max(0, count - 1));
      }
    },
    [definition, startServerAttempt],
  );

  const selectCurrentAnswer = useCallback(
    (optionId: string) => {
      const question = definition?.questions[attempt.currentQuestionIndex];
      if (!question?.options.some((option) => option.id === optionId)) return;
      setAttempt((current) => updateAnswer(current, question.id, optionId));
      setPendingSaves((count) => count + 1);
      saveChainRef.current = saveChainRef.current
        .catch(() => undefined)
        .then(() => persistAnswer(question.id, optionId));
    },
    [attempt.currentQuestionIndex, definition, persistAnswer],
  );

  const selectTypedResponse = useCallback(
    (response: TypedResponse) => {
      const question = definition?.questions[attempt.currentQuestionIndex];
      if (!question || response.type !== question.type) return;
      const optionId = 'optionId' in response ? response.optionId : `${question.id}:typed-v1`;
      setAttempt((current) => updateAnswer(current, question.id, optionId, response));
      setPendingSaves((count) => count + 1);
      saveChainRef.current = saveChainRef.current
        .catch(() => undefined)
        .then(() => persistAnswer(question.id, optionId, response));
    },
    [attempt.currentQuestionIndex, definition, persistAnswer],
  );

  const retryAnswer = useCallback(() => {
    const failed = lastFailedAnswerRef.current;
    if (!failed) return;
    setPendingSaves((count) => count + 1);
    saveChainRef.current = saveChainRef.current
      .catch(() => undefined)
      .then(() => persistAnswer(failed.questionId, failed.optionId, failed.response));
  }, [persistAnswer]);

  const moveToQuestion = useCallback(
    (index: number) => {
      if (
        !definition ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= definition.questions.length
      ) {
        return;
      }
      setAttempt((current) =>
        current.currentQuestionIndex === index
          ? current
          : { ...current, currentQuestionIndex: index },
      );
    },
    [definition],
  );

  const complete = useCallback(async () => {
    setCompleting(true);
    setRuntimeError(null);
    try {
      await saveChainRef.current;
      if (lastFailedAnswerRef.current) return false;
      const attemptId = attemptIdRef.current;
      if (!attemptId || !definition) throw new Error('No server attempt');
      const body = await apiRequest('/api/attempt/complete', {
        method: 'POST',
        body: JSON.stringify({ attemptId }),
      });
      const server = parseAttemptEnvelope(body);
      if (
        !server?.result ||
        server.status !== 'completed' ||
        !validAttemptFor(server, definition)
      ) {
        throw new Error('Invalid completion response');
      }
      applyServerAttempt(server, definition, attempt);
      return true;
    } catch (error) {
      setRuntimeError({ kind: 'complete', message: messageFor(error, 'complete') });
      return false;
    } finally {
      setCompleting(false);
    }
  }, [applyServerAttempt, attempt, definition]);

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

  const rawQuestion = definition?.questions[attempt.currentQuestionIndex] ?? null;
  const branchState = useMemo(() => {
    let state = { ...definition?.test.experience?.initialBranchState };
    for (const q of definition?.questions.slice(0, attempt.currentQuestionIndex) ?? []) {
      const answer = attempt.answers.find((a) => a.questionId === q.id);
      if (answer)
        state = {
          ...advanceBranchState(
            q.presentation,
            answer.response ?? { type: 'single-choice', optionId: answer.optionId },
            state,
          ),
        };
    }
    return state;
  }, [definition, attempt.currentQuestionIndex, attempt.answers]);
  const currentQuestion = useMemo(
    () => (rawQuestion ? { ...rawQuestion, ...presentQuestion(rawQuestion, branchState) } : null),
    [rawQuestion, branchState],
  );
  const selectedOptionId = useMemo(
    () =>
      currentQuestion
        ? attempt.answers.find((answer) => answer.questionId === currentQuestion.id)?.optionId
        : undefined,
    [attempt.answers, currentQuestion],
  );

  return {
    attempt,
    genderPreference,
    setGenderPreference,
    branchState,
    selectTypedResponse,
    begin,
    claimError: runtimeError?.kind === 'claim' ? runtimeError.message : null,
    claimedFromGuest,
    claiming,
    complete,
    completing,
    currentQuestion,
    definition,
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

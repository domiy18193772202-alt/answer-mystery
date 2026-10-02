import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  cookieSecurityOptions,
  requireSameOriginJsonMutation,
} from '../apps/client/app/_server/http';
import {
  loadServerRuntimeConfig,
  type ServerEnvironmentValues,
} from '../apps/client/app/_server/config';
import { getServerRuntime, resetServerRuntimeForTests } from '../apps/client/app/_server/runtime';
import { PUT as saveAnswer } from '../apps/client/app/api/attempt/answer/route';
import { POST as completeAttempt } from '../apps/client/app/api/attempt/complete/route';
import { GET as getCurrentAttempt } from '../apps/client/app/api/attempt/current/route';
import { POST as startAttempt } from '../apps/client/app/api/attempt/start/route';
import { POST as claimGuestHistory } from '../apps/client/app/api/claim/route';
import { POST as ensureGuestSession } from '../apps/client/app/api/guest/session/route';
import { POST as registerMockAuth } from '../apps/client/app/api/mock-auth/register/route';
import { GATE_3A_GOLDEN_PROFILES } from './gate-3a-three-kingdoms-helpers';

const BASE_URL = 'http://localhost:3000';
const MUTATION_HEADERS = {
  origin: BASE_URL,
  'content-type': 'application/json',
  'x-answer-mystery-client-subject': 'gate-3c-r1-test-client',
};

function mutationRequest(path: string, body: unknown, cookie?: string, origin = BASE_URL) {
  return new NextRequest(`${BASE_URL}${path}`, {
    method: path.endsWith('/answer') ? 'PUT' : 'POST',
    headers: {
      ...MUTATION_HEADERS,
      origin,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function getRequest(path: string, cookie?: string) {
  return new NextRequest(`${BASE_URL}${path}`, {
    headers: cookie ? { cookie } : undefined,
  });
}

function cookiePair(response: Response, name: string): string {
  const header = response.headers.get('set-cookie') ?? '';
  const match = new RegExp(`(?:^|,\\s*)${name}=([^;]*)`).exec(header);
  if (!match?.[1]) throw new Error(`Cookie ${name} was not issued`);
  return `${name}=${match[1]}`;
}

async function responseBody(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

async function createGuestCookie() {
  const response = await ensureGuestSession(mutationRequest('/api/guest/session', {}));
  expect(response.status).toBe(201);
  return cookiePair(response, 'answer_mystery_guest');
}

async function start(cookie: string) {
  const response = await startAttempt(mutationRequest('/api/attempt/start', {}, cookie));
  expect(response.status).toBe(200);
  return (await responseBody(response)).attempt as {
    attemptId: string;
    answers: readonly { questionId: string; optionId: string }[];
  };
}

async function saveProfile(cookie: string, attemptId: string, optionIds: readonly string[]) {
  const runtime = getServerRuntime();
  const questions = (await import('../packages/application/src/three-kingdoms'))
    .FORMAL_THREE_KINGDOMS_CONTENT.test.questions;
  for (const [index, optionId] of optionIds.entries()) {
    const response = await saveAnswer(
      mutationRequest(
        '/api/attempt/answer',
        { attemptId, questionId: questions[index].questionId, optionId },
        cookie,
      ),
    );
    expect(response.status).toBe(200);
  }
  return runtime;
}

describe('Gate 3C-R1 server configuration and cookie/origin policy', () => {
  it('fails closed for a production server without the required secret or application origin', () => {
    const base: ServerEnvironmentValues = { NODE_ENV: 'production' };
    expect(() => loadServerRuntimeConfig(base)).toThrow(/HMAC_KEY is required/i);
    expect(() =>
      loadServerRuntimeConfig({
        ...base,
        ANSWER_MYSTERY_GUEST_TOKEN_HMAC_KEY: 'production-test-key-material-at-least-32-bytes',
      }),
    ).toThrow(/APP_ORIGIN is required/i);
  });

  it('uses secure host-only cookie flags in production and a narrow localhost exception in dev', () => {
    expect(cookieSecurityOptions('production', 'localhost')).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
    expect(cookieSecurityOptions('development', 'localhost').secure).toBe(false);
    expect(cookieSecurityOptions('development', '127.0.0.1').secure).toBe(false);
    expect(cookieSecurityOptions('development', 'preview.example.com').secure).toBe(true);
    expect(cookieSecurityOptions('production', 'example.com')).not.toHaveProperty('domain');
  });

  it('accepts same-origin JSON mutations and rejects foreign Origin or non-JSON requests', () => {
    expect(() =>
      requireSameOriginJsonMutation(mutationRequest('/api/attempt/start', {}), {
        applicationOrigin: BASE_URL,
        trustedProxy: false,
      }),
    ).not.toThrow();
    expect(() =>
      requireSameOriginJsonMutation(
        mutationRequest('/api/attempt/start', {}, undefined, 'https://foreign.example'),
        { applicationOrigin: BASE_URL, trustedProxy: false },
      ),
    ).toThrowError(expect.objectContaining({ status: 403, code: 'origin_rejected' }));
    expect(() =>
      requireSameOriginJsonMutation(
        new NextRequest(`${BASE_URL}/api/attempt/start`, {
          method: 'POST',
          headers: { origin: BASE_URL, 'content-type': 'text/plain' },
          body: '{}',
        }),
        { applicationOrigin: BASE_URL, trustedProxy: false },
      ),
    ).toThrowError(expect.objectContaining({ status: 415, code: 'json_required' }));
  });
});

describe('Gate 3C-R1 real Next.js API authority and end-to-end state', () => {
  beforeEach(() => {
    resetServerRuntimeForTests();
  });

  it('issues the raw Guest token only in an HttpOnly cookie and never in response JSON', async () => {
    const response = await ensureGuestSession(mutationRequest('/api/guest/session', {}));
    const body = await responseBody(response);
    const cookie = response.headers.get('set-cookie') ?? '';

    expect(response.status).toBe(201);
    expect(body).toEqual({ session: 'created' });
    expect(JSON.stringify(body)).not.toMatch(/token|anonymousIdentity|userId/i);
    expect(cookie).toContain('answer_mystery_guest=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).not.toContain('Domain=');
    expect(cookie).not.toContain('Secure');
  });

  it('rejects foreign Origin and body-supplied owner/result authority', async () => {
    const cookie = await createGuestCookie();
    const attempt = await start(cookie);

    const foreign = await startAttempt(
      mutationRequest('/api/attempt/start', {}, cookie, 'https://foreign.example'),
    );
    expect(foreign.status).toBe(403);

    const anonymousOwner = await startAttempt(
      mutationRequest('/api/attempt/start', { anonymousIdentityId: 'anon-stolen' }, cookie),
    );
    expect(anonymousOwner.status).toBe(400);

    const resultInjection = await completeAttempt(
      mutationRequest(
        '/api/attempt/complete',
        { attemptId: attempt.attemptId, finalCharacterId: 'zhuge-liang', matchScore: 100 },
        cookie,
      ),
    );
    expect(resultInjection.status).toBe(400);

    const mockUser = await registerMockAuth(
      mutationRequest('/api/mock-auth/register', { userId: 'user-stolen' }),
    );
    expect(mockUser.status).toBe(400);
  });

  it('starts, replaces, resumes, completes, and refreshes one server-authoritative non-Zhuge result', async () => {
    const cookie = await createGuestCookie();
    const attempt = await start(cookie);
    const profile = GATE_3A_GOLDEN_PROFILES.find(
      (candidate) => candidate.intendedCharacterId === 'lv-bu',
    )!;
    const questions = (await import('../packages/application/src/three-kingdoms'))
      .FORMAL_THREE_KINGDOMS_CONTENT.test.questions;

    const first = await saveAnswer(
      mutationRequest(
        '/api/attempt/answer',
        {
          attemptId: attempt.attemptId,
          questionId: questions[0].questionId,
          optionId: questions[0].options[0].optionId,
        },
        cookie,
      ),
    );
    expect(first.status).toBe(200);
    const replacement = await saveAnswer(
      mutationRequest(
        '/api/attempt/answer',
        {
          attemptId: attempt.attemptId,
          questionId: questions[0].questionId,
          optionId: profile.optionIds[0],
        },
        cookie,
      ),
    );
    expect(replacement.status).toBe(200);
    await saveProfile(cookie, attempt.attemptId, profile.optionIds);

    const resumed = await getCurrentAttempt(getRequest('/api/attempt/current', cookie));
    expect(resumed.status).toBe(200);
    expect(((await responseBody(resumed)).attempt as { answers: unknown[] }).answers).toHaveLength(
      12,
    );

    const completed = await completeAttempt(
      mutationRequest('/api/attempt/complete', { attemptId: attempt.attemptId }, cookie),
    );
    const completedAttempt = (await responseBody(completed)).attempt as {
      status: string;
      result: { characterId: string; displayName: string; displaySimilarity: number };
    };
    expect(completed.status).toBe(200);
    expect(completedAttempt.status).toBe('completed');
    expect(completedAttempt.result).toMatchObject({ characterId: 'lv-bu', displayName: '吕布' });

    const duplicate = await completeAttempt(
      mutationRequest('/api/attempt/complete', { attemptId: attempt.attemptId }, cookie),
    );
    expect(await responseBody(duplicate)).toEqual({ attempt: completedAttempt });

    const refreshed = await getCurrentAttempt(getRequest('/api/attempt/current', cookie));
    expect(await responseBody(refreshed)).toEqual({ attempt: completedAttempt });
    const snapshots = await getServerRuntime().repositories.resultSnapshots.findByAttemptId(
      attempt.attemptId,
    );
    expect(snapshots).toHaveLength(1);
  });

  it('does not let one Guest cookie access another Guest attempt', async () => {
    const firstCookie = await createGuestCookie();
    const firstAttempt = await start(firstCookie);
    const secondCookie = await createGuestCookie();

    const response = await saveAnswer(
      mutationRequest(
        '/api/attempt/answer',
        {
          attemptId: firstAttempt.attemptId,
          questionId: 'tk-v1-q01-border-fire',
          optionId: 'tk-v1-q01-a',
        },
        secondCookie,
      ),
    );
    expect(response.status).toBe(404);
    expect(await responseBody(response)).toEqual({ error: 'attempt_unavailable' });
  });

  it('uses dev-only Mock Auth to claim, preserves the result, and keeps refresh canonical', async () => {
    const guestCookie = await createGuestCookie();
    const attempt = await start(guestCookie);
    const profile = GATE_3A_GOLDEN_PROFILES.find(
      (candidate) => candidate.intendedCharacterId === 'zhuge-liang',
    )!;
    await saveProfile(guestCookie, attempt.attemptId, profile.optionIds);
    const completedResponse = await completeAttempt(
      mutationRequest('/api/attempt/complete', { attemptId: attempt.attemptId }, guestCookie),
    );
    const beforeClaim = (await responseBody(completedResponse)).attempt;
    expect(beforeClaim).toMatchObject({ saved: false, claimedFromGuest: false });

    const authResponse = await registerMockAuth(mutationRequest('/api/mock-auth/register', {}));
    expect(authResponse.status).toBe(201);
    const authCookie = cookiePair(authResponse, 'answer_mystery_mock_auth');
    expect(JSON.stringify(await responseBody(authResponse))).not.toMatch(/userId|sessionToken/i);
    const combinedCookies = `${guestCookie}; ${authCookie}`;

    const forbiddenAuthority = await claimGuestHistory(
      mutationRequest(
        '/api/claim',
        { idempotencyKey: 'claim-api-valid-001', targetUserId: 'user-stolen' },
        combinedCookies,
      ),
    );
    expect(forbiddenAuthority.status).toBe(400);

    const claim = await claimGuestHistory(
      mutationRequest('/api/claim', { idempotencyKey: 'claim-api-valid-001' }, combinedCookies),
    );
    expect(await responseBody(claim)).toEqual({
      saved: true,
      outcome: 'claimed',
      claimedAttemptCount: 1,
    });

    const retry = await claimGuestHistory(
      mutationRequest('/api/claim', { idempotencyKey: 'claim-api-valid-001' }, combinedCookies),
    );
    expect(await responseBody(retry)).toEqual({
      saved: true,
      outcome: 'already_claimed',
      claimedAttemptCount: 1,
    });

    const staleGuest = await getCurrentAttempt(getRequest('/api/attempt/current', guestCookie));
    expect(staleGuest.status).toBe(401);

    const refreshed = await getCurrentAttempt(getRequest('/api/attempt/current', authCookie));
    const afterClaim = (await responseBody(refreshed)).attempt as {
      saved: boolean;
      claimedFromGuest: boolean;
    };
    expect(refreshed.status).toBe(200);
    expect(afterClaim).toEqual({
      ...(beforeClaim as object),
      saved: true,
      claimedFromGuest: true,
    });

    const nextGuestCookie = await createGuestCookie();
    const nextGuestAttempt = await start(nextGuestCookie);
    const activeGuest = await getCurrentAttempt(
      getRequest('/api/attempt/current', `${nextGuestCookie}; ${authCookie}`),
    );
    expect(await responseBody(activeGuest)).toMatchObject({
      attempt: { attemptId: nextGuestAttempt.attemptId, status: 'in_progress', saved: false },
    });
  });
});
